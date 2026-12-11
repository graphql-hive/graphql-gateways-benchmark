import type { GatewayName } from "@/lib/data";
import { GatewayNameLabel } from "./common";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
} from "./ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "./ui/table";

function ValueWithUnit(props: { value: string | number; unit: string }) {
  return (
    <span>
      {props.value}
      <span className="text-muted-foreground"> {props.unit}</span>
    </span>
  );
}

function TableHeaderCell(props: {
  className: string;
  children: React.ReactNode;
  title: string;
  href: string;
}) {
  return (
    <TableHead className={props.className}>
      <a
        href={props.href}
        className="underline underline-offset-2 decoration-gray-500 hover:opacity-75"
        title={props.title}
      >
        {props.children}
      </a>
    </TableHead>
  );
}

export function StressTestIntro(props: {
  auditScores: Record<GatewayName, string> | null;
}) {
  const { auditScores } = props;

  return (
    <Intro
      auditScores={auditScores}
      description={
        <>
          This benchmark measured speed, efficiency, and - most critically -
          reliability under a high-concurrency stress test.
          <br />
          The summary data below highlights two distinct classes of behavior:
          gateways that remain 100% reliable under pressure and those that begin
          to shed load.
        </>
      }
      loadGeneration={
        <>
          k6 ramps traffic according to predefined stress patterns to a{" "}
          <strong>target of 500 VUs</strong> over <strong>60 seconds</strong> to
          simulate heavy usage.
        </>
      }
      data={{
        "hive-router": {
          version: "v0.3.27",
          website: "https://github.com/graphql-hive/router",
          rps: 2412.33,
          p95: 219.29,
          p99_9: 299.94,
          cpu: 46,
          mem: 57,
          reliability: 100,
        },
        "hive-gateway": {
          version: "v3.1.0",
          website: "https://github.com/graphql-hive/gateway",
          rps: 2273.73,
          p95: 224.21,
          p99_9: 308.76,
          cpu: 154,
          mem: 1877,
          reliability: 100,
        },
        "hive-gateway-router-runtime": {
          version: "v3.1.0 (router-runtime v2.1.0)",
          website: "https://github.com/graphql-hive/gateway",
          rps: 2040.57,
          p95: 240.26,
          p99_9: 337.86,
          cpu: 144,
          mem: 1611,
          reliability: 100,
        },
        cosmo: {
          version: "v0.384.1",
          website: "https://github.com/wundergraph/cosmo",
          rps: 1750.57,
          p95: 274.47,
          p99_9: 373.59,
          cpu: 99,
          mem: 101,
          reliability: 100,
        },
        "apollo-router": {
          version: "v2.19.2",
          website: "https://github.com/apollographql/router",
          rps: 591.84,
          p95: 853.73,
          p99_9: 1270,
          cpu: 250,
          mem: 763,
          reliability: 100,
        },
      }}
    />
  );
}

export function ConstantTestIntro(props: {
  auditScores: Record<GatewayName, string> | null;
}) {
  const { auditScores } = props;

  return (
    <Intro
      auditScores={auditScores}
      description={
        <>
          This benchmark holds traffic steady at{" "}
          <strong>50 virtual users</strong> to measure{" "}
          <strong>baseline efficiency</strong> - not the breaking point.
          <br />
          We track throughput, p95 latency, CPU, memory, and reliability with
          warm caches and no saturation to reveal per-request overhead in
          everyday traffic.
        </>
      }
      loadGeneration={
        <>
          k6 sends traffic of <strong>50 VUs</strong> over{" "}
          <strong>60 seconds</strong> to simulate constant and low load.
        </>
      }
      data={{
        "hive-gateway-router-runtime": {
          version: "v3.1.0 (router-runtime v2.1.0)",
          website: "https://github.com/graphql-hive/gateway",
          rps: 2780.08,
          p95: 40.81,
          p99_9: 74.39,
          cpu: 151,
          mem: 1228,
          reliability: 100,
        },
        "hive-router": {
          version: "v0.3.27",
          website: "https://github.com/graphql-hive/router",
          rps: 2296.07,
          p95: 46,
          p99_9: 74.54,
          cpu: 52,
          mem: 42,
          reliability: 100,
        },
        "hive-gateway": {
          version: "v3.1.0",
          website: "https://github.com/graphql-hive/gateway",
          rps: 1842.29,
          p95: 52.73,
          p99_9: 133.26,
          cpu: 163,
          mem: 1464,
          reliability: 100,
        },
        cosmo: {
          version: "v0.384.1",
          website: "https://github.com/wundergraph/cosmo",
          rps: 1770.33,
          p95: 51.98,
          p99_9: 88.88,
          cpu: 100,
          mem: 81,
          reliability: 100,
        },
        "apollo-router": {
          version: "v2.19.2",
          website: "https://github.com/apollographql/router",
          rps: 469.36,
          p95: 142.15,
          p99_9: 342.66,
          cpu: 191,
          mem: 159,
          reliability: 100,
        },
      }}
    />
  );
}

