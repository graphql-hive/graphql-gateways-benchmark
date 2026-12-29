import { existsSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { basename, join, resolve } from "path";
import { tablemark } from "tablemark";

const NEWLINE = "\n";

function notEmpty<TValue>(value: TValue | null | undefined): value is TValue {
  return value !== null && value !== undefined;
}

type LimitedBy = "gateway" | "subgraphs" | "k6" | "rate" | "unknown";

// What limited the throughput of a run, see toolkit/usage.rs.
type Bottleneck = {
  limited_by: LimitedBy;
  ranked: boolean;
  reason: string | null;
  warnings: string[];
};

// Averages over the measured part of a run, see toolkit/usage.rs. Values that
// only Linux has are null elsewhere.
type RoleUsage = {
  cpu_pct: number;
  rss_max_mb: number;
  busy_pct: number | null;
  steal_pct: number | null;
  waiting_threads: number | null;
  voluntary_switches_s: number | null;
  involuntary_switches_s: number | null;
};

type Usage = {
  gateway: RoleUsage;
  subgraphs: RoleUsage;
  k6: RoleUsage;
  cpu_pressure_pct: number | null;
  throttled_pct: number | null;
  loopback_mb_s: number | null;
  new_connections_s: number | null;
  retransmits: number | null;
  listen_drops: number | null;
  // What subgraphs/cache.rs counted. Null if it was off.
  subgraph_cache?: { requests: number; hits: number } | null;
};

// Written by `toolkit machine`.
type Machine = {
  os: string | null;
  kernel: string | null;
  cpu_model: string | null;
  logical_cpus: number | null;
  physical_cores: number | null;
  k6: string | null;
  profile?: string | null;
  gateway_cpus: number[];
  subgraphs_cpus: number[];
  k6_cpus: number[];
  gateway_shares_core_with: string[];
  cpu_boost?: boolean | null;
};

// Written by `toolkit aggregate`.
type RunsReport = {
  measured_runs: number;
  median_by: "rps" | "p95";
  median_run: number;
  best_rps: number;
  worst_rps: number;
  cv_pct: number;
  version: string | null;
  runs: Array<{
    run: number;
    rps: number;
    p95: number;
    p99_9: number;
    success_rate: number;
    usage: Usage | null;
    bottleneck: Bottleneck | null;
  }>;
};

// Written by `toolkit report`.
type RunStats = {
  mem_max: number; // MB
  cpu_ms_per_request: number | null;
  success_rate: number;
  usage: Usage | null;
  bottleneck: Bottleneck | null;
};

// The modes of test.sh that this script reports.
const scenarios: Record<string, { title: string; description: string }> = {
  constant: {
    title: "Maximum throughput",
    description:
      "50 users, and each one sends its next request as soon as it got an answer. The subgraphs answer immediately, so this measures how much the gateway can do with its CPU.",
  },
  rate: {
    title: "Fixed request rate",
    description:
      "Every gateway gets the same number of requests per second, few enough for all of them. So nobody waits in a queue, and the latency and the CPU time per request can be compared directly.",
  },
  delay: {
    title: "Slow subgraphs",
    description:
      "Every subgraph request takes 4 ms longer, like a service that has to ask a database. The gateway has many more requests in progress at the same time, and every step of a query plan costs the client time.",
  },
  stress: {
    title: "Stress",
    description:
      "The number of users grows from 0 to 500 and goes back to 50, far more than any gateway can answer immediately. This shows how the latency and the memory grow.",
  },
};

const roles = ["gateway", "subgraphs", "k6"] as const;

function formatNumber(value: number | null | undefined, digits = 0) {
  return value == null ? "-" : value.toFixed(digits);
}

// "99 / 61 / 48": how busy the CPUs of each role were, in percent.
function formatBusy(usage: Usage | null | undefined) {
  return usage
    ? roles.map((role) => formatNumber(usage[role].busy_pct)).join(" / ")
    : "-";
}

function formatSwitches(usage: RoleUsage) {
  return usage.voluntary_switches_s == null ||
    usage.involuntary_switches_s == null
    ? "-"
    : formatNumber(usage.voluntary_switches_s + usage.involuntary_switches_s);
}

function describeMachine(machine: Machine) {
  return `${machine.cpu_model ?? "unknown CPU"}, ${
    machine.physical_cores ?? "?"
  } cores / ${machine.logical_cpus ?? "?"} threads`;
}

// CI can give every gateway another machine, and then part of the difference
// between two gateways comes from the machine.
function describeMachines(
  reports: Array<{ name: string; machine: Machine | null }>
) {
  const gatewaysByMachine = new Map<string, string[]>();
  for (const { name, machine } of reports) {
    if (machine) {
      const description = describeMachine(machine);
      gatewaysByMachine.set(description, [
        ...(gatewaysByMachine.get(description) ?? []),
        name,
      ]);
    }
  }
  const machines = [...gatewaysByMachine];
  const sharing = new Set(
    reports.flatMap((r) => r.machine?.gateway_shares_core_with ?? [])
  );
  const notes = [
    sharing.size > 0 &&
      `The gateway shared a physical core with ${[...sharing].join(
        " and "
      )}, which slows it down when they are busy.`,
    reports.some((r) => r.machine?.cpu_boost) &&
      "CPU boost was on, so the speed of the CPUs depended on how hot and how busy they were.",
  ].filter(Boolean);
  if (machines.length === 0) {
    return "";
  }
  if (machines.length === 1) {
    return [`All gateways ran on: ${machines[0][0]}.`, ...notes].join(" ");
  }
  return [
    "⚠️ **These gateways ran on different CPUs**, so part of the difference between them comes from the machine:",
    "",
    ...machines.map(([machine, names]) => `- ${machine}: ${names.join(", ")}`),
    ...(notes.length > 0 ? ["", notes.join(" ")] : []),
  ].join("\n");
}

function readOptionalJson<T>(filePath: string): T | null {
  return existsSync(filePath)
    ? (JSON.parse(readFileSync(filePath, "utf8")) as T)
    : null;
}

function formatSummary(title: string, content: string) {
  return `<details>
  <summary>${title}</summary>

  ${content}
  </details>`;
}

function generateReport(resultsPath: string) {
  const mode = basename(resolve(resultsPath));
  const scenario = scenarios[mode];
  if (!scenario) {
    throw new Error(`Not a scenario: ${resultsPath}`);
  }
  const fixedRate = mode === "rate";
  console.info(`Generating the report of ${resultsPath}`);
  const gateways = readdirSync(resultsPath, { withFileTypes: true })
    .filter((r) => r.isDirectory())
    .map((r) => r.name);

  const reportsData = gateways.map((name) => {
    const fullPath = join(resultsPath, name);
    console.log(`Processing directory: ${fullPath}`);
    const jsonSummaryFilePath = join(fullPath, "./k6_summary.json");

    if (!existsSync(jsonSummaryFilePath)) {
      console.warn(
        `Could not find k6_summary.json in ${fullPath}! Skipping...`
      );

      return null;
    }

    const txtSummaryFilePath = join(fullPath, "./k6_summary.txt");

    const jsonSummary = JSON.parse(readFileSync(jsonSummaryFilePath, "utf8"));

    return {
      name,
      path: fullPath,
      jsonSummary,
      txtSummary: readFileSync(txtSummaryFilePath, "utf8"),
      rps: Math.floor(jsonSummary.metrics.http_reqs.values.rate),
      p95: jsonSummary.metrics.http_req_duration.values["p(95)"] as number,
      vus: jsonSummary.vus,
      seconds: jsonSummary.seconds,
      rate: jsonSummary.rate,
      runs: readOptionalJson<RunsReport>(join(fullPath, "./runs.json")),
      stats: readOptionalJson<RunStats>(join(fullPath, "./stats.json")),
      machine: readOptionalJson<Machine>(join(fullPath, "./machine.json")),
    };
  });
  // Lowest latency first at a fixed rate, otherwise highest RPS. Gateways with
  // failed requests go last: failing is fast.
  const hasFailures = (r: { stats: RunStats | null }) =>
    r.stats != null && r.stats.success_rate < 1;
  const validReportsData = reportsData
    .filter(notEmpty)
    .sort(
      (a, b) =>
        Number(hasFailures(a)) - Number(hasFailures(b)) ||
        (fixedRate ? a.p95 - b.p95 : b.rps - a.rps)
    );
  if (validReportsData.length === 0) {
    throw new Error(`No results in ${resultsPath}`);
  }

  console.log(`Found ${validReportsData.length} valid reports`);

  const markdownLines: string[] = [
    `## ${scenario.title} (\`${mode}\`)`,
    NEWLINE,
    scenario.description,
    NEWLINE,
    fixedRate
      ? `k6 sent ${validReportsData[0].rate} requests per second for ${validReportsData[0].seconds} seconds.`
      : `k6 ran up to ${validReportsData[0].vus} users for ${validReportsData[0].seconds} seconds.`,
    NEWLINE,
    `Each gateway got one warmup, which is discarded, and ${Math.max(
      ...validReportsData.map((v) => v.runs?.measured_runs ?? 1)
    )} measured run(s). All numbers come from the run with the median ${
      fixedRate ? "p95" : "RPS"
    }. CV is the standard deviation of the ${
      fixedRate ? "p95" : "RPS"
    } across the runs, relative to the median: when two gateways differ by less than that, treat them as equal.`,
    NEWLINE,
    fixedRate
      ? "A result is only ranked when the gateway answered every request, the CPUs of the subgraphs and of k6 were at most 75% busy, and nothing else took 5% or more of the gateway's CPUs."
      : "A result is only ranked when the gateway was the limit: its CPUs were at least 95% busy, the CPUs of the subgraphs and of k6 at most 75%, nothing else took 5% or more of the gateway's CPUs, and no request failed. `≥` marks a gateway that was held back by the subgraphs or by k6, so it can do at least that much.",
    NEWLINE,
    describeMachines(validReportsData),
    NEWLINE,
    "### Comparison",
    NEWLINE,
    tablemark(
      validReportsData.map((v) => {
        const notes: string[] = [];

        if (v.jsonSummary.metrics.http_req_failed.values.passes > 0) {
          notes.push(
            `${v.jsonSummary.metrics.http_req_failed.values.passes} failed requests`
          );
        }

        const checks: Array<{
          fails: number;
          name: string;
        }> = v.jsonSummary.root_group.checks;
        const http200Check = checks.find(
          (c) => c.name === "response code was 200"
        );
        const graphqlErrors = checks.find(
          (c) => c.name === "no graphql errors"
        );
        const responseStructure = checks.find(
          (c) => c.name === "valid response structure"
        );


        if (http200Check!.fails > 0) {
          notes.push(`${http200Check!.fails} non-200 responses`);
        }

        if (graphqlErrors!.fails > 0) {
          notes.push(`${graphqlErrors!.fails} unexpected GraphQL errors`);
        }

        if (responseStructure!.fails > 0) {
          notes.push(
            `non-compatible response structure (${responseStructure!.fails})`
          );
        }

        const otherFailedRuns = (v.runs?.runs ?? []).filter(
          (r) => r.run !== v.runs!.median_run && r.success_rate < 1
        );
        if (otherFailedRuns.length > 0) {
          notes.push(
            `failures in run ${otherFailedRuns.map((r) => r.run).join(", ")}`
          );
        }

        const bottleneck = v.stats?.bottleneck;
        const heldBack =
          !hasFailures(v) &&
          (bottleneck?.limited_by === "subgraphs" ||
            bottleneck?.limited_by === "k6");
        const remarks = [
          ...(bottleneck?.reason && !hasFailures(v) ? [bottleneck.reason] : []),
          ...(bottleneck?.warnings ?? []),
        ];

        const spread = v.runs && v.runs.measured_runs > 1 ? v.runs : null;

        const note = [
          notes.length === 0 ? "✅" : "❌ " + notes.join(", "),
          ...(remarks.length > 0 ? ["⚠️ " + remarks.join(", ")] : []),
        ].join(" ");
        const ranked = bottleneck ? (bottleneck.ranked ? "yes" : "no") : "-";
        const cv = spread ? `${spread.cv_pct.toFixed(1)}%` : "-";
        const memory = v.stats ? `${v.stats.mem_max} MB` : "-";
        const requests = `${v.jsonSummary.metrics.http_reqs.values.count} total, ${v.jsonSummary.metrics.http_req_failed.values.passes} failed`;
        const cpu = formatNumber(v.stats?.cpu_ms_per_request, 2);
        const duration = v.jsonSummary.metrics.http_req_duration.values;

        if (fixedRate) {
          return {
            gw: v.name,
            version: v.runs?.version ?? "-",
            p95: duration["p(95)"].toFixed(1),
            cv,
            med: duration.med.toFixed(1),
            p99: duration["p(99)"].toFixed(1),
            cpu,
            ranked,
            busy: formatBusy(v.stats?.usage),
            requests,
            memory,
            notes: note,
          };
        }

        return {
          gw: v.name,
          version: v.runs?.version ?? "-",
          rps: `${heldBack ? "≥ " : ""}${Math.round(v.rps)}`,
          ranked,
          limitedBy: bottleneck?.limited_by ?? "-",
          busy: formatBusy(v.stats?.usage),
          range: spread
            ? `${Math.round(spread.worst_rps)} - ${Math.round(spread.best_rps)}`
            : "-",
          cv,
          requests,
          duration: `avg: ${Math.round(duration.avg)}ms, p95: ${Math.round(
            duration["p(95)"]
          )}ms`,
          cpu,
          memory,
          notes: note,
        };
      }),
      {
        columns: fixedRate
          ? [
              { name: "Gateway" },
              { name: "Version" },
              { name: "p95 (ms) ⬆️", align: "center" },
              { name: "CV", align: "center" },
              { name: "p50 (ms)", align: "center" },
              { name: "p99 (ms)", align: "center" },
              { name: "CPU per request (ms)", align: "center" },
              { name: "Ranked", align: "center" },
              { name: "CPUs busy: gateway / subgraphs / k6 (%)", align: "center" },
              { name: "Requests", align: "center" },
              { name: "Peak memory", align: "center" },
              { name: "Notes", align: "left" },
            ]
          : [
              { name: "Gateway" },
              { name: "Version" },
              { name: "RPS ⬇️", align: "center" },
              { name: "Ranked", align: "center" },
              { name: "Limited by", align: "center" },
              { name: "CPUs busy: gateway / subgraphs / k6 (%)", align: "center" },
              { name: "Worst - best RPS", align: "center" },
              { name: "CV", align: "center" },
              { name: "Requests", align: "center" },
              { name: "Duration", align: "center" },
              { name: "CPU per request (ms)", align: "center" },
              { name: "Peak memory", align: "center" },
              { name: "Notes", align: "left" },
            ],
      }
    ),
    NEWLINE,
    formatSummary(
      "Resource usage and machines",
      [
        "Averages over the measured part of the median run. CPU: 100% is one logical CPU. Waiting threads were ready to run but had no CPU. CPU pressure is the share of the time in which any thread on the machine waited for a CPU.",
        NEWLINE,
        tablemark(
          validReportsData.flatMap((v) => {
            const usage = v.stats?.usage;
            return usage
              ? roles.map((role) => ({
                  gw: v.name,
                  role,
                  cpus: v.machine?.[`${role}_cpus`].join(",") || "not pinned",
                  cpu: `${formatNumber(usage[role].cpu_pct)}%`,
                  memory: `${formatNumber(usage[role].rss_max_mb)} MB`,
                  waiting: formatNumber(usage[role].waiting_threads, 1),
                  switches: formatSwitches(usage[role]),
                  steal: formatNumber(usage[role].steal_pct, 1),
                }))
              : [];
          }),
          {
            columns: [
              { name: "Gateway" },
              { name: "Role" },
              { name: "CPU ids", align: "center" },
              { name: "CPU", align: "center" },
              { name: "Peak memory", align: "center" },
              { name: "Waiting threads", align: "center" },
              { name: "Context switches/s", align: "center" },
              { name: "Steal (%)", align: "center" },
            ],
          }
        ),
        NEWLINE,
        tablemark(
          validReportsData.map((v) => {
            const usage = v.stats?.usage;
            return {
              gw: v.name,
              machine: v.machine ? describeMachine(v.machine) : "-",
              system: v.machine
                ? `${v.machine.os ?? "-"}, ${v.machine.kernel ?? "-"}`
                : "-",
              pressure: formatNumber(usage?.cpu_pressure_pct),
              throttled: formatNumber(usage?.throttled_pct),
              loopback: formatNumber(usage?.loopback_mb_s),
              connections: formatNumber(usage?.new_connections_s, 1),
              retransmits: formatNumber(usage?.retransmits),
              drops: formatNumber(usage?.listen_drops),
              cached: usage?.subgraph_cache
                ? formatNumber(
                    (usage.subgraph_cache.hits /
                      Math.max(usage.subgraph_cache.requests, 1)) *
                      100,
                    1
                  )
                : "-",
            };
          }),
          {
            columns: [
              { name: "Gateway" },
              { name: "CPU" },
              { name: "System" },
              { name: "CPU pressure (%)", align: "center" },
              { name: "CPU quota hit (%)", align: "center" },
              { name: "Loopback MB/s", align: "center" },
              { name: "New connections/s", align: "center" },
              { name: "TCP retransmits", align: "center" },
              { name: "Dropped connections", align: "center" },
              { name: "Subgraph answers from memory (%)", align: "center" },
            ],
          }
        ),
        NEWLINE,
        [
          validReportsData[0].machine?.k6,
          validReportsData[0].machine?.profile &&
            `CPUs per role: profiles/${validReportsData[0].machine.profile}.env`,
        ]
          .filter(Boolean)
          .join(", "),
        NEWLINE,
      ].join("\n")
    ),
    NEWLINE,
    validReportsData
      .map((info) =>
        formatSummary(
          `Summary for: ${info.name}`,
          [
            ...(info.runs
              ? [
                  `**Measured runs** (median: run ${info.runs.median_run})`,
                  NEWLINE,
                  tablemark(
                    info.runs.runs.map((r) => ({
                      run: r.run,
                      rps: Math.round(r.rps),
                      p95: `${Math.round(r.p95)}ms`,
                      p999: `${Math.round(r.p99_9)}ms`,
                      success: `${(r.success_rate * 100).toFixed(2)}%`,
                      limitedBy: r.bottleneck?.limited_by ?? "-",
                      busy: formatBusy(r.usage),
                    })),
                    {
                      columns: [
                        { name: "Run" },
                        { name: "RPS", align: "center" },
                        { name: "p95", align: "center" },
                        { name: "p99.9", align: "center" },
                        { name: "Success rate", align: "center" },
                        { name: "Limited by", align: "center" },
                        {
                          name: "CPUs busy: gateway / subgraphs / k6 (%)",
                          align: "center",
                        },
                      ],
                    }
                  ),
                  NEWLINE,
                ]
              : []),
            "**K6 Output** (median run)",
            NEWLINE,
            NEWLINE,
            "```",
            info.txtSummary,
            "```",
            NEWLINE,
          ].join("\n")
        )
      )
      .join("\n\n"),
  ];

  const markdown = markdownLines.join("\n");
  writeFileSync(`${mode}_result.md`, markdown);
}

generateReport(process.argv[2]);
