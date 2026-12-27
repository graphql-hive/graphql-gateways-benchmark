import { existsSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";
import * as vl from "vega-lite";
import * as v from "vega";

const IGNORED_DIRS = ["node_modules"];
const NEWLINE = "\n";

const {
  CF_IMAGES_LINK,
  CF_IMAGES_TOKEN,
  GITHUB_RUN_ID = "local",
} = process.env;

async function uploadImageToCloudflare(filename: string, filePath: string) {
  if (!CF_IMAGES_LINK) {
    console.warn("CF_IMAGES_LINK is not set, skipping image upload");
    return null;
  }
  if (!existsSync(filePath)) {
    console.warn(`Image file not found, skipping upload: ${filePath}`);
    return null;
  }
  console.log("Uploading image to cloudflare");
  const buffer = readFileSync(filePath);
  const blob = new Blob([buffer], { type: "image/png" });
  const form = new FormData();

  form.append("file", blob, filename);

  const res = await fetch(CF_IMAGES_LINK!, {
    method: "POST",
    body: form,
    headers: {
      Authorization: `Bearer ${CF_IMAGES_TOKEN}`,
    },
  });

  console.log(`Got a response from cloudflare (status=${res.status})`);

  if (!res.ok) {
    console.error(`Failed to upload image to Cloudflare: ${res.statusText}`);
    return null;
  }

  const data = await res.json();
  const url = data.result.variants[0];

  console.log(`Image ${filename} uploaded to Cloudflare: ${url}`);
  return data.result.variants[0];
}

function notEmpty<TValue>(value: TValue | null | undefined): value is TValue {
  return value !== null && value !== undefined;
}

type LimitedBy = "gateway" | "subgraphs" | "k6" | "unknown";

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
};

// Written by `toolkit aggregate`.
type RunsReport = {
  measured_runs: number;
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
  success_rate: number;
  usage: Usage | null;
  bottleneck: Bottleneck | null;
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
  const sharingNote =
    sharing.size > 0
      ? ` The gateway shared a physical core with ${[...sharing].join(
          " and "
        )}, which slows it down when they are busy.`
      : "";
  if (machines.length === 0) {
    return "";
  }
  if (machines.length === 1) {
    return `All gateways ran on: ${machines[0][0]}.${sharingNote}`;
  }
  return [
    "⚠️ **These gateways ran on different CPUs**, so part of the difference between them comes from the machine:",
    "",
    ...machines.map(([machine, names]) => `- ${machine}: ${names.join(", ")}`),
    ...(sharingNote ? ["", sharingNote.trim()] : []),
  ].join("\n");
}

function readOptionalJson<T>(filePath: string): T | null {
  return existsSync(filePath)
    ? (JSON.parse(readFileSync(filePath, "utf8")) as T)
    : null;
}

function readCsv(filePath: string): Array<Record<string, string>> {
  if (!existsSync(filePath)) {
    return [];
  }
  const [header, ...lines] = readFileSync(filePath, "utf8").trim().split("\n");
  const names = header.split(",");
  return lines.map((line) => {
    const values = line.split(",");
    return Object.fromEntries(names.map((name, i) => [name, values[i] ?? ""]));
  });
}

async function renderSvg(spec: vl.TopLevelSpec) {
  const view = new v.View(v.parse(vl.compile(spec).spec), { renderer: "none" });
  return view.toSVG();
}

// How the median run went, second by second.
function runChartSpec(directory: string): vl.TopLevelSpec | null {
  const load = readCsv(join(directory, "data.csv"));
  const resources = readCsv(join(directory, "resources.csv"));
  if (load.length === 0 || resources.length === 0) {
    return null;
  }

  const points = (
    rows: Array<Record<string, string>>,
    column: string,
    name: string,
    scale = 1
  ) =>
    rows
      .filter((row) => row[column])
      .map((row) => ({
        seconds: Number(row.Seconds),
        name,
        value: Number(row[column]) * scale,
      }));
  const lines = (title: string, values: ReturnType<typeof points>) => ({
    width: 600,
    height: 120,
    data: { values },
    mark: { type: "line" as const },
    encoding: {
      x: {
        field: "seconds",
        type: "quantitative" as const,
        title: "Seconds",
      },
      y: { field: "value", type: "quantitative" as const, title },
      color: { field: "name", type: "nominal" as const, title: null },
    },
  });

  return {
    $schema: "https://vega.github.io/schema/vega-lite/v5.json",
    background: "white",
    resolve: { scale: { color: "independent" } },
    vconcat: [
      lines("Requests/s", points(load, "RPS", "requests/s")),
      lines("Duration (ms)", points(load, "P95_ms", "p95")),
      lines("CPUs busy (%)", [
        ...points(resources, "Gateway_Busy", "gateway"),
        ...points(resources, "Subgraphs_Busy", "subgraphs"),
        ...points(resources, "K6_Busy", "k6"),
      ]),
      lines(
        "Gateway memory (MB)",
        points(resources, "Gateway_RSS_KB", "memory", 1 / 1024)
      ),
    ],
  };
}