function Intro(props: {
  auditScores: Record<GatewayName, string> | null;
  loadGeneration: React.ReactNode;
  description: React.ReactNode;
  data: Record<
    GatewayName,
    {
      version: string;
      website: string;
      rps: number;
      p95: number;
      p99_9: number;
      cpu: number;
      mem: number;
      reliability: number;
    }
  >;
}) {
  const rows: Array<{
    name: GatewayName;
    version: string;
    website: string;
    rps: number;
    p95: number;
    p99_9: number;
    cpu: number;
    mem: number;
    reliability: number;
    audit: string;
  }> = [];

  for (const [key, data] of Object.entries(props.data)) {
    const name = key as GatewayName;
    rows.push({
      name,
      version: data.version,
      website: data.website,
      rps: data.rps,
      p95: data.p95,
      p99_9: data.p99_9,
      cpu: data.cpu,
      mem: data.mem,
      reliability: data.reliability,
      audit: props.auditScores?.[name] || "-",
    });
  }

  rows.sort((a, b) => b.rps - a.rps);

  return (
    <Card>
      <CardHeader>
        <CardDescription>{props.description}</CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[150px]">Gateway</TableHead>
              <TableHeaderCell
                className="text-center"
                href="#rps"
                title="Go to RPS measurements"
              >
                RPS
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#latency"
                title="Go to latency measurements"
              >
                p95
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#latency"
                title="Go to latency measurements"
              >
                p99.9
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#cpu"
                title="Go to CPU measurements"
              >
                CPU (max)
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#mem"
                title="Go to Memory measurements"
              >
                MEM (max)
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#mem"
                title="Go to Memory measurements"
              >
                RPS per core
              </TableHeaderCell>
              <TableHeaderCell
                className="text-center"
                href="#reliability"
                title="Go to Reliability measurements"
              >
                Reliability
              </TableHeaderCell>
              <TableHead className="text-right">
                <a
                  href="https://the-guild.dev/graphql/hive/federation-gateway-audit"
                  target="_blank"
                  className="underline underline-offset-2 decoration-gray-500 hover:opacity-75"
                  title="Compatibility with Apollo Federation"
                >
                  Compatibility
                </a>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => {
              return (
                <TableRow key={row.name}>
                  <TableCell className="font-medium">
                    <a
                      href={row.website}
                      target="_blank"
                      className="hover:underline"
                    >
                      <GatewayNameLabel name={row.name} />
                    </a>{" "}
                    <br />
                    <span className="text-muted-foreground text-xs">
                      {row.version}
                    </span>
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.rps} unit="reqs/s" />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.p95} unit="ms" />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.p99_9} unit="ms" />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.cpu} unit="%" />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.mem} unit="MB" />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit
                      value={(row.rps / (row.cpu / 100)).toFixed(2)}
                      unit="reqs/s"
                    />
                  </TableCell>
                  <TableCell className="text-center">
                    <ValueWithUnit value={row.reliability} unit="%" />
                  </TableCell>
                  <TableCell className="text-right">
                    <ValueWithUnit value={row.audit} unit="%" />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
      <CardFooter className="text-sm py-6 block space-y-2 text-muted-foreground">
        <h2 className="text-lg font-semibold text-white">Environment</h2>
        <p>
          Azure's <strong>Standard D4s v4</strong> VM - <strong>4 vCPUs</strong>
          , <strong>16 GiB memory</strong>,{" "}
          <strong>Linux (Ubuntu 24.04)</strong> - ensuring consistency and
          reproducibility of results.
        </p>
        <h3 className="font-semibold mt-4">Phase 1 - Warm‑up</h3>
        <ul className="list-disc list-inside pl-2">
          <li>
            Generate a preliminary load with <strong>k6</strong> for{" "}
            <strong>15 seconds</strong>.
          </li>
          <li>
            Allows the gateway to begin handling GraphQL requests, perform
            initial setup (e.g., <i>cache warming</i>), and stabilize under a
            moderate load.
          </li>
        </ul>
        <h3 className="font-semibold mt-4">Phase 2 - Measurement</h3>
        <ul className="list-disc list-inside pl-2">
          <li>
            <strong>Load generation:</strong> {props.loadGeneration}
          </li>
          <li>
            <strong>Performance monitoring:</strong> a dedicated monitoring
            script samples key performance metrics every{" "}
            <strong>0.2 seconds</strong>.
          </li>
          <li>
            <strong>CPU limiting / isolation:</strong> the gateway is restricted
            to a designated set of CPU cores (<strong>3 cores</strong>),
            effectively isolating its processing. The load generator (
            <strong>k6</strong>) is restricted to <strong>1 CPU core</strong> to
            minimize interference between components.
          </li>
        </ul>
      </CardFooter>
    </Card>
  );
}
