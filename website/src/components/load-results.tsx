import { useEffect, useState } from "react";
import { CheckIcon } from "lucide-react";
import {
  ExternalLink,
  GatewayCell,
  Section,
  Warning,
} from "@/components/common";
import { TimeCharts } from "@/components/time-charts";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AUDIT,
  REPOSITORY,
  format,
  formatMs,
  formatPercent,
  type LoadScenario,
} from "@/lib/results";

/** Passed test cases by gateway name, in percent. Empty if they can't be loaded. */
function useAuditScores(): Record<string, number> {
  const [scores, setScores] = useState<Record<string, number>>({});
  useEffect(() => {
    fetch(`${AUDIT}/data.json`)
      .then((response) => response.json())
      .then(
        (
          audit: Array<{
            name: string;
            cases: { total: number; passed: number };
          }>,
        ) =>
          setScores(
            Object.fromEntries(
              audit.map(({ name, cases }) => [name, cases.passed / cases.total]),
            ),
          ),
      )
      .catch(() => {});
  }, []);
  return scores;
}

export function LoadResults({ scenario }: { scenario: LoadScenario }) {
  const auditScores = useAuditScores();
  const { runs, rate } = scenario.settings;
  const fixedRate = rate !== null;

  return (
    <>
      <Section
        id="numbers"
        title="All numbers"
        description={
          <>
            {runs > 1 &&
              `From the run with the median ${fixedRate ? "p95" : "RPS"}. CV is the standard deviation of the ${fixedRate ? "p95" : "RPS"} across the ${runs} runs, relative to the median. `}
            {fixedRate
              ? "CPU per request is the CPU time that the gateway needed for one request. "
              : "RPS per CPU is the throughput for every logical CPU that the gateway kept busy. "}
            Compatibility is the share of passed tests in the{" "}
            <ExternalLink href={AUDIT}>federation audit</ExternalLink>.
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Gateway</TableHead>
              <TableHead className="text-right">RPS</TableHead>
              <TableHead className="text-right">
                {fixedRate ? "CPU per request" : "RPS per CPU"}
              </TableHead>
              <TableHead className="text-right">p50</TableHead>
              <TableHead className="text-right">p95</TableHead>
              <TableHead className="text-right">p99</TableHead>
              {runs > 1 && <TableHead className="text-right">CV</TableHead>}
              <TableHead className="text-right">Memory, max</TableHead>
              <TableHead className="text-right">Success</TableHead>
              <TableHead className="text-right">Compatibility</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="text-right tabular-nums">
            {scenario.gateways.map((gateway) => (
              <TableRow key={gateway.id}>
                <GatewayCell gateway={gateway} />
                <TableCell>{format(gateway.rps)}</TableCell>
                <TableCell>
                  {fixedRate
                    ? formatMs(gateway.cpu_ms_per_request)
                    : format(gateway.rps_per_cpu)}
                </TableCell>
                <TableCell>{formatMs(gateway.p50)}</TableCell>
                <TableCell>{formatMs(gateway.p95)}</TableCell>
                <TableCell>{formatMs(gateway.p99)}</TableCell>
                {runs > 1 && (
                  <TableCell>
                    {gateway.cv_pct === null
                      ? "–"
                      : `${format(gateway.cv_pct, 1)}%`}
                  </TableCell>
                )}
                <TableCell>{format(gateway.memory_mb)} MB</TableCell>
                <TableCell>{formatPercent(gateway.success_rate)}</TableCell>
                <TableCell>
                  {gateway.name in auditScores
                    ? formatPercent(auditScores[gateway.name])
                    : "–"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <Section
        id="limits"
        title="What limited each gateway"
        description={
          <>
            {fixedRate
              ? "A result is only ranked if the gateway answered every request, the CPUs of the subgraphs and of k6 had room left, and nothing else used the gateway's CPUs."
              : "A result is only ranked if the gateway was the limit: its CPUs were busy, those of the subgraphs and of k6 had room left, nothing else used the gateway's CPUs, and no request failed."}{" "}
            <ExternalLink href={`${REPOSITORY}#what-limited-a-run`}>
              The exact rules
            </ExternalLink>
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Gateway</TableHead>
              <TableHead className="text-right">Gateway CPUs</TableHead>
              <TableHead className="text-right">Subgraphs CPUs</TableHead>
              <TableHead className="text-right">k6 CPUs</TableHead>
              <TableHead>Limited by</TableHead>
              <TableHead>Ranked</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {scenario.gateways.map((gateway) => (
              <TableRow key={gateway.id}>
                <GatewayCell gateway={gateway} />
                {[
                  gateway.gateway_busy,
                  gateway.subgraphs_busy,
                  gateway.k6_busy,
                ].map((busy, i) => (
                  <TableCell key={i} className="text-right tabular-nums">
                    {busy === null ? "–" : `${format(busy)}% busy`}
                  </TableCell>
                ))}
                <TableCell>
                  {gateway.limited_by === "rate"
                    ? "the fixed rate"
                    : gateway.limited_by}
                </TableCell>
                <TableCell className="min-w-64 space-y-1 whitespace-normal">
                  {gateway.ranked ? (
                    <div className="flex items-start gap-2">
                      <CheckIcon
                        aria-hidden
                        className="text-good mt-0.5 size-4 shrink-0"
                      />
                      yes
                    </div>
                  ) : (
                    <Warning>no: {gateway.reason}</Warning>
                  )}
                  {gateway.warnings.map((warning) => (
                    <Warning key={warning}>{warning}</Warning>
                  ))}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>

      <TimeCharts scenario={scenario} />
    </>
  );
}
