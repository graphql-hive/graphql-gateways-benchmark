import { useEffect, useState } from "react";
import { ArrowUpRightIcon } from "lucide-react";
import { Section } from "@/components/common";
import { History } from "@/components/history";
import { LoadResults } from "@/components/load-results";
import {
  GithubRepoLogo,
  HiveLogoBgParts,
  TheGuildLogo,
} from "@/components/logos";
import { Method, Reproduce } from "@/components/method";
import { PlanningResults } from "@/components/planning-results";
import { Ranking } from "@/components/ranking";
import { AUDIT, describe, isPlanning, scenarios } from "@/lib/results";
import { cn } from "@/lib/utils";

/** The scenario is in the URL, as #/constant. */
function useScenario() {
  // The page is prerendered with the first one (scripts/prerender.mjs).
  const [mode, setMode] = useState<string | undefined>(scenarios[0]?.mode);
  useEffect(() => {
    const onHashChange = () =>
      setMode(window.location.hash.replace("#/", "") || scenarios[0]?.mode);
    onHashChange();
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);
  return scenarios.find((scenario) => scenario.mode === mode) ?? scenarios[0];
}

export default function App() {
  const scenario = useScenario();
  const gateways = new Set(
    scenarios.flatMap((scenario) => scenario.gateways.map((g) => g.id)),
  );

  return (
    <div className="flex flex-1 flex-col">
      <section className="bg-card text-muted-foreground relative">
        <HiveLogoBgParts />
        <div className="container-wrapper">
          <div className="container pt-6 flex justify-between items-center text-white">
            <TheGuildLogo />
            <GithubRepoLogo />
          </div>
        </div>
        <div className="container-wrapper">
          <div className="container text-center flex flex-col gap-2 py-8 md:py-16 lg:py-20 xl:gap-4">
            <h1 className="text-foreground mx-auto leading-tighter max-w-2xl text-4xl font-semibold tracking-tight text-balance lg:leading-[1.1] lg:font-semibold xl:text-5xl xl:tracking-tighter">
              GraphQL Federation Gateways
              <br />
              Performance Benchmarks
            </h1>
            <p className="max-w-3xl mx-auto text-base text-balance sm:text-lg">
              {gateways.size > 0
                ? `${gateways.size} gateways with the same subgraphs, queries and CPUs. `
                : "GraphQL Federation gateways with the same subgraphs, queries and CPUs. "}
              Every number comes from runs that you can repeat with one command.
            </p>
            <div className="flex mx-auto pt-2">
              <a
                href={AUDIT}
                data-slot="button"
                target="_blank"
                aria-label="Open the Apollo Federation compatibility audit"
                className="inline-flex items-center justify-center whitespace-nowrap text-sm font-medium transition-all outline-none bg-primary/75 text-primary-foreground shadow-xs hover:bg-primary/50 h-8 rounded-md gap-1.5 px-3"
              >
                <ArrowUpRightIcon className="size-4" /> View Apollo Federation
                Compatibility Audit
              </a>
            </div>
          </div>
        </div>
      </section>
      <div className="bg-primary/10 h-0.5 w-full" />
      <main className="theme-mono theme-container container-wrapper flex-1 py-12">
        <div className="container space-y-8">
          {scenario ? (
            <>
              <nav
                aria-label="Scenarios"
                className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
              >
                {scenarios.map((choice) => (
                  <a
                    key={choice.mode}
                    href={`#/${choice.mode}`}
                    aria-current={choice === scenario ? "true" : undefined}
                    className={cn(
                      "hover:border-ring border p-4 text-sm",
                      choice === scenario && "border-ring bg-input/20",
                    )}
                  >
                    <div className="pb-1 font-medium">{choice.title}</div>
                    <div className="text-muted-foreground text-xs leading-relaxed">
                      {describe(choice)}
                    </div>
                  </a>
                ))}
              </nav>
              {/* The key resets what was chosen in the charts. */}
              <div key={scenario.mode} className="space-y-8">
                <Ranking scenario={scenario} />
                {isPlanning(scenario) ? (
                  <PlanningResults scenario={scenario} />
                ) : (
                  <LoadResults scenario={scenario} />
                )}
                <History scenario={scenario} />
                <Method scenario={scenario} />
              </div>
            </>
          ) : (
            <Section
              id="ranking"
              title="No published results yet"
              description="They appear here after the next run of the benchmark."
            >
              {null}
            </Section>
          )}
          <Reproduce scenario={scenario} />
        </div>
      </main>
    </div>
  );
}
