// Written by `toolkit website` (toolkit/website.rs), which describes the fields.
// It is not in git; without it, the page says that there are no results.
const [data] = Object.values(
  import.meta.glob<{ scenarios: unknown[] }>("../../results.json", {
    eager: true,
    import: "default",
  })
);

export interface Machine {
  run_url: string | null;
  os: string | null;
  cpu_model: string | null;
  logical_cpus: number | null;
  physical_cores: number | null;
  virtual_machine: boolean | null;
  /** Null when unknown, and missing in older results. */
  cpu_boost?: boolean | null;
  memory_mb: number | null;
  k6: string | null;
  commit: string | null;
  /** The file in profiles/ that the CPUs come from. */
  profile: string | null;
  gateway_cpus: number[];
  subgraphs_cpus: number[];
  k6_cpus: number[];
  gateway_shares_core_with: string[];
}

export interface Gateway {
  id: string;
  /** The same as in the federation audit. */
  name: string;
  repository: string | null;
  version: string | null;
  success_rate: number;
}

export interface Samples {
  seconds: number[];
  users: number[];
  rps: number[];
  avg_ms: Array<number | null>;
  cpu_pct: number[];
  memory_mb: number[];
}

export interface LoadGateway extends Gateway {
  rps: number;
  p50: number;
  p95: number;
  p99: number;
  lowest: number;
  highest: number;
  cv_pct: number | null;
  cpu_ms_per_request: number | null;
  rps_per_cpu: number | null;
  memory_mb: number;
  ranked: boolean;
  limited_by: string;
  reason: string | null;
  warnings: string[];
  gateway_busy: number | null;
  subgraphs_busy: number | null;
  k6_busy: number | null;
  samples: Samples;
}

export interface LoadSettings {
  warmup_seconds: number | null;
  runs: number;
  seconds: number;
  users: number;
  rate: number | null;
  subgraph_delay_ms: number;
}

interface Latency {
  p50: number | null;
  p95: number | null;
  p99: number | null;
}

export interface PlanningGateway extends Gateway {
  overhead_ms: number | null;
  queries: Array<{
    name: string;
    overhead: Latency;
    cold: Latency;
    warm: Latency;
    plan: { fetches: number; subgraphs: number; depth: number } | null;
  }>;
}

export interface PastRun {
  date: string;
  commit: string | null;
  run_url: string | null;
  machine: string;
  gateways: Array<{
    id: string;
    version: string | null;
    value: number | null;
    ranked: boolean;
  }>;
}

interface ScenarioBase {
  title: string;
  date: string;
  machine: Machine;
  history: PastRun[];
}

export interface LoadScenario extends ScenarioBase {
  mode: "constant" | "rate" | "delay" | "stress";
  settings: LoadSettings;
  gateways: LoadGateway[];
}

export interface PlanningScenario extends ScenarioBase {
  mode: "planning" | "planning-large";
  settings: null;
  gateways: PlanningGateway[];
}

export type Scenario = LoadScenario | PlanningScenario;

export const scenarios = (data?.scenarios ?? []) as Scenario[];

export const REPOSITORY =
  "https://github.com/graphql-hive/graphql-gateways-benchmark";
export const AUDIT =
  "https://the-guild.dev/graphql/hive/federation-gateway-audit";

export function isPlanning(scenario: Scenario): scenario is PlanningScenario {
  return scenario.settings === null;
}

/** What the gateways of a scenario are sorted by. */
export function mainMetric(scenario: Scenario) {
  if (isPlanning(scenario)) {
    return { name: "Planning overhead", unit: "ms", lowerIsBetter: true };
  }
  return scenario.settings.rate === null
    ? { name: "Requests per second", unit: "RPS", lowerIsBetter: false }
    : { name: "p95 latency", unit: "ms", lowerIsBetter: true };
}

/** Its own CPUs were not at their limit, so it can do at least this much. */
export function heldBack(gateway: LoadGateway) {
  return (
    gateway.success_rate === 1 &&
    (gateway.limited_by === "subgraphs" || gateway.limited_by === "k6")
  );
}

/** What k6 did, in one sentence. */
export function describe(scenario: Scenario): string {
  if (isPlanning(scenario)) {
    return scenario.mode === "planning"
      ? "One user sends every query twice: new to the gateway, and repeated. The difference is the cost of planning it."
      : `The same as "Query planning", with a supergraph and queries that are much larger.`;
  }
  const { users, rate, seconds, subgraph_delay_ms } = scenario.settings;
  const count = format(users);
  switch (scenario.mode) {
    case "constant":
      return `${count} users for ${seconds} seconds. Each sends its next request once it got an answer. Shows the maximum throughput.`;
    case "rate":
      return `${format(rate)} requests per second for ${seconds} seconds, the same for every gateway. Shows latency and CPU time without a queue.`;
    case "delay":
      return `${count} users for ${seconds} seconds, and every subgraph takes ${subgraph_delay_ms} ms longer. Shows the throughput when subgraphs are not instant.`;
    case "stress":
      return `Up to ${count} users within ${seconds} seconds. Shows how latency and memory grow when there is too much traffic.`;
  }
}

// The page is rendered at build time and again in the browser, so nothing here
// may depend on the visitor's language or time zone.

export function format(value: number | null, digits = 0): string {
  return value === null
    ? "–"
    : value.toLocaleString("en-US", {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
}

/** Three digits, or all of the digits before the decimal point. */
export function formatShort(value: number | null): string {
  return format(value, (value ?? 0) >= 100 ? 0 : (value ?? 0) >= 10 ? 1 : 2);
}

export function formatMs(value: number | null): string {
  return value === null ? "–" : `${formatShort(value)} ms`;
}

export function formatPercent(rate: number): string {
  // 99.996% must not look like everything worked.
  return rate === 1 ? "100%" : `${format(Math.floor(rate * 10000) / 100, 2)}%`;
}

export function formatDate(date: string): string {
  return new Date(date).toLocaleDateString("en-US", {
    dateStyle: "medium",
    timeZone: "UTC",
  });
}