async function uploadRunChart(name: string, directory: string) {
  // A missing chart is no reason to lose the report.
  try {
    const spec = runChartSpec(directory);
    if (!spec) {
      return null;
    }
    const filePath = join(directory, "report.svg");
    writeFileSync(filePath, await renderSvg(spec));
    return await uploadImageToCloudflare(
      `${GITHUB_RUN_ID}-${name}-report.svg`,
      filePath
    );
  } catch (error) {
    console.error(`Unable to draw the chart of ${name}:`, error);
    return null;
  }
}

function formatSummary(title: string, content: string) {
  return `<details>
  <summary>${title}</summary>

  ${content}
  </details>`;
}

async function generateReport(artifactsRootPath: string) {
  console.info(`Generating report based on artifacts in ${artifactsRootPath}`);
  const foundDirectories = readdirSync(artifactsRootPath, {
    withFileTypes: true,
  })
    .filter((r) => r.isDirectory() && !IGNORED_DIRS.includes(r.name))
    .filter(
      (r) =>
        r.name.startsWith(process.env.SCENARIO_ARTIFACTS_PREFIX!)
    )
    .map((r) => r.name);

  console.info(
    `Found the following directories to look reports in: ${foundDirectories.join(
      ", "
    )}`
  );

  if (foundDirectories.length === 0) {
    throw new Error("No directories found to generate report from!");
  }

  const reportsData = await Promise.all(
    foundDirectories.map(async (dirName) => {
      const fullPath = join(artifactsRootPath, dirName);
      console.log(`Processing directory: ${fullPath}`);
      const jsonSummaryFilePath = join(fullPath, "./k6_summary.json");

      if (!existsSync(jsonSummaryFilePath)) {
        console.warn(
          `Could not find k6_summary.json in ${fullPath}! Skipping...`
        );

        return null;
      }

      const txtSummaryFilePath = join(fullPath, "./k6_summary.txt");

      const name = dirName.replace(process.env.SCENARIO_ARTIFACTS_PREFIX!, "");
      const chartUrl = await uploadRunChart(name, fullPath);

      const jsonSummary = JSON.parse(readFileSync(jsonSummaryFilePath, "utf8"));

      return {
        name,
        path: fullPath,
        jsonSummary,
        txtSummary: readFileSync(txtSummaryFilePath, "utf8"),
        rps: Math.floor(jsonSummary.metrics.http_reqs.values.rate),
        chartUrl,
        vus: jsonSummary.vus,
        duration: jsonSummary.duration,
        runs: readOptionalJson<RunsReport>(join(fullPath, "./runs.json")),
        stats: readOptionalJson<RunStats>(join(fullPath, "./stats.json")),
        machine: readOptionalJson<Machine>(join(fullPath, "./machine.json")),
      };
    })
  );
  // Highest RPS first. Gateways with failed requests go last: failing is fast.
  const hasFailures = (r: { stats: RunStats | null }) =>
    r.stats != null && r.stats.success_rate < 1;
  const validReportsData = reportsData
    .filter(notEmpty)
    .sort(
      (a, b) =>
        Number(hasFailures(a)) - Number(hasFailures(b)) || b.rps - a.rps
    );

  console.log(`Found ${validReportsData.length} valid reports`);

  const vega: vl.TopLevelSpec = {
    width: 600,
    height: 400,
    background: null as any,
    $schema: "https://vega.github.io/schema/vega-lite/v5.json",
    description: "",
    data: {
      values: validReportsData.map((v) => {
        return {
          "gateway-setup": v.name,
          rps: v.rps,
          ranked: v.stats?.bottleneck?.ranked ? "ranked" : "not ranked",
        };
      }),
    },
    mark: "bar",
    encoding: {
      x: {
        field: "gateway-setup",
        type: "nominal",
        sort: "-y",
      },
      y: {
        field: "rps",
        type: "quantitative",
      },
      color: {
        field: "ranked",
        type: "nominal",
        title: null,
        scale: {
          domain: ["ranked", "not ranked"],
          range: ["#4c78a8", "#bab0ac"],
        },
      },
    },
  };

  writeFileSync("report.svg", await renderSvg(vega));

  const reportChartUrl = await uploadImageToCloudflare(
    `${GITHUB_RUN_ID}-report.svg`,
    "report.svg"
  );

  const descriptions = {
    "constant": "This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. It's being executed with a constant amount of VUs over a fixed amount of time. It measure things like memory usage, CPU usage, average RPS. It also includes a summary of the entire execution, and metrics information about HTTP execution times.",
    "ramping": "This scenario runs 4 subgraphs and a GraphQL gateway with Federation spec, and runs a heavy query. We are running a heavy load of concurrent VUs to measure response time and other stats, during stress. It measure things like memory usage, CPU usage, response times. It also includes a summary of the entire execution, and metrics information about HTTP execution times.",
  }

  const { tablemark } = await import('tablemark');

  const markdownLines: string[] = [
    `## Overview for: \`${process.env.SCENARIO_TITLE}\``,
    NEWLINE,
    process.env.SCENARIO_TITLE?.includes("constant") ? descriptions.constant : descriptions.ramping,
    NEWLINE,
    `This scenario was running ${validReportsData[0].vus} VUs over ${validReportsData[0].duration}`,
    NEWLINE,
    `Each gateway got one warmup, which is discarded, and ${Math.max(
      ...validReportsData.map((v) => v.runs?.measured_runs ?? 1)
    )} measured run(s). All numbers come from the run with the median RPS. CV is the standard deviation of the RPS across the runs, relative to the median: when two gateways differ by less than that, treat them as equal.`,
    NEWLINE,
    "A result is only ranked when the gateway was the limit: its CPUs were at least 95% busy, the CPUs of the subgraphs and of k6 at most 75%, nothing else took 5% or more of the gateway's CPUs, and no request failed. `≥` marks a gateway that was held back by the subgraphs or by k6, so it can do at least that much.",
    NEWLINE,
    describeMachines(validReportsData),
    NEWLINE,
    "### Comparison",
    NEWLINE,
    reportChartUrl
      ? `<img src="${reportChartUrl}" alt="Comparison" />`
      : "**no-chart-available**",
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

        return {
          gw: v.name,
          version: v.runs?.version ?? "-",
          rps: `${heldBack ? "≥ " : ""}${Math.round(v.rps)}`,
          ranked: bottleneck ? (bottleneck.ranked ? "yes" : "no") : "-",
          limitedBy: bottleneck?.limited_by ?? "-",
          busy: formatBusy(v.stats?.usage),
          range: spread
            ? `${Math.round(spread.worst_rps)} - ${Math.round(spread.best_rps)}`
            : "-",
          cv: spread ? `${spread.cv_pct.toFixed(1)}%` : "-",
          requests: `${v.jsonSummary.metrics.http_reqs.values.count} total, ${v.jsonSummary.metrics.http_req_failed.values.passes} failed`,
          duration: `avg: ${Math.round(
            v.jsonSummary.metrics.http_req_duration.values.avg
          )}ms, p95: ${Math.round(
            v.jsonSummary.metrics.http_req_duration.values["p(95)"]
          )}ms`,
          memory: v.stats ? `${v.stats.mem_max} MB` : "-",
          notes: [
            notes.length === 0 ? "✅" : "❌ " + notes.join(", "),
            ...(remarks.length > 0 ? ["⚠️ " + remarks.join(", ")] : []),
          ].join(" "),
        };
      }),
      {
        columns: [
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
            ...(info.chartUrl
              ? [
                  "**Over time** (median run)",
                  NEWLINE,
                  `<img src="${info.chartUrl}" alt="Requests, duration, CPU and memory over time" />`,
                  NEWLINE,
                ]
              : []),
          ].join("\n")
        )
      )
      .join("\n\n"),
  ];

  const markdown = markdownLines.join("\n");
  writeFileSync("result.md", markdown);
  writeFileSync("report.vega.json", JSON.stringify(vega, null, 2));
}

