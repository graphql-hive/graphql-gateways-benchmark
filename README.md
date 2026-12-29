# GraphQL Federation Gateways Benchmark

> 📊 **Live Results Available Here:**
> 👉 [the-guild.dev/graphql/hive/federation-gateway-performance](http://the-guild.dev/graphql/hive/federation-gateway-performance)

This project benchmarks GraphQL federation gateways, all with the same subgraphs, query and CPUs.

## Quick start

```bash
make doctor                       # can this machine run it, and will the results mean something?
make bench gateway=hive-router    # every scenario, about 30 minutes
```

`make bench` installs the gateway if needed, runs it the way the published results are made, and prints the results. Without `gateway` it runs all of them, which takes 4 to 6 hours. Options:

| Option | Meaning |
| --- | --- |
| `gateway="hive-router cosmo"` | One or more of `apollo-gateway`, `apollo-router`, `apollo-router-v3`, `apollo-router-v3-incremental`, `cosmo`, `hive-gateway`, `hive-gateway-router-runtime`, `hive-router`, `hotchocolate` |
| `mode="constant rate"` | Only these [scenarios](#scenarios). `planning` and `planning-large` only run when you ask for them |
| `quick=1` | A few seconds per scenario, to check that everything works. The numbers mean nothing, and go to `results-quick/` |

## Scenarios

| `mode` | What k6 does | What it shows |
| --- | --- | --- |
| `constant` | 50 users, each sends its next request once it got an answer | Maximum throughput |
| `rate` | 50 requests per second, the same for every gateway | Latency and CPU time per request, without a queue. Sorted by p95 |
| `delay` | Like `constant` with 100 users, and every subgraph request takes 4 ms longer | Throughput with subgraphs that are not instant |
| `stress` | From 0 to 500 users and back to 50 | How latency and memory grow when there is too much traffic |
| `planning`, `planning-large` | One user, new and repeated operations | [Cost of planning a query](#query-planning-benchmark) |

The rate has to be one that every gateway can keep up with, so it is `BENCH_RATE` in the [profile](#cpus-per-role) of the machine.

## How a test works

`bench.sh` runs `test.sh` once per scenario and gateway, one after the other. `test.sh`:

1.  Starts the subgraphs and the gateway, each on its own CPUs, and waits until the gateway answers a query.
2.  Warms the gateway up for 60 seconds. These numbers are discarded.
3.  Runs k6 for 60 seconds, five times, and lets the CPU [cool down](#cooldown-and-cpu-boost) before each. `toolkit monitor` samples the gateway, the subgraphs, k6 and the machine once per second (see [What limited a run](#what-limited-a-run)). It runs on k6's CPUs, so it never uses the gateway's.
4.  Turns every run into a `stats.json` and picks the median run (see [Repeated runs](#repeated-runs)).

## Project Structure

- `gateways/`: Contains subdirectories for each gateway to be benchmarked. Each gateway needs an `install.sh` to set up dependencies, a `run.sh` to start the server, and a `gateway.json` with its name and repository for the [website](#website). The name has to be the one in the [federation audit](https://the-guild.dev/graphql/hive/federation-gateway-audit).
- `toolkit/`: A Rust crate with a command-line tool to process and summarize benchmark results.
- `subgraphs/`: Contains the Rust source for the GraphQL subgraphs used for testing, and `supergraph.graphql`, their composed schema.
- `k6.js`: The k6 script for load testing. `k6-response.js` has the response it expects.
- `k6-planning.js`: The k6 script for the query planning benchmark.
- `large-graph/`: The generated ~80 subgraph ecommerce supergraph used by `mode=planning-large` (subgraph SDLs, composed supergraph, Cosmo config and queries).
- `scripts/generate-large-graph.ts`: Generates `large-graph/`.
- `test.sh`: Runs one scenario for one gateway.
- `profiles/`: Which CPUs each role gets on a certain machine (see [CPUs per role](#cpus-per-role)).
- `bench.sh`: Runs several scenarios and gateways, and prints the results. `make bench` calls it.
- `scripts/report.sh`: Turns results into the reports that CI shows.
- `website/`: The [website](#website).
- `scripts/cooldown.sh`: Lets the CPU [cool down](#cooldown-and-cpu-boost) before a run.
- `scripts/doctor.sh`: Checks the machine. `make doctor` calls it.
- `results/`: The results, in `<mode>/<gateway>/`. Not in git.
- `.k6-version`: The k6 version of the published results.
- `TUNING.md`: Which settings a gateway may change from its defaults, and which ones do.

## Prerequisites

- [Rust](https://www.rust-lang.org/tools/install)
- [k6](https://k6.io/docs/getting-started/installation/), in the version in `.k6-version`
- Node.js (the version in `.node-version`)
- For `hotchocolate`: the [.NET SDK](https://dotnet.microsoft.com/download) 11. Its `install.sh` installs one into `gateways/hotchocolate/.dotnet` if it is missing

`make doctor` checks these, and tells you how to fix what is missing.

**Use Linux to compare gateways.** On macOS everything works, but macOS can't give each role its own CPUs, so all results are marked "not comparable". Windows is not supported.

## Running a part of it

```bash
make install gateway=hive-router                 # install or update one gateway; without it, all
make test gateway=hive-router mode=stress        # one scenario, one gateway, one run
BENCH_RUNS=5 make test gateway=hive-router mode=stress
cargo run -p toolkit summary                     # print everything in results/
cargo run -p toolkit summary results rate        # only some scenarios
```

`make test` measures once unless you set `BENCH_RUNS`. The comment at the top of `test.sh` lists all settings, such as `WARMUP_SECONDS` and `MEASURE_SECONDS`.

## CPUs per role

On Linux, k6, the subgraphs and the gateway each run on their own CPUs. By default, `test.sh` reads the machine's topology, gives one physical core to k6, one to the subgraphs, and the rest to the gateway.

To choose the CPUs yourself, add a file to `profiles/` and pass its name:

```bash
BENCH_PROFILE=github-hosted make bench gateway=hive-router
```

| Setting | Meaning |
| --- | --- |
| `LOAD_CORE_COUNT`, `SUBGRAPHS_CORE_COUNT`, `GATEWAY_CORE_COUNT` | Physical cores for k6, the subgraphs and the gateway. If the machine has fewer, every role gets that many logical CPUs instead |
| `GATEWAY_LOGICAL_CPUS` | Use only this many logical CPUs of the gateway's cores |
| `LOAD_CPUSET`, `SUBGRAPHS_CPUSET`, `GATEWAY_CPUSET` | Exact logical CPUs, such as `4-7,12`. They win over the counts |
| `CPU_LIMIT` | Consider only this many logical CPUs |
| `COOLDOWN_CELSIUS` | Temperature that the CPU should have before a run (default: `50`). See [Cooldown and CPU boost](#cooldown-and-cpu-boost) |
| `BENCH_RATE` | Requests per second in `mode=rate`. Every gateway has to be able to answer this many (default: `50`) |

All of them also work as environment variables, which win over the profile. `make doctor` prints which CPUs each role gets. The published results use `ryzen-9950x`, where every gateway gets two physical cores, and pull requests use `github-hosted`, where it gets one CPU. Moving to another machine means a new file in `profiles/`, and a new `runner` and `profile` in `federation-v1.workflow.yaml`.

## Cooldown and CPU boost

A hot CPU is slower than a cool one, so a run could look worse only because of the run before it. That is why `make bench` waits before every measured run until the CPU is at `COOLDOWN_CELSIUS` (50 °C), but at most `COOLDOWN_SECONDS` (30). `make test` doesn't wait unless you set `COOLDOWN_SECONDS`. Virtual machines and macOS don't show the temperature, so nothing waits there, which includes pull requests.

With **CPU boost** (Intel calls it Turbo Boost), a CPU runs above its base clock for as long as it is cool enough and few cores are busy. Then the numbers also depend on the room and on the other cores. `make doctor` warns when it is on and prints the command to turn it off, and the reports and the website mention it. The benchmark never changes such settings by itself.

## Pull requests

Every pull request gets a sanity check: all gateways in all scenarios, for a few seconds each, on GitHub's own runners. It is the same as `make bench quick=1` with the planning scenarios. A test fails if a gateway doesn't start, or if one of its responses is wrong. In `planning-large`, which some gateways can't answer completely, it only fails if all are wrong. One comment shows which tests passed, and another one links a preview of the website.

The numbers of such a run mean nothing. To see what a change does to the performance, run the [`federation-v1` workflow](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/federation-v1.workflow.yaml) on the branch. Set `runner` to `ubuntu-22.04`, and `gateways` to the ones that matter: each takes about 30 minutes, plus query planning.

## Repeated runs

One run says little about how much the numbers move by themselves. With `BENCH_RUNS=<n>`, `test.sh` does one warmup and then `n` measured runs against the same gateway process. The default is `1` for `make test` and `5` for `make bench`.

The run with the median RPS is the result, or the one with the median p95 in `rate`, where the RPS is always the same. For an even `n` it is the upper one of the two middle runs, so every reported number comes from a run that happened. In `results/<mode>/<gateway>/`:

- `runs/<n>/` has the files of every run: `data.csv`, `resources.csv`, `k6_summary.json`, `k6_summary.txt`, `stats.json` and `subgraph_cache.json`.
- The same files next to `runs/` are copies from the median run.
- `runs.json` has the gateway version, the median, best and worst RPS, and the CV: the standard deviation across the runs, relative to the median. If two gateways differ by less than their CV, treat them as equal.
- `data.csv` has the users, requests, average latency, CPU and memory of every second.
- `error_responses.jsonl` has a few of the failed responses, if there were any.
- `machine.json` has the CPU model, core count, memory, kernel, tool versions and the CPUs each role was pinned to.
- `gateway_log.txt` is what the gateway printed.

A new test replaces the folder of its scenario and gateway.

## Website

To see your own results on the website:

```bash
npm install
make website
```

Every number, version and hardware detail comes from `website/results.json`, which this writes from `results/`. All gateways of a scenario must have run on the same machine, with the same commit and settings; otherwise it stops and says which one differs.

No results are in git. The [published results](https://federation-gateway-benchmark.pages.dev/results.json) and their history are a file of the website, and every new run is added to it. [How to publish new results](HOW-TO-UPDATE-RESULTS.md)

## What limited a run

The RPS of a gateway only says something about the gateway if nothing else was the bottleneck. After every run, the toolkit looks at how busy the CPUs of each role were on average, while k6's virtual users were active, and labels the run:

| Label | When |
| --- | --- |
| `gateway` | The gateway's CPUs were at least 95% busy, and those of the subgraphs and k6 weren't |
| `subgraphs` or `k6` | This role's CPUs (the busier one of the two) were at least 95% busy, or more than 75% while the gateway's were below 95%. The gateway can do at least this RPS, so the CI report shows it as `≥` |
| `rate` | Only in `mode=rate`: the gateway answered everything that k6 sent. It isn't at its limit there, on purpose |
| `unknown` | Nothing was at its limit (for example, a gateway that can't use all of its CPUs), or the roles weren't pinned to separate CPUs |

A result is **ranked** only when the label is `gateway` or `rate`, the subgraphs and k6 were both at most 75% busy, neither other processes nor the hypervisor took 5% or more of the gateway's CPUs, no request failed, and the run took at least 30 seconds. Everything else is still listed, with the reason.

**Users who never got an answer** are a warning. When a gateway gets much more traffic than it can handle, some users of `stress` wait for the whole run. k6 doesn't count a request that never finished, so neither the latency nor the number of failed requests would show it.

Pinning needs `taskset`, so runs on macOS are always `unknown` and "not comparable". Use them to check that things work, not to compare gateways.

`resources.csv` has one row per second. For each of `Gateway`, `Subgraphs` and `K6`:

| Column | Meaning |
| --- | --- |
| `CPU`, `RSS_KB` | CPU time (100 is one logical CPU) and memory of the role's processes |
| `Busy` | How busy the role's CPUs were, 0 to 100. Unlike `CPU`, it includes network interrupts and everything else on those CPUs |
| `Other` | The part of it used by processes outside the role |
| `Steal` | The part of it that the hypervisor gave to another virtual machine |
| `Waiting` | Threads that were ready to run but had no CPU |
| `Voluntary_Switches_s`, `Involuntary_Switches_s` | Context switches per second |

And for the whole machine: `Pressure` (share of the time in which any thread waited for a CPU), `Throttled` (share of the time in which a cgroup CPU quota stopped us), `Loopback_MB_s`, `New_Connections_s`, `Open_Connections`, `Retransmits`, `Listen_Drops` and `Mem_Available_MB`. macOS only has `CPU` and `RSS_KB`.

The averages are in `stats.json`, and the CI report draws the most important columns over time. The report also lists the CPU each gateway ran on. The published results come from one machine.

### Keeping the subgraphs and k6 out of the way

- **The subgraphs answer repeated requests from memory** in the load tests. In `delay`, they wait 4 ms first. They return the same bytes for the same request anyway, and executing them takes more than twice the CPU time that a fast gateway needs for a request. They still receive, check (`Authorization`) and answer every request over HTTP. `subgraphs/cache.rs` only reuses a response after two real executions returned the same thing, and keeps executing one in 10,000 requests to compare. `subgraph_cache.json` has the counts, and a run gets a warning if less than 99% was answered from memory. `SUBGRAPH_CACHE=0` turns it off. The planning modes never use it: there, it would make the warm requests faster than the cold ones.
- **k6 checks the status and size of every response**, but reads only some of them: the first of every size per virtual user, everything that failed, and one in 500 of the rest. In practice, a wrong response has another size, so it gets read and counted as failed.
- **No other service runs on the machine.** The monitor uses k6's CPUs, and CI writes the reports afterwards, on another machine.

## Query Planning Benchmark

Gateways cache the result of parsing, validating and planning an operation, so the throughput benchmarks above (which send the same query over and over) almost never plan anything. The planning benchmark (`k6-planning.js`) measures what the first request for a new operation costs.

A single VU runs a fixed number of iterations (`PLANNING_ITERATIONS`, default `1000`, after `PLANNING_WARMUP_ITERATIONS`, default `50`). In each iteration, for each query tier, it sends:

- **warm**: the exact same document every time, served from the gateway's caches.
- **cold**: the same document with a unique operation name and unique aliases. Aliases shape the response, so they can't be normalized away, and every gateway's plan cache misses.

Both requests do identical subgraph work, so the paired difference `cold - warm` (**planning overhead**) is the time the gateway spent preparing a new operation: parsing, validation, normalization and query planning. This works the same way for every gateway, but it isn't pure planner time. For example, Apollo Router's own `apollo.router.query_planning.plan.duration` metric accounts for roughly half of its overhead on these queries. Iterations alternate which request goes first so neither one consistently benefits from running second.

Query tiers:

| Tier | Description |
| --- | --- |
| `simple` | A single root field resolved by one subgraph |
| `federated` | The query used by the throughput benchmarks: 4 subgraphs, `@requires`, `@provides`, nested entity fetches |
| `complex` | 6 root fields with overlapping selections and deep chains of entity jumps across all subgraphs |

Results are written to `results/planning/<gateway>/planning_stats.json` and summarized with `cargo run -p toolkit summary`.

### Plan quality

A planner that answers quickly can still hand back a worse plan, so the benchmark also reports what each gateway's plan costs to execute. Before measuring, the k6 script asks the subgraph server to record every request it receives while each query runs once (`POST /_trace/start` and `POST /_trace/stop`), and reports per query:

- **Sequential steps**: the longest chain of subgraph fetches that each had to wait for the previous one. This is how many subgraph round trips a client waits for, so it sets the latency of the query when subgraphs aren't instant.
- **Subgraph fetches**: how many requests the gateway sent in total.
- **Subgraphs**: how many distinct subgraphs those requests went to.

The plan is observed from the subgraphs rather than read from each gateway's own plan output, so the numbers mean the same thing for every gateway. Two things to keep in mind when reading them:

- Steps are inferred from timing. Every traced request is delayed by `PLAN_TRACE_DELAY_MS` (default `50`), a fetch counts as waiting on another one only if it arrived after that one's response was sent, and the shallowest of `PLAN_TRACE_RUNS` (default `3`) executions is reported.
- Fetch counts depend on the mock data as well as the plan, because gateways skip entity fetches for types that aren't in the response. In the large supergraph, the mock subgraphs return one item of every possible type for a list of an interface or union, so every type a query selects shows up in the response. Other lists return two items.

### Large supergraph

The 4 subgraph schema above is too small to make a query planner work hard. `mode=planning-large` runs the same benchmark against a generated ecommerce supergraph with 80 subgraphs (`large-graph/`), modelled on a store whose graph grew one team at a time:

- **Wide entities**: `Product`, `Variant`, `Customer`, `Order` and `Cart` each get a couple of fields from dozens of subgraphs (`Product` has fields from 29 of them), so a single page fans out across most of the graph.
- **Interfaces and unions**: `Product` (6 implementations), `Promotion` (5) and `PaymentMethod` (5) are interfaces whose implementations are entities extended across subgraphs, next to the `SearchResult` (10 members) and `ContentBlock` (6 members) unions. Planners have to expand every selection per concrete type.
- **`@requires` chains**: computed fields that depend on fields computed by other subgraphs, several hops deep. For example `Cart.pointsToEarn` requires `grandTotalCents` (checkout), which requires `taxTotalCents` (tax), which requires `shippingTotalCents` (shipping-rates), which requires `discountTotalCents` (discounts), which requires `subtotalCents` (cart-totals).
- `@provides` and a second `@key` (`Variant.sku`, the only key the inventory subgraph knows).

Query tiers:

| Tier | Description |
| --- | --- |
| `product_page` | Product detail page: every field of the `Product` interface across all of its implementations, plus variants, reviews, promotions and recommendations |
| `search` | Search results page: the `SearchResult` union, the `ContentBlock` union of the landing page and product listings nested under them |
| `checkout` | Checkout page: cart and line item totals computed through `@requires` chains 5 subgraphs deep, with products, promotions and payment methods around them |
| `order_history` | Account page: customer, orders, line items, shipments and payment methods, with ranked products (the product `@requires` chain) 4 entity hops deep |

Everything in `large-graph/` is generated by `scripts/generate-large-graph.ts` and committed, so running the benchmark needs no extra steps:

```bash
make test gateway=hive-router mode=planning-large
make bench mode=planning-large
```

`PLANNING_ITERATIONS` defaults to `200` in this mode, because planning one of these operations takes some gateways hundreds of milliseconds. Results are written to `results/planning-large/<gateway>/planning_large_stats.json`.

To change the schema or the queries, edit the generator and run it again. It composes the supergraph with `@apollo/composition`, builds the Cosmo router config with `wgc`, and validates the queries against the composed schema:

```bash
npm run generate-large-graph
SUBGRAPHS=60 npm run generate-large-graph   # fewer subgraphs (38 to 80)
```

The subgraphs themselves are mocks: the `subgraphs` binary turns every SDL file in `large-graph/subgraphs` into a schema that answers with deterministic fake data (`subgraphs/ecommerce.rs`), served under `http://localhost:4200/ecommerce/<name>`. That is enough here, because the warm and the cold request do identical subgraph work and only their difference is reported.

### Apollo Router v3 incremental planner

`apollo-router-v3` and `apollo-router-v3-incremental` both run Apollo Router's v3 development branch (`dev-v3.x`), built from source at the commit pinned in `gateways/apollo-router-v3/install.sh` (`scripts/install-apollo-router-from-source.sh` needs a Rust toolchain and takes several minutes the first time). The only difference is that `apollo-router-v3-incremental` enables the new incremental (BULB) query planner (`supergraph.query_planning.incremental_planner.enabled: true`, default `beam_width: 16` and `fuel: 5000`). It builds plans field by field with bounded backtracking instead of exhaustively enumerating plan candidates.

The incremental planner targets large supergraphs, where exhaustively enumerating plan candidates gets expensive. The 4-subgraph schema used here is small, so expect the two variants to be close.
