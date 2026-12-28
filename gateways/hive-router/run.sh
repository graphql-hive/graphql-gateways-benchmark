#!/usr/bin/env bash
set -Eeuo pipefail

SUPERGRAPH_PATH="${SUPERGRAPH_PATH:-../../subgraphs/supergraph.graphql}"

# Recent versions log every request at `info` (`router::request`). Other
# gateways run without access logs, so only log errors here. `LOG_LEVEL`
# overrides `log.level` in router.config.yaml; `RUST_LOG` has no effect on it.
exec env -i LOG_LEVEL=error \
    SUPERGRAPH_FILE_PATH="$SUPERGRAPH_PATH" \
    ./hive_router > ./gateway_log.txt 2>&1
