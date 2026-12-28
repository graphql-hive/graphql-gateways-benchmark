#!/usr/bin/env bash
set -Eeuo pipefail

# Writes a <mode>_result.md for every scenario in a results directory, and updates
# these scenarios in website/results.json.
# Usage: ./scripts/report.sh [results-dir]

cd "$(dirname "${BASH_SOURCE[0]}")/.."
RESULTS="${1:-results}"

for mode in constant rate delay stress; do
  if [[ -d "$RESULTS/$mode" ]]; then
    npm run --silent generate-report "$RESULTS/$mode"
  fi
done

planning_report() {
  echo "Each query is sent twice per iteration by a single VU: once with a document the gateway has already cached (warm) and once with a never-seen-before document (unique operation name and aliases, cold)."
  echo "**Planning overhead** is the paired \`cold - warm\` latency: the time spent parsing, validating, normalizing and query planning a new operation."
  echo
  echo "**Plan quality** is what the subgraphs saw while the query ran once: the subgraph fetches the gateway sent, and the longest chain of fetches that had to wait for one another (sequential steps)."
  echo
  ./target/release/toolkit planning-summary "$RESULTS/$1" "$2"
}

if [[ -d "$RESULTS/planning" ]]; then
  {
    echo "## Query planning"
    echo
    planning_report planning default
  } > planning_result.md
fi
if [[ -d "$RESULTS/planning-large" ]]; then
  {
    echo "## Query planning (large supergraph)"
    echo
    echo "The planning benchmark against a generated ecommerce supergraph with ~80 subgraphs: wide entities, interfaces and unions spread across subgraphs and \`@requires\` chains several subgraphs deep."
    echo
    planning_report planning-large large
  } > planning-large_result.md
fi

./target/release/toolkit website "$RESULTS" website/results.json
