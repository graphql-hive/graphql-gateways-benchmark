import { useState, type ReactNode } from "react";
import { CheckIcon, CopyIcon } from "lucide-react";
import { ExternalLink, Section, Warning } from "@/components/common";
import {
  REPOSITORY,
  describe,
  format,
  formatDate,
  isPlanning,
  type Machine,
  type Scenario,
} from "@/lib/results";

function cpus(count: number): string {
  return `${count} logical CPU${count === 1 ? "" : "s"}`;
}

function Cpus({ machine }: { machine: Machine }) {
  const {
    gateway_cpus,
    subgraphs_cpus,
    k6_cpus,
    gateway_shares_core_with,
    cpu_boost,
    profile,
  } = machine;
  if (!gateway_cpus.length || !subgraphs_cpus.length || !k6_cpus.length) {
    return (
      <Warning>
        The gateway, the subgraphs and k6 shared all CPUs, so these results
        can't be compared.
      </Warning>
    );
  }
  return (
    <>
      Gateway: {cpus(gateway_cpus.length)}, subgraphs:{" "}
      {cpus(subgraphs_cpus.length)}, k6: {cpus(k6_cpus.length)}.
      {profile && ` Profile: ${profile}.`}
      {gateway_shares_core_with.length > 0 && (
        <Warning>
          The gateway shares a physical core with{" "}
          {gateway_shares_core_with.join(" and ")}.
        </Warning>
      )}
      {cpu_boost && (
        <Warning>
          CPU boost was on, so the speed of the CPUs depended on how hot and how
          busy they were.
        </Warning>
      )}
    </>
  );
}

export function Method({ scenario }: { scenario: Scenario }) {
  const { machine, date } = scenario;
  const rows: Array<[string, ReactNode]> = [
    [
      "Machine",
      [
        machine.cpu_model,
        machine.physical_cores &&
          `${machine.physical_cores} cores / ${machine.logical_cpus} threads`,
        machine.memory_mb && `${format(machine.memory_mb / 1024)} GB memory`,
        machine.os,
        machine.virtual_machine && "virtual machine",
      ]
        .filter(Boolean)
        .join(", "),
    ],
    ["CPUs", <Cpus machine={machine} />],
    ["Load", describe(scenario)],
  ];
  if (!isPlanning(scenario)) {
    const { warmup_seconds, runs, seconds, rate } = scenario.settings;
    rows.push([
      "Runs",
      <>
        {warmup_seconds !== null &&
          `One warmup of ${warmup_seconds} seconds, which doesn't count, then `}
        {runs} run{runs === 1 ? "" : "s"} of {seconds} seconds.
        {runs > 1 &&
          ` All numbers come from the run with the median ${rate === null ? "RPS" : "p95"}.`}
      </>,
    ]);
  }
  rows.push([
    "Source",
    <>
      {formatDate(date)}
      {machine.commit && (
        <>
          , commit{" "}
          <ExternalLink href={`${REPOSITORY}/tree/${machine.commit}`}>
            {machine.commit}
          </ExternalLink>
        </>
      )}
      {machine.run_url && (
        <>
          , <ExternalLink href={machine.run_url}>workflow run</ExternalLink>
        </>
      )}
      {machine.k6 && `, ${machine.k6.split(" (")[0]}`}
    </>,
  ]);

  return (
    <Section id="method" title="How it was measured">
      <dl className="grid gap-x-6 gap-y-3 text-sm md:grid-cols-[6rem_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="max-w-4xl leading-relaxed">{value}</dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function Reproduce({ scenario }: { scenario?: Scenario }) {
  const [copied, setCopied] = useState(false);
  const commit = scenario?.machine.commit;
  // Without it, the gateway would get another number of CPUs.
  const profile = scenario?.machine.profile;
  const gateway = scenario?.gateways[0].id ?? "hive-router";
  const commands = [
    `git clone ${REPOSITORY}`,
    "cd graphql-gateways-benchmark",
    ...(commit ? [`git checkout ${commit}`] : []),
    "make doctor",
    `${profile ? `BENCH_PROFILE=${profile} ` : ""}make bench gateway=${gateway}${scenario ? ` mode=${scenario.mode}` : ""}`,
  ].join("\n");

  return (
    <Section
      id="reproduce"
      title="Reproduce it"
      description={
        <>
          <code>make doctor</code> tells you what is missing on your machine.
          Leave out <code>gateway</code> to run all of them. You need Linux to
          get results that can be compared.{" "}
          <ExternalLink href={`${REPOSITORY}#quick-start`}>
            All options
          </ExternalLink>
        </>
      }
    >
      <div className="bg-background relative border">
        <pre className="overflow-x-auto p-4 pr-14 text-sm leading-relaxed">
          {commands}
        </pre>
        <button
          type="button"
          aria-label="Copy the commands"
          className="text-muted-foreground hover:text-foreground absolute top-3 right-3 cursor-pointer p-1"
          onClick={() =>
            navigator.clipboard.writeText(commands).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            })
          }
        >
          {copied ? (
            <CheckIcon className="size-4" />
          ) : (
            <CopyIcon className="size-4" />
          )}
        </button>
      </div>
    </Section>
  );
}