const artifactsRootPath = process.argv[2] || __dirname;

generateReport(artifactsRootPath).catch(e => {
  console.error(e);
  process.exit(1);
});

import { globSync } from "node:fs";

if (!process.env.SCENARIO_ARTIFACTS_PREFIX?.includes("delay")) {
  const dataCsvs = globSync(join(artifactsRootPath, "*/data.csv"));

  let allLines: string[] = [];
  let headerLine: string | null = null;
  for (const dataCsvPath of dataCsvs) {
    if (dataCsvPath.includes("/" + process.env.SCENARIO_ARTIFACTS_PREFIX!)) {
      const dirName = dataCsvPath.split("/").slice(-2, -1)[0];
      console.log(`Found CSV at path: ${dataCsvPath} on dir ${dirName}`);
      const gatewayName = dirName.replaceAll(process.env.SCENARIO_ARTIFACTS_PREFIX!, "");
      console.log(`Processing CSV for gateway ${gatewayName} at path ${dataCsvPath}`);
      const csvStr = readFileSync(dataCsvPath, "utf-8");
      const csvLines = csvStr.split("\n").filter((line) => line.trim() !== "");
      headerLine = csvLines[0];
      const dataLines = csvLines.slice(1).filter((line) => line.trim() !== "").map(line => `${gatewayName},${line}`);
      allLines.push(...dataLines);
    }
  }
  if (!headerLine) {
    headerLine = "Seconds,VUs,RPS,P95_ms,Req_success_rate,Total_CPU,Total_RSS_KB";
  }

  headerLine = `Gateway,${headerLine}`;

  const finalCsv = [headerLine, ...allLines].join("\n");
  const loadMode = process.env.SCENARIO_ARTIFACTS_PREFIX?.includes("constant") ? "constant" : "stress";
  const outFile = `${loadMode}-data.csv`;
  writeFileSync(join(__dirname, "..", "website", outFile), finalCsv);
}
