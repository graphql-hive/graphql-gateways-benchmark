import { ExternalLink, Section } from "@/components/common";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  REPOSITORY,
  format,
  formatShort,
  formatDate,
  mainMetric,
  type PastRun,
  type Scenario,
} from "@/lib/results";

const SHOWN_RUNS = 6;

function RunName({ run }: { run: PastRun }) {
  const url =
    run.run_url ?? (run.commit && `${REPOSITORY}/commit/${run.commit}`);
  return url ? (
    <ExternalLink href={url}>{formatDate(run.date)}</ExternalLink>
  ) : (
    formatDate(run.date)
  );
}

/** Only appears once there is a run to compare with. */
export function History({ scenario }: { scenario: Scenario }) {
  if (scenario.history.length < 2) {
    return null;
  }
  const runs = scenario.history.slice(-SHOWN_RUNS).reverse();
  const { name, unit } = mainMetric(scenario);
  const machines = new Set(runs.map((run) => run.machine));

  return (
    <Section
      id="history"
      title="Earlier runs"
      description={
        <>
          {name}{unit === "ms" && " in ms"}, newest first. Results in gray were not ranked.
          {machines.size > 1 &&
            " These runs are from different machines, so compare only the gateways of the same run."}
        </>
      }
    >
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Gateway</TableHead>
            {runs.map((run) => (
              <TableHead key={run.date} className="py-2 text-right">
                <RunName run={run} />
                {machines.size > 1 && (
                  <div className="text-muted-foreground text-xs font-normal">
                    {run.machine}
                  </div>
                )}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody className="tabular-nums">
          {scenario.gateways.map((gateway) => (
            <TableRow key={gateway.id}>
              <TableCell className="max-w-36 font-medium whitespace-normal sm:max-w-none">{gateway.name}</TableCell>
              {runs.map((run) => {
                const result = run.gateways.find((g) => g.id === gateway.id);
                return (
                  <TableCell key={run.date} className="text-right">
                    <div className={result?.ranked ? "" : "text-muted-foreground"}>
                      {(unit === "ms" ? formatShort : format)(result?.value ?? null)}
                    </div>
                    <div className="text-muted-foreground text-xs">
                      {result?.version}
                    </div>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Section>
  );
}
