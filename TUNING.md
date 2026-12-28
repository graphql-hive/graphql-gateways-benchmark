# Tuning policy

What a gateway in this benchmark may change from its defaults. If a setting is not in the table below, the gateway runs with its default.

## Rules

1. **Public and documented.** Only released options that a user can find in the gateway's documentation or changelog. No private flags, no patched binaries.
2. **Safe for real traffic.** The setting must not change the response or skip authorization. It must be something you would turn on in production, not something that only suits the benchmark query.
3. **No sharing between requests.** Every request carries its own `Authorization` header, and every gateway forwards it. Two requests must never be answered from one execution or one subgraph call. The subgraphs reject calls without the header.
4. **Logs, traces and metrics are off**, or at the lowest level the gateway allows, for every gateway.
5. **Same resources.** `test.sh` decides CPU cores and memory. A gateway config must not work around it, and the number of workers follows the cores it gets (`FORK`).
6. **Listed here.** A pull request that changes a gateway's config updates the table and links the option's documentation.

Anyone can propose a setting for any gateway, vendors included. The same rules apply to all of them, Hive included.

## Current settings

| Gateway | Setting | Why |
| --- | --- | --- |
| All | Forward `Authorization` to subgraphs | Rule 3 |
| `apollo-gateway` | `NODE_ENV=production` | Production mode |
| `apollo-router`, `apollo-router-v3`, `apollo-router-v3-incremental` | `traffic_shaping.all.deduplicate_query: true` | Off by default. It matches on headers too, so it can't merge calls of different requests (rule 3) |
| | `APOLLO_TELEMETRY_DISABLED=true` | Rule 4 |
| `apollo-router-v3-incremental` | `supergraph.query_planning.incremental_planner.enabled: true` | The variant exists to measure this planner |
| `cosmo` | Access logs, tracing and metrics off, `LOG_LEVEL=fatal` | Rule 4 |
| `hive-gateway`, `hive-gateway-router-runtime` | `NODE_ENV=production`, `LOG_LEVEL=warn` | Production mode, rule 4 |
| | `inboundInflightRequestDeduplication: true` | Off by default. Its key includes all headers, so it can't merge different requests (rule 3) |
| `hive-gateway-router-runtime` | `entityReuse: true` | Off by default. Within one request, copies entity fields that an earlier fetch already returned instead of asking a subgraph again |
| `hive-router` | `log.level: error` | Rule 4 |
| | `traffic_shaping.entity_reuse: true` | Off by default. Same as `entityReuse` above |
| | `traffic_shaping.http_client_mode: per_worker` | Default is `shared`. One subgraph HTTP client per worker thread |
| `hotchocolate` | `ASPNETCORE_ENVIRONMENT=Production`, log level `Warning` | Production mode, rule 4 |
| | `ModifyCostOptions(options => options.SkipAnalyzer = true)` | Cost limits are on by default and reject the benchmark query (`HC0047`). No other gateway here enforces cost limits |
| | [`UnsafePreferInlineScheduling = true`](https://learn.microsoft.com/en-us/dotnet/api/microsoft.aspnetcore.server.kestrel.transport.sockets.sockettransportoptions.unsafepreferinlinescheduling), [`DOTNET_SYSTEM_NET_SOCKETS_INLINE_COMPLETIONS=1` and `DOTNET_SYSTEM_NET_SOCKETS_THREAD_COUNT`](https://learn.microsoft.com/en-us/dotnet/core/runtime-config/networking) = 2 per CPU | Off by default. Handles a request on the thread that read it from the socket, without the thread pool. [Since 16.8](https://github.com/ChilliCream/graphql-platform/pull/10890), Fusion does that too, but only with at least two socket threads per CPU. "Unsafe" because slow code would block other requests |
| | [`RemoveAllLoggers()`](https://learn.microsoft.com/en-us/dotnet/api/microsoft.extensions.dependencyinjection.httpclientbuilderextensions) on the subgraph client | Rule 4. The log level doesn't switch these off completely |
| | [`MaxConnectionsPerServer = 256`](https://learn.microsoft.com/en-us/dotnet/api/system.net.http.socketshttphandler.maxconnectionsperserver), [`PooledConnectionIdleTimeout`](https://learn.microsoft.com/en-us/dotnet/api/system.net.http.socketshttphandler.pooledconnectionidletimeout) of 100 seconds, [`SetHandlerLifetime(Timeout.InfiniteTimeSpan)`](https://learn.microsoft.com/en-us/dotnet/api/microsoft.extensions.dependencyinjection.httpclientbuilderextensions.sethandlerlifetime) on the subgraph client | By default: unlimited, 1 minute, and new connections every 2 minutes. These are the values of the [vendor's own benchmark](https://github.com/ChilliCream/graphql-federation-benchmarks). All subgraphs here count as one server |
| | `MapGraphQLHttp()` instead of `MapGraphQL()` | What the [Fusion docs](https://github.com/ChilliCream/graphql-platform/blob/16.8.3/website/content/docs/fusion/performance-tuning.md) use. Only the GraphQL endpoint, without WebSockets, schema download and web UI |

`entity_reuse` lowers the number of subgraph calls per request, so it also lowers the load on the subgraphs. Keep that in mind when comparing gateways that have it with gateways that don't.

## Versions

- Gateways run a stable release, pinned in `install.sh` or `package.json`.
- `apollo-router-v3` and `apollo-router-v3-incremental` are an exception: they are built from a commit of Apollo's development branch, `dev-v3.x`, and are shown as such (`dev-v3.x@<commit>`). They are not a released product, so don't use them to rank Apollo Router.
- Every `install.sh` writes the version to `version.txt`, and the reports show it.
