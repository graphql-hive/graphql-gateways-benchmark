import { useState, type PointerEvent } from "react";
import { Section } from "@/components/common";
import {
  format,
  formatShort,
  type LoadScenario,
  type Samples,
} from "@/lib/results";
import { cn } from "@/lib/utils";

const METRICS = {
  rps: { title: "Throughput", unit: "RPS" },
  avg_ms: { title: "Average latency", unit: "ms" },
  cpu_pct: { title: "CPU", unit: "% of one CPU" },
  memory_mb: { title: "Memory", unit: "MB" },
} as const;
type Metric = keyof typeof METRICS;

/** The next larger round number. */
function niceMax(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value || 1));
  return power * ([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].find((step) => step * power >= value) ?? 10);
}

function show(value: number | null): string {
  return Number.isInteger(value) ? format(value) : formatShort(value);
}

/** All charts have the same axes, so they can be compared. */
function TimeChart(props: {
  title: string;
  seconds: number[];
  values: Array<number | null>;
  maxSecond: number;
  max: number;
  unit: string;
  hovered: number | null;
  onHover: (second: number | null) => void;
}) {
  const { seconds, values, maxSecond, max, hovered } = props;
  const x = (second: number) => (second / maxSecond) * 100;
  const y = (value: number) => 100 - (value / max) * 100;
  const line = seconds
    .map((second, i) => ({ second, value: values[i] }))
    .filter((point) => point.value !== null)
    .map(({ second, value }) => `${x(second)},${y(value!)}`)
    .join(" ");

  // A sample can be missing, so take the closest one.
  const closest =
    hovered === null || seconds.length === 0
      ? null
      : seconds.reduce(
          (best, second, i) =>
            Math.abs(second - hovered) < Math.abs(seconds[best] - hovered)
              ? i
              : best,
          0,
        );
  const value = closest === null ? null : values[closest];

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const position = (event.clientX - box.left) / box.width;
    props.onHover(
      Math.round(Math.min(Math.max(position, 0), 1) * props.maxSecond),
    );
  };

  return (
    <figure className="min-w-0 text-xs">
      <figcaption className="flex items-baseline justify-between gap-2 pb-2">
        <span className="truncate text-sm" title={props.title}>
          {props.title}
        </span>
        <span className="shrink-0 tabular-nums">
          {closest === null ? (
            <span className="text-muted-foreground">
              max {show(Math.max(...values.map((v) => v ?? 0), 0))}
            </span>
          ) : (
            show(value)
          )}
        </span>
      </figcaption>
      <div
        className="relative h-28 touch-pan-y"
        onPointerMove={onPointerMove}
        onPointerDown={onPointerMove}
        onPointerLeave={() => props.onHover(null)}
      >
        <svg
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full overflow-visible"
          role="img"
          aria-label={`${props.title}: ${props.unit} during the run`}
        >
          {[0, 50, 100].map((position) => (
            <line
              key={position}
              x1="0"
              x2="100"
              y1={position}
              y2={position}
              className="stroke-border"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <polyline
            points={line}
            fill="none"
            className="stroke-series"
            strokeWidth="2"
            strokeLinejoin="round"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {closest !== null && (
          <>
            <div
              className="bg-muted-foreground pointer-events-none absolute inset-y-0 w-px"
              style={{ left: `${x(seconds[closest])}%` }}
            />
            {value !== null && (
              <div
                className="bg-series ring-card pointer-events-none absolute size-2 -translate-1/2 rounded-full ring-2"
                style={{
                  left: `${x(seconds[closest])}%`,
                  top: `${y(value)}%`,
                }}
              />
            )}
          </>
        )}
        <span className="text-muted-foreground bg-card/80 pointer-events-none absolute top-0.5 left-0 pr-1">
          {max.toLocaleString("en-US")}
        </span>
      </div>
      <div className="text-muted-foreground flex justify-between pt-1 tabular-nums">
        <span>0 s</span>
        <span>{maxSecond} s</span>
      </div>
    </figure>
  );
}

function maxOf(
  samples: Samples[],
  metric: Metric | "users" | "seconds",
): number {
  return Math.max(...samples.flatMap((s) => s[metric].map((v) => v ?? 0)), 0);
}

export function TimeCharts({ scenario }: { scenario: LoadScenario }) {
  const [metric, setMetric] = useState<Metric>("rps");
  const [hovered, setHovered] = useState<number | null>(null);

  const gateways = scenario.gateways.filter((g) => g.samples.seconds.length > 0);
  if (gateways.length === 0) {
    return null;
  }
  const samples = gateways.map((gateway) => gateway.samples);
  const maxSecond = Math.max(maxOf(samples, "seconds"), 1);
  const { unit } = METRICS[metric];
  const common = { maxSecond, hovered, onHover: setHovered };

  return (
    <Section
      id="over-time"
      title="Over time"
      description="The median run, second by second. All charts have the same scale."
    >
      <div className="flex flex-wrap items-center gap-2 pb-6 text-sm">
        {(Object.keys(METRICS) as Metric[]).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={metric === key}
            onClick={() => setMetric(key)}
            className={cn(
              "cursor-pointer border px-3 py-1.5",
              metric === key
                ? "border-ring bg-input/40"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {METRICS[key].title}
          </button>
        ))}
        <span className="text-muted-foreground tabular-nums">
          {unit}
          {hovered !== null && `, second ${hovered}`}
        </span>
      </div>
      <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
        {scenario.mode === "stress" && (
          <TimeChart
            {...common}
            title="Users"
            unit="users"
            seconds={samples[0].seconds}
            values={samples[0].users}
            max={niceMax(maxOf(samples, "users"))}
          />
        )}
        {gateways.map((gateway) => (
          <TimeChart
            {...common}
            key={gateway.id}
            title={gateway.name}
            unit={unit}
            seconds={gateway.samples.seconds}
            values={gateway.samples[metric]}
            max={niceMax(maxOf(samples, metric))}
          />
        ))}
      </div>
    </Section>
  );
}
