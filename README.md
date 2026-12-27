# GraphQL Federation Gateways Benchmark

> 📊 **Live Results Available Here:**
> 👉 [the-guild.dev/graphql/hive/federation-gateway-performance](http://the-guild.dev/graphql/hive/federation-gateway-performance)

This project contains a suite of tools to benchmark and compare the performance of different GraphQL federation gateways.

## What This Benchmark Measures

This benchmark evaluates GraphQL federation gateways across multiple performance dimensions:

- **Throughput (RPS)**: Requests per second handled by each gateway
- **Latency**: Response times including P95 and P99.9 percentiles
- **Resource Usage**: Maximum CPU and memory consumption during load
- **Reliability**: Success rate under different load conditions
- **Query Planning**: Time spent preparing (parsing, validating, normalizing and query planning) an operation the gateway has never seen before

The benchmark supports three testing modes:
- **Constant Load**: Steady traffic with 50 virtual users to measure baseline efficiency
- **Stress Testing**: Gradually increasing load to find breaking points and maximum capacity
- **Query Planning**: Sequential cold vs. warm requests to measure per-operation planning cost

## Overview

The benchmark process is orchestrated by a `Makefile` and a series of bash scripts that coordinate multiple tools. For each gateway defined in the `gateways/` directory, the process is as follows:

### Tools and Scripts

- **`Makefile`**: Provides convenient commands (`install`, `run-subgraphs`, `test`, `test-all`) that orchestrate the entire benchmarking workflow
- **`test.sh`**: Main test orchestration script that manages gateway lifecycle, CPU pinning, and resource monitoring
- **`k6.js`**: Load testing script that defines the GraphQL queries and load patterns (constant or stress testing modes)
- **`toolkit`**: Rust-based CLI utility that samples resource usage during a run, decides what limited it, and generates reports

### Benchmark Process

1.  **Service Setup**: The `test.sh` script builds and starts the subgraphs, then starts the gateway using `setsid` for process group management and optionally pins each role to specific CPU cores using `taskset`. Both services are stopped when the test ends.
2.  **Warmup Phase**: One brief warmup with constant load to stabilize the gateway. Its numbers are discarded
3.  **Monitoring**: `toolkit monitor` samples the gateway, the subgraphs, k6 and the machine once per second (see [What limited a run](#what-limited-a-run)). It runs on k6's CPUs, so it never uses the gateway's. `machine.json` records the hardware, the kernel, the tool versions and the CPUs each role got
4.  **Load Testing**: The `k6` tool executes the selected test mode while monitoring continues. `constant` and `stress` are measured `BENCH_RUNS` times (see [Repeated runs](#repeated-runs))
5.  **Data Processing**: The `toolkit` utility processes the raw monitoring data (`data.csv`) and k6 results (`k6_summary.json`) of every run into a `stats.json` with key metrics, and picks the median run
6.  **Report Generation**: The `toolkit` provides summary views aggregating results across all tested gateways into comparative tables

## Project Structure

- `gateways/`: Contains subdirectories for each gateway to be benchmarked. Each gateway needs an `install.sh` to set up dependencies and a `run.sh` to start the server.
- `toolkit/`: A Rust crate with a command-line tool to process and summarize benchmark results.
- `subgraphs/`: Contains the Rust source for the GraphQL subgraphs used for testing.
- `k6.js`: The k6 script for load testing.
- `k6-planning.js`: The k6 script for the query planning benchmark.
- `large-graph/`: The generated ~80 subgraph ecommerce supergraph used by `mode=planning-large` (subgraph SDLs, composed supergraph, Cosmo config and queries).
- `scripts/generate-large-graph.ts`: Generates `large-graph/`.
- `test.sh`: Script to run the benchmark for a single gateway.
- `profiles/`: Which CPUs each role gets on a certain machine (see [CPUs per role](#cpus-per-role)).
- `Makefile`: Provides convenience commands to run the benchmarks.
- `TUNING.md`: Which settings a gateway may change from its defaults, and which ones do.

## Prerequisites

- [Rust](https://www.rust-lang.org/tools/install)
- [k6](https://k6.io/docs/getting-started/installation/)
- Node.js (the version in `.node-version`)
- For `hotchocolate`: the [.NET SDK](https://dotnet.microsoft.com/download) 10. Its `install.sh` installs one into `gateways/hotchocolate/.dotnet` if it is missing

`test.sh` starts and stops the subgraphs itself.

## System Requirements

**This benchmark only works on macOS and Linux.** Windows is not supported.

The benchmark uses Unix-specific tools and commands that are not available on Windows, including:
- Process monitoring utilities (`taskset`, `setsid`)
- CPU core detection commands (`nproc`, `sysctl`)
- Shell scripts with Unix-specific functionality

**CPU Pinning Behavior**: If `taskset` and `setsid` are not available on your system, the benchmark will still run but processes will not be pinned to specific CPU cores. In this case, k6 (load generator), subgraphs, and gateway processes will run on all available cores, which may result in less consistent performance measurements due to CPU contention and context switching.

## Usage

1.  **Install Gateway Dependencies**:
    This will run the `install.sh` script for each gateway.
    ```bash
    make install
    ```

2.  **Run Benchmarks**:
    Each test builds and starts the subgraphs before starting the gateway, then stops both when the test ends. You can test a single gateway or all of them. Specify a testing mode: `constant`, `stress`, `planning` or `planning-large`.

    *   **Test a single gateway:**
        ```bash
        make test gateway=<gateway_name> mode=<constant|stress|planning|planning-large>
        ```
        Replace `<gateway_name>` with one of: `apollo-gateway`, `apollo-router`, `apollo-router-v3`, `apollo-router-v3-incremental`, `cosmo`, `hive-gateway`, `hive-gateway-router-runtime`, `hive-router`, or `hotchocolate` (not in `planning-large`).

        Examples:
        ```bash
        make test gateway=apollo-router mode=constant
        make test gateway=hive-router mode=stress
        make test gateway=apollo-router-v3-incremental mode=planning
        ```

    *   **Test all gateways:**
        This will run the test for every gateway in the `gateways` directory and then print a summary table.
        ```bash
        make test-all mode=<constant|stress|planning|planning-large>
        ```

        Examples:
        ```bash
        make test-all mode=constant
        make test-all mode=stress
        make test-all mode=planning
        ```

      Set `MEASURE_SECONDS` and `WARMUP_SECONDS` (both `60` by default) to change how long a run takes, and
      `BENCH_RUNS` to repeat it:
      ```bash
      BENCH_RUNS=5 make test gateway=hive-router mode=constant
      ```

3.  **View Summary Manually**:
    If you have already run the tests and just want to see the summary table again:
    ```bash
    cargo run -p toolkit summary
    cargo run -p toolkit planning-summary   # query planning results
    cargo run -p toolkit planning-summary gateways large   # planning-large results
    ```

    The summary output will look something like this:

    ```
    | Gateway | Version | RPS | Ranked | Limited by | Runs | CV (%) | P99.9 (ms) | P95 (ms) | Count | CPU (max %) | MEM (max MB) | Success Rate (%) |
    | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
    | <gateway> | <version> | 1826.91 | yes | gateway | 5 | 1.2 | 78.56 | 48.34 | 109861 | 100.00 | 53 | 100.00 |
    ```

     ---
    🌐 **Want the full, up-to-date benchmark results (with all gateways compared)?**
    Check them out here: [the-guild.dev/graphql/hive/federation-gateway-performance](http://the-guild.dev/graphql/hive/federation-gateway-performance)

## Testing Modes

- **Constant Mode** (`mode=constant`): Maintains steady traffic with 50 virtual users for 60 seconds to measure baseline performance and efficiency under normal load conditions.

- **Stress Mode** (`mode=stress`): Gradually increases load to find the breaking point of each gateway, helping identify maximum capacity and reliability under pressure.

- **Planning Mode** (`mode=planning`): Measures query planning cost. See [Query Planning Benchmark](#query-planning-benchmark).

- **Planning Large Mode** (`mode=planning-large`): The planning benchmark against a generated ecommerce supergraph with ~80 subgraphs. See [Large supergraph](#large-supergraph).

## CPUs per role

On Linux, k6, the subgraphs and the gateway each run on their own CPUs. By default, `test.sh` reads the machine's topology, gives one physical core to k6, one to the subgraphs, and the rest to the gateway.

To choose the CPUs yourself, add a file to `profiles/` and pass its name:

```bash
BENCH_PROFILE=github-hosted make test gateway=hive-router mode=constant
```

| Setting | Meaning |
| --- | --- |
| `LOAD_CORE_COUNT`, `SUBGRAPHS_CORE_COUNT`, `GATEWAY_CORE_COUNT` | Physical cores for k6, the subgraphs and the gateway. If the machine has fewer, every role gets that many logical CPUs instead |
| `GATEWAY_LOGICAL_CPUS` | Use only this many logical CPUs of the gateway's cores |
| `LOAD_CPUSET`, `SUBGRAPHS_CPUSET`, `GATEWAY_CPUSET` | Exact logical CPUs, such as `4-7,12`. They win over the counts |
| `CPU_LIMIT` | Consider only this many logical CPUs |

All of them also work as environment variables, which win over the profile. In CI, `decide-runner.template.yaml` picks the profile together with the runner, so moving to another machine means a new file in `profiles/` and its name there.

## Repeated runs

One run says little about how much the numbers move by themselves. With `BENCH_RUNS=<n>`, `constant` and `stress` do one warmup and then `n` measured runs against the same gateway process. The default is `1`; CI uses 3 for pull requests and 5 otherwise.

The run with the median RPS is the result. For an even `n` it is the faster of the two middle runs, so every reported number comes from a run that happened. In `gateways/<gateway>/`:

- `runs/<n>/` has the files of every run: `data.csv`, `resources.csv`, `k6_summary.json`, `k6_summary.txt`, `stats.json` and `subgraph_cache.json`.
- The same files next to `runs/` are copies from the median run.
- `runs.json` has the gateway version, the median, best and worst RPS, and the CV: the standard deviation of the RPS across the runs, relative to the median. If two gateways differ by less than their CV, treat them as equal.
- `error_responses.jsonl` has a few of the failed responses per virtual user, if there were any.
- `machine.json` has the CPU model, core count, memory, kernel, tool versions and the CPUs each role was pinned to.

## What limited a run

The RPS of a gateway only says something about the gateway if nothing else was the bottleneck. After every `constant` and `stress` run, the toolkit looks at how busy the CPUs of each role were on average, while k6's virtual users were active, and labels the run:

| Label | When |
| --- | --- |
| `gateway` | The gateway's CPUs were at least 95% busy, and those of the subgraphs and k6 weren't |
| `subgraphs` or `k6` | This role's CPUs (the busier one of the two) were at least 95% busy, or more than 75% while the gateway's were below 95%. The gateway can do at least this RPS, so the CI report shows it as `≥` |
| `unknown` | Nothing was at its limit (for example, a gateway that can't use all of its CPUs), or the roles weren't pinned to separate CPUs |

A result is **ranked** only when the label is `gateway`, the subgraphs and k6 were both at most 75% busy, neither other processes nor the hypervisor took 5% or more of the gateway's CPUs, and no request failed. Everything else is still listed, with the reason.

Pinning needs `taskset`, so runs on macOS are always `unknown`. Use them to check that things work, not to compare gateways.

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

The averages are in `stats.json`, and the CI report draws the most important columns over time. In CI, every gateway can get another machine, so the report also lists the CPU each one ran on. If they differ, part of the difference between two gateways comes from the machine.

### Keeping the subgraphs and k6 out of the way

- **The subgraphs answer repeated requests from memory** in `constant` and `stress`. They return the same bytes for the same request anyway, and executing them takes more than twice the CPU time that a fast gateway needs for a request. They still receive, check (`Authorization`) and answer every request over HTTP. `subgraphs/cache.rs` only reuses a response after two real executions returned the same thing, and keeps executing one in 10,000 requests to compare. `subgraph_cache.json` has the counts, and a run gets a warning if less than 99% was answered from memory. `SUBGRAPH_CACHE=0` turns it off. The planning modes never use it: there, it would make the warm requests faster than the cold ones.
- **k6 checks the status and size of every response**, but reads only some of them: the first of every size per virtual user, everything that failed, and one in 500 of the rest. In practice, a wrong response has another size, so it gets read and counted as failed.
- **No other service runs on the machine.** The monitor uses k6's CPUs, and the charts in the CI report are drawn afterwards, on another machine.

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

Results are written to `gateways/<gateway>/planning_stats.json` and summarized with `cargo run -p toolkit planning-summary`.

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
make test-all mode=planning-large
```

`PLANNING_ITERATIONS` defaults to `200` in this mode, because planning one of these operations takes some gateways hundreds of milliseconds. Results are written to `gateways/<gateway>/planning_large_stats.json`.

To change the schema or the queries, edit the generator and run it again. It composes the supergraph with `@apollo/composition`, builds the Cosmo router config with `wgc`, and validates the queries against the composed schema:

```bash
npm run generate-large-graph
SUBGRAPHS=60 npm run generate-large-graph   # fewer subgraphs (38 to 80)
```

The subgraphs themselves are mocks: the `subgraphs` binary turns every SDL file in `large-graph/subgraphs` into a schema that answers with deterministic fake data (`subgraphs/ecommerce.rs`), served under `http://localhost:4200/ecommerce/<name>`. That is enough here, because the warm and the cold request do identical subgraph work and only their difference is reported.

### Apollo Router v3 incremental planner

`apollo-router-v3` and `apollo-router-v3-incremental` both run Apollo Router's v3 development branch (`dev-v3.x`), built from source at the commit pinned in their `install.sh` (`scripts/install-apollo-router-from-source.sh` needs a Rust toolchain and takes several minutes the first time). The only difference is that `apollo-router-v3-incremental` enables the new incremental (BULB) query planner (`supergraph.query_planning.incremental_planner.enabled: true`, default `beam_width: 16` and `fuel: 5000`). It builds plans field by field with bounded backtracking instead of exhaustively enumerating plan candidates.

The incremental planner targets large supergraphs, where exhaustively enumerating plan candidates gets expensive. The 4-subgraph schema used here is small, so expect the two variants to be close.
