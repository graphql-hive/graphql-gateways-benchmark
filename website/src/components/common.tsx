import type { ReactNode } from "react";
import { TriangleAlertIcon } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
} from "@/components/ui/card";
import { TableCell } from "@/components/ui/table";
import type { Gateway } from "@/lib/results";

export function Section(props: {
  id: string;
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Card className="w-full gap-0 py-6">
      <CardHeader className="gap-2 pb-6">
        <h2 id={props.id} className="scroll-mt-6 leading-none font-semibold">
          {props.title}
        </h2>
        {props.description && (
          <CardDescription className="max-w-4xl leading-relaxed">
            {props.description}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent>{props.children}</CardContent>
    </Card>
  );
}

export function ExternalLink(props: { href: string; children: ReactNode }) {
  return (
    <a
      href={props.href}
      target="_blank"
      rel="noreferrer"
      className="hover:text-foreground underline underline-offset-4"
    >
      {props.children}
    </a>
  );
}

export function GatewayName(props: { gateway: Gateway }) {
  const { name, repository, version } = props.gateway;
  return (
    <div className="min-w-0">
      <div className="text-foreground font-medium">
        {repository ? (
          <a
            href={repository}
            target="_blank"
            rel="noreferrer"
            className="underline-offset-4 hover:underline"
          >
            {name}
          </a>
        ) : (
          name
        )}
      </div>
      <div className="text-muted-foreground text-xs">{version}</div>
    </div>
  );
}

/** Narrow on phones, so that the numbers next to it are visible. */
export function GatewayCell(props: { gateway: Gateway }) {
  return (
    <TableCell className="max-w-36 text-left whitespace-normal sm:max-w-none sm:whitespace-nowrap">
      <GatewayName gateway={props.gateway} />
    </TableCell>
  );
}

export function Warning(props: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-2 text-left">
      <TriangleAlertIcon
        aria-hidden
        className="text-warning mt-0.5 size-4 shrink-0"
      />
      <div>{props.children}</div>
    </div>
  );
}
