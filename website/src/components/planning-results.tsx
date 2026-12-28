import { GatewayCell, Section } from "@/components/common";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  format,
  formatMs,
  formatPercent,
  type PlanningScenario,
} from "@/lib/results";

export function PlanningResults({ scenario }: { scenario: PlanningScenario }) {
  const queries = scenario.gateways[0].queries.map((query) => query.name);

  return queries.map((name, i) => {
    const rows = scenario.gateways
      .flatMap((gateway) => {
        const query = gateway.queries.find((query) => query.name === name);
        return query ? [{ gateway, query }] : [];
      })
      .sort(
        (a, b) =>
          (a.query.overhead.p50 ?? Infinity) -
          (b.query.overhead.p50 ?? Infinity),
      );
    return (
      <Section
        key={name}
        id={`query-${name}`}
        title={`Query: ${name.replaceAll("_", " ")}`}
        description={
          i === 0 &&
          "Overhead is how much longer a request takes when the gateway hasn't seen the query before. Sequential steps are the longest chain of subgraph requests that had to wait for one another."
        }
      >
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Gateway</TableHead>
              <TableHead className="text-right">Overhead p50</TableHead>
              <TableHead className="text-right">p95</TableHead>
              <TableHead className="text-right">p99</TableHead>
              <TableHead className="text-right">New query p50</TableHead>
              <TableHead className="text-right">Repeated query p50</TableHead>
              <TableHead className="text-right">Subgraph requests</TableHead>
              <TableHead className="text-right">Sequential steps</TableHead>
              <TableHead className="text-right">Success, all queries</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="text-right tabular-nums">
            {rows.map(({ gateway, query }) => (
              <TableRow key={gateway.id}>
                <GatewayCell gateway={gateway} />
                {[
                  query.overhead.p50,
                  query.overhead.p95,
                  query.overhead.p99,
                  query.cold.p50,
                  query.warm.p50,
                ].map((ms, i) => (
                  <TableCell key={i}>{formatMs(ms)}</TableCell>
                ))}
                <TableCell>{format(query.plan?.fetches ?? null)}</TableCell>
                <TableCell>{format(query.plan?.depth ?? null)}</TableCell>
                <TableCell>{formatPercent(gateway.success_rate)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Section>
    );
  });
}
