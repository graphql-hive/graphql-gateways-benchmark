import { GatewayName, Section } from "@/components/common";
import {
  format,
  formatMs,
  formatShort,
  heldBack,
  isPlanning,
  mainMetric,
  type Gateway,
  type Scenario,
} from "@/lib/results";
import { cn } from "@/lib/utils";

interface Row {
  gateway: Gateway;
  value: number | null;
  /** Shown instead of a rank. */
  problem: string | null;
  prefix?: string;
  details: Array<[label: string, value: string]>;
}

function toRows(scenario: Scenario): Row[] {
  if (isPlanning(scenario)) {
    return scenario.gateways.map((gateway) => ({
      gateway,
      value: gateway.overhead_ms,
      problem: gateway.success_rate < 1 ? "requests failed" : null,
      details: gateway.queries.map((query) => [
        query.name,
        formatMs(query.overhead.p50),
      ]),
    }));
  }
  const fixedRate = scenario.settings.rate !== null;
  return scenario.gateways.map((gateway) => ({
    gateway,
    value: fixedRate ? gateway.p95 : gateway.rps,
    problem: gateway.ranked ? null : "not ranked",
    prefix: heldBack(gateway) && !fixedRate ? "≥ " : "",
    details:
      gateway.cv_pct === null
        ? []
        : [
            ["Lowest run", formatShort(gateway.lowest)],
            ["Highest run", formatShort(gateway.highest)],
            ["Variation (CV)", `${format(gateway.cv_pct, 1)}%`],
          ],
  }));
}

export function Ranking({ scenario }: { scenario: Scenario }) {
  const metric = mainMetric(scenario);
  const rows = toRows(scenario);
  const max = Math.max(...rows.map((row) => row.value ?? 0), 0);
  const anyProblem = rows.some((row) => row.problem);
  let rank = 0;

  return (
    <Section
      id="ranking"
      title={`${metric.name}${metric.lowerIsBetter ? ", lower is better" : ""}`}
      description={
        <>
          {isPlanning(scenario)
            ? "How long it takes to plan every query of this scenario once: the sum of the medians."
            : `The median of ${scenario.settings.runs} run${scenario.settings.runs === 1 ? "" : "s"}.`}{" "}
          {!isPlanning(scenario) &&
            scenario.settings.runs > 1 &&
            "Treat gateways that differ by less than their variation as equal."}
          {anyProblem &&
            " A gray bar is a result that can't be compared; the reason is below."}
        </>
      }
    >
      <ol className="space-y-1">
        {rows.map((row) => {
          const position = row.problem ? null : ++rank;
          return (
            <li
              key={row.gateway.id}
              tabIndex={0}
              className="group hover:bg-muted/50 focus-visible:bg-muted/50 relative grid grid-cols-[1.5rem_1fr] items-center gap-x-3 gap-y-1 py-1.5 text-sm outline-none md:grid-cols-[1.5rem_16rem_1fr]"
            >
              <span className="text-muted-foreground text-right tabular-nums">
                {position ?? "–"}
              </span>
              <GatewayName gateway={row.gateway} />
              <div className="col-start-2 flex items-center gap-2 md:col-start-3">
                <div
                  className={cn(
                    "h-4 min-w-0.5 shrink-0 rounded-r-[4px]!",
                    row.problem ? "bg-series-muted" : "bg-series",
                  )}
                  // Leaves room for the text behind the longest bar.
                  style={{
                    width: `calc((100% - 11rem) * ${(row.value ?? 0) / (max || 1)})`,
                  }}
                />
                <span className="shrink-0 tabular-nums">
                  {row.prefix}
                  {metric.unit === "ms" ? formatMs(row.value) : format(row.value)}
                </span>
                {row.problem && (
                  <span className="text-muted-foreground shrink-0 text-xs">
                    {row.problem}
                  </span>
                )}
              </div>
              {row.details.length > 0 && (
                <dl className="bg-popover pointer-events-none absolute top-full left-10 z-10 hidden grid-cols-[auto_auto] gap-x-4 gap-y-1 border p-3 text-xs group-hover:grid group-focus-visible:grid md:left-72">
                  {row.details.map(([label, value]) => (
                    <div key={label} className="contents">
                      <dt className="text-muted-foreground">{label}</dt>
                      <dd className="text-right font-medium tabular-nums">
                        {value}
                      </dd>
                    </div>
                  ))}
                </dl>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
