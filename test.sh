#!/usr/bin/env bash
set -Eeuo pipefail

# Runs one scenario against one gateway. bench.sh runs several.
#
# Usage: ./test.sh <gateway_name> <mode>
#   constant         50 users, each sends its next request once it got an answer
#   rate             a fixed number of requests per second, the same for every gateway
#   delay            like constant with 100 users, and every subgraph takes 4 ms longer
#   stress           from 0 to 500 users and back to 50
#   planning, planning-large   see k6-planning.js
# Optional env:
#   BENCH_PROFILE=<name>        # read CPU settings and BENCH_RATE from profiles/<name>.env;
#                               # settings that are also in the environment win
#   LOAD_CPUSET, SUBGRAPHS_CPUSET, GATEWAY_CPUSET, CPU_LIMIT, LOAD_CORE_COUNT,
#   SUBGRAPHS_CORE_COUNT, GATEWAY_CORE_COUNT, GATEWAY_LOGICAL_CPUS
#                               # CPUs per role, see README.md
#   WARMUP_SECONDS=60           # one warmup before the measured runs, discarded
#   MEASURE_SECONDS=60          # duration of each measured run
#   BENCH_RUNS=1                # measured runs; the median is reported
#   COOLDOWN_SECONDS=0          # wait at most this long for the CPU to cool down
#   COOLDOWN_CELSIUS=50         # to this temperature before every measured run
#   BENCH_VUS=50                # virtual users; the default depends on the mode
#   BENCH_RATE=50               # rate: requests per second
#   SUBGRAPH_DELAY_MS=4         # delay: how much longer the subgraphs take
#   PLANNING_ITERATIONS=1000    # planning modes: measured iterations per query tier
#                               # (default: 1000, or 200 for planning-large)
#   SUBGRAPH_CACHE=0            # execute every subgraph request instead of
#                               # answering repeated ones from memory
#   FORK=2                      # workers of the Node gateways; the default is one
#                               # per logical CPU of the gateway
#   RESULTS_DIR=/some/results   # absolute path, instead of results/
#   SKIP_BUILD=1                # use prebuilt target/release/{subgraphs,toolkit}
#
# Output, in results/<mode>/<gateway_name>/ (replaced by every test):
#   runs/<n>/   data.csv, resources.csv, k6_summary.*, stats.json,
#               subgraph_cache.json and, if requests failed,
#               error_responses.jsonl, for every run
#   the same files, copied from the median run
#   runs.json   gateway version, median, best and worst RPS, and CV across the runs
#   machine.json  CPU, kernel, tool versions and the CPUs each role was pinned to
#   gateway_log.txt, version.txt
# The planning modes have no runs/ and write planning_stats.json instead.

command -v realpath >/dev/null || { echo "realpath required"; exit 1; }
SCRIPT_DIR="$(dirname "$(realpath "$0")")"

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <gateway_name> <constant|rate|delay|stress|planning|planning-large>"
  exit 1
fi

GATEWAY_NAME="$1"
MODE="$2"
GATEWAY_DIR="$SCRIPT_DIR/gateways/$GATEWAY_NAME"
RESULT_DIR="${RESULTS_DIR:-$SCRIPT_DIR/results}/$MODE/$GATEWAY_NAME"
case "$MODE" in
  constant | rate | delay | stress | planning | planning-large) ;;
  *) echo "Error: unknown mode '$MODE'. Modes: constant, rate, delay, stress, planning, planning-large." >&2; exit 1 ;;
esac
[[ -d "$GATEWAY_DIR" ]] || { echo "Error: Gateway '$GATEWAY_NAME' not found at '$GATEWAY_DIR'."; exit 1; }
[[ -x "$GATEWAY_DIR/run.sh" ]] || { echo "Error: '$GATEWAY_DIR/run.sh' missing or not executable. It should 'exec' the binary."; exit 1; }

# planning-large is the planning benchmark pointed at the generated ecommerce
# supergraph (~80 subgraphs, see scripts/generate-large-graph.ts). Gateways
# pick the supergraph up from these variables in their run.sh.
PLANNING_SCENARIO="default"
if [[ "$MODE" == "planning-large" ]]; then
  # Fusion runs from its own archive, composed from the subgraph schemas, and
  # there is none for the large graph yet.
  if [[ "$GATEWAY_NAME" == "hotchocolate" ]]; then
    echo "Error: planning-large is not supported for hotchocolate." >&2
    exit 1
  fi
  PLANNING_SCENARIO="large"
  export SUPERGRAPH_PATH="$SCRIPT_DIR/large-graph/supergraph.graphql"
  export COSMO_CONFIG_PATH="$SCRIPT_DIR/large-graph/cosmo-config.json"
  [[ -f "$SUPERGRAPH_PATH" ]] || { echo "Error: '$SUPERGRAPH_PATH' not found. Run 'npm run generate-large-graph'."; exit 1; }
fi

# Defaults
# Long enough for gateways on a JIT to compile their hot code on one CPU.
WARMUP_SECONDS="${WARMUP_SECONDS:-60}"
MEASURE_SECONDS="${MEASURE_SECONDS:-60}"
BENCH_RUNS="${BENCH_RUNS:-1}"
for name in WARMUP_SECONDS MEASURE_SECONDS BENCH_RUNS; do
  if ! [[ "${!name}" =~ ^[1-9][0-9]*$ ]]; then
    echo "Error: $name must be a positive integer (got '${!name}')." >&2
    exit 1
  fi
done
K6_API_ADDR="127.0.0.1:6565"
# k6 allocates every response (~87 KB). Collecting that garbage less often makes
# a request about a quarter cheaper for k6, for more memory.
K6_LOAD=(env GOGC=400 GOMEMLIMIT=4GiB k6 run)

# The planning modes compare requests that repeat with requests that never do,
# so there every subgraph request has to be executed.
SUBGRAPH_CACHE="${SUBGRAPH_CACHE:-1}"
if [[ "$MODE" == planning* ]]; then
  SUBGRAPH_CACHE=0
fi
if [[ "$MODE" == "delay" ]]; then
  SUBGRAPH_DELAY_MS="${SUBGRAPH_DELAY_MS:-4}"
else
  SUBGRAPH_DELAY_MS=0
fi

source "$SCRIPT_DIR/scripts/cpus.sh"
source "$SCRIPT_DIR/scripts/cooldown.sh"
BENCH_RATE="${BENCH_RATE:-50}"

HAS_SETSID=false
if command -v setsid >/dev/null; then
  HAS_SETSID=true
fi

if $HAS_TASKSET; then
  [[ -n "${GATEWAY_CPUSET:-}" ]] && echo "Gateway pinned to CPU set: $GATEWAY_CPUSET"
  [[ -n "${SUBGRAPHS_CPUSET:-}" ]] && echo "Subgraphs pinned to CPU set: $SUBGRAPHS_CPUSET"
  [[ -n "${LOAD_CPUSET:-}"    ]] && echo "Load gen pinned to CPU set: $LOAD_CPUSET"
  # The Node gateways run on one CPU per process.
  export FORK="${FORK:-$(expand_cpus "$GATEWAY_CPUSET" | wc -l | tr -d ' ')}"
fi
# Tells the toolkit which CPUs each role has. Only used when they are pinned.
ROLE_CPUS=(--gateway-cpus "$GATEWAY_CPUSET" --subgraphs-cpus "$SUBGRAPHS_CPUSET" \
  --k6-cpus "$LOAD_CPUSET")

maybe_taskset() {
  local cpus="$1"; shift
  if $HAS_TASKSET && [[ -n "${cpus:-}" ]]; then
    taskset -c "$cpus" "$@"
  else
    [[ -n "${cpus:-}" ]] && echo "WARN: taskset not found; cannot pin to CPUs: $cpus" >&2
    "$@"
  fi
}

set_affinity_group() {
  local pgid="$1" cpus="$2"
  [[ -z "${cpus:-}" ]] && return 0
  ! $HAS_TASKSET && { echo "WARN: taskset not found; skipping gateway pinning" >&2; return 0; }
  local pids
  pids="$(pgrep -g "$pgid" || true)"
  [[ -z "$pids" ]] && return 0
  while read -r pid; do
    [[ -z "$pid" ]] && continue
    taskset -pc "$cpus" "$pid" >/dev/null 2>&1 || true
  done <<< "$pids"
}

SUBGRAPHS_PID=""
GATEWAY_LEADER_PID=""
GATEWAY_PGID=""
MONITOR_PID=""

cleanup() {
  local exit_code=$?
  echo ""
  echo "Cleaning up ..."
  if [[ -n "${MONITOR_PID:-}" ]] && ps -p "$MONITOR_PID" >/dev/null 2>&1; then
    echo "Stopping monitor (PID $MONITOR_PID) ..."
    kill "$MONITOR_PID" >/dev/null 2>&1 || true
    wait "$MONITOR_PID" >/dev/null 2>&1 || true
  fi

  if [[ -n "${GATEWAY_PGID:-}" ]]; then
    echo "Stopping gateway group (-$GATEWAY_PGID) ..."
    kill -TERM "-$GATEWAY_PGID" >/dev/null 2>&1 || true
    sleep 2
    kill -KILL "-$GATEWAY_PGID" >/dev/null 2>&1 || true
  elif [[ -n "${GATEWAY_LEADER_PID:-}" ]] &&
       ps -p "$GATEWAY_LEADER_PID" >/dev/null 2>&1; then
    echo "Stopping gateway process tree (PID $GATEWAY_LEADER_PID) ..."
    pkill -P "$GATEWAY_LEADER_PID" >/dev/null 2>&1 || true
    kill -TERM "$GATEWAY_LEADER_PID" >/dev/null 2>&1 || true
    sleep 2
    kill -KILL "$GATEWAY_LEADER_PID" >/dev/null 2>&1 || true
  fi

  if [[ -n "${SUBGRAPHS_PID:-}" ]] &&
     ps -p "$SUBGRAPHS_PID" >/dev/null 2>&1; then
    echo "Stopping subgraphs (PID $SUBGRAPHS_PID) ..."
    kill -TERM "$SUBGRAPHS_PID" >/dev/null 2>&1 || true
    for _ in {1..20}; do
      ps -p "$SUBGRAPHS_PID" >/dev/null 2>&1 || break
      sleep 0.1
    done
    kill -KILL "$SUBGRAPHS_PID" >/dev/null 2>&1 || true
    wait "$SUBGRAPHS_PID" >/dev/null 2>&1 || true
  fi

  if ((exit_code != 0)) &&
     [[ -n "${GATEWAY_LEADER_PID:-}" ]] &&
     [[ -s "$GATEWAY_DIR/gateway_log.txt" ]]; then
    echo "Gateway log tail ($GATEWAY_DIR/gateway_log.txt):" >&2
    tail -n 100 "$GATEWAY_DIR/gateway_log.txt" >&2 || true
  fi
  if [[ -n "${GATEWAY_LEADER_PID:-}" && -f "$GATEWAY_DIR/gateway_log.txt" ]]; then
    cp "$GATEWAY_DIR/gateway_log.txt" "$RESULT_DIR/" || true
  fi
}

# Samples CPU, memory and network usage while k6 runs, until stop_monitor.
# Usage: start_monitor <output dir> [--k6-api <host:port>]
start_monitor() {
  local dir="$1"; shift
  # The process group if available, otherwise the leader's tree.
  local gateway=(--gateway-pid "$GATEWAY_LEADER_PID")
  if [[ -n "$GATEWAY_PGID" ]]; then
    gateway=(--gateway-pgid "$GATEWAY_PGID")
  fi
  local cmd=("$TOOLKIT" monitor --dir "$dir" "${gateway[@]}" \
    --subgraphs-pid "$SUBGRAPHS_PID" --k6-pid "$K6_PID" "$@")
  if $HAS_TASKSET && [[ -n "$LOAD_CPUSET" ]]; then
    # Keep the monitor away from the gateway's CPUs too.
    cmd=(taskset -c "$LOAD_CPUSET" "${cmd[@]}" "${ROLE_CPUS[@]}")
  fi
  "${cmd[@]}" >/dev/null &
  MONITOR_PID=$!
}

stop_monitor() {
  kill "$MONITOR_PID" >/dev/null 2>&1 || true
  wait "$MONITOR_PID" >/dev/null 2>&1 || true
  MONITOR_PID=""
}

# k6.js logs a capped sample of failed responses as "ERRSAMPLE|<json>" lines.
# Move them to error_responses.jsonl and show the rest of k6's log, shortened.
# Usage: collect_k6_log <run dir>
collect_k6_log() {
  local log="$1/k6_console.log"
  [[ -f "$log" ]] || return 0
  sed -n 's/^ERRSAMPLE|//p' "$log" > "$1/error_responses.jsonl"
  if [[ -s "$1/error_responses.jsonl" ]]; then
    echo "WARN: some requests failed, see $1/error_responses.jsonl" >&2
  else
    rm -f "$1/error_responses.jsonl"
  fi
  awk '!/^ERRSAMPLE\|/ { if (++n <= 20) print } END { if (n > 20) print "... " n - 20 " more k6 log lines" }' "$log" >&2
  rm -f "$log"
}

# Every user is an open connection, and the usual limit on macOS is 256.
if [[ "$(ulimit -n)" != "unlimited" ]] && (( $(ulimit -n) < 10240 )); then
  ulimit -n 10240 || echo "WARN: only $(ulimit -n) open files are allowed, which is too few for the stress mode" >&2
fi

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if pgrep -x subgraphs >/dev/null 2>&1; then
  echo "Error: a subgraphs process is already running. Stop it before starting a test." >&2
  exit 1
fi

# The gateway of the test before this one can need a moment to exit.
port_in_use() { (exec 3<>/dev/tcp/127.0.0.1/4000) 2>/dev/null; }
for _ in {1..20}; do
  port_in_use || break
  sleep 0.5
done
if port_in_use; then
  echo "Error: something already listens on port 4000. Stop it before starting a test." >&2
  exit 1
fi

# CI builds these once in a separate job and sets SKIP_BUILD=1.
if [[ -z "${SKIP_BUILD:-}" ]]; then
  echo "Building subgraphs and toolkit ..."
  (cd "$SCRIPT_DIR" && cargo build --release -p subgraphs -p toolkit)
fi
TOOLKIT="$SCRIPT_DIR/target/release/toolkit"

rm -rf "$RESULT_DIR"
mkdir -p "$RESULT_DIR"
if [[ -f "$GATEWAY_DIR/version.txt" ]]; then
  cp "$GATEWAY_DIR/version.txt" "$RESULT_DIR/"
fi

MACHINE_FILE="$RESULT_DIR/machine.json"
if $HAS_TASKSET; then
  "$TOOLKIT" machine "$MACHINE_FILE" "${ROLE_CPUS[@]}"
else
  "$TOOLKIT" machine "$MACHINE_FILE"
fi

echo "Starting subgraphs ..."
subgraphs_cmd=(env PORT=4200 SUBGRAPH_CACHE="$SUBGRAPH_CACHE" \
  SUBGRAPH_DELAY_MS="$SUBGRAPH_DELAY_MS" "$SCRIPT_DIR/target/release/subgraphs")
if $HAS_TASKSET && [[ -n "$SUBGRAPHS_CPUSET" ]]; then
  subgraphs_cmd=("taskset" "-c" "$SUBGRAPHS_CPUSET" "${subgraphs_cmd[@]}")
fi
"${subgraphs_cmd[@]}" >"$SCRIPT_DIR/subgraphs.log" 2>&1 &
SUBGRAPHS_PID=$!

SUBGRAPHS_READY=false
for _ in {1..60}; do
  if curl -fsS --max-time 1 http://127.0.0.1:4200/health >/dev/null 2>&1; then
    SUBGRAPHS_READY=true
    break
  fi
  if ! ps -p "$SUBGRAPHS_PID" >/dev/null 2>&1; then
    break
  fi
  sleep 0.5
done
if ! $SUBGRAPHS_READY; then
  echo "Error: subgraphs failed to become ready. See '$SCRIPT_DIR/subgraphs.log'." >&2
  exit 1
fi

cd "$GATEWAY_DIR"

echo "Starting gateway: $GATEWAY_NAME ..."
# Build the startup command, using setsid for process group management if available.
start_cmd=("./run.sh")
if $HAS_TASKSET && [[ -n "${GATEWAY_CPUSET:-}" ]]; then
    start_cmd=("taskset" "-c" "${GATEWAY_CPUSET}" "${start_cmd[@]}")
fi
if $HAS_SETSID; then
    start_cmd=("setsid" "${start_cmd[@]}")
fi
# Start the gateway in the background.
"${start_cmd[@]}" >/dev/null 2>&1 &
GATEWAY_LEADER_PID=$!
sleep 2

# Get the process group ID (PGID) if setsid was used.
GATEWAY_PGID=""
if $HAS_SETSID; then
    GATEWAY_PGID="$(ps -o pgid= -p "$GATEWAY_LEADER_PID" | tr -d ' ')"
fi
# Basic check to ensure the gateway process is still alive.
if ! ps -p "$GATEWAY_LEADER_PID" >/dev/null; then
  echo "Error: Gateway process died shortly after starting."
  exit 1
fi
if $HAS_SETSID && [[ -z "$GATEWAY_PGID" ]]; then
  echo "Error: failed to determine PGID even with setsid. Gateway might have crashed."
  exit 1
fi

# (Optional) pin gateway group to dedicated cores
if [[ -n "$GATEWAY_PGID" ]]; then
    set_affinity_group "$GATEWAY_PGID" "${GATEWAY_CPUSET}"
fi

echo "Waiting for the gateway to serve GraphQL ..."
GATEWAY_READY=false
for _ in {1..120}; do
  if curl -fsS --max-time 1 -H 'Content-Type: application/json' \
    -d '{"query":"{ __typename }"}' "http://127.0.0.1:4000/graphql" >/dev/null 2>&1; then
    GATEWAY_READY=true
    break
  fi
  ps -p "$GATEWAY_LEADER_PID" >/dev/null || break
  sleep 0.5
done
if ! $GATEWAY_READY; then
  echo "Error: the gateway doesn't answer GraphQL requests on port 4000." >&2
  exit 1
fi

if [[ -n "$GATEWAY_PGID" ]]; then
  echo "Gateway PGID: $GATEWAY_PGID"
else
  echo "Gateway Leader PID: $GATEWAY_LEADER_PID"
fi

if [[ "$MODE" == planning* ]]; then
  cool_down
  echo "Query planning benchmark ..."
  planning_cmd=(k6 run --address "$K6_API_ADDR" -e SUMMARY_PATH="$RESULT_DIR" \
    -e PLANNING_SCENARIO="$PLANNING_SCENARIO" "$SCRIPT_DIR/k6-planning.js")
  if $HAS_TASKSET && [[ -n "$LOAD_CPUSET" ]]; then
    planning_cmd=("taskset" "-c" "$LOAD_CPUSET" "${planning_cmd[@]}")
  fi
  "${planning_cmd[@]}" &
  K6_PID=$!

  start_monitor "$RESULT_DIR"

  planning_exit=0
  if wait "$K6_PID"; then
    planning_exit=0
  else
    planning_exit=$?
  fi
  stop_monitor
  "$TOOLKIT" usage "$RESULT_DIR" "$MACHINE_FILE"
  if (( planning_exit != 0 )); then
    exit "$planning_exit"
  fi

  echo "Summary:"
  "$TOOLKIT" planning-report "$RESULT_DIR" "$PLANNING_SCENARIO"

  echo "Planning test for gateway '$GATEWAY_NAME' completed successfully."
  exit 0
fi

# Warmup
echo "Warmup ($WARMUP_SECONDS s) ..."
maybe_taskset "${LOAD_CPUSET}" "${K6_LOAD[@]}" -e MODE=constant \
  -e MEASURE_SECONDS="$WARMUP_SECONDS" "$SCRIPT_DIR/k6.js" >/dev/null

# The gateway and the subgraphs keep running between the measured runs.
for ((run = 1; run <= BENCH_RUNS; run++)); do
  RUN_DIR="$RESULT_DIR/runs/$run"
  mkdir -p "$RUN_DIR"

  echo ""
  cool_down
  echo "Measured run $run of $BENCH_RUNS ($MODE) ..."
  curl -fsS -X POST http://127.0.0.1:4200/_cache/reset >/dev/null

  # Run k6 in the background so its CPU and RSS can be sampled.
  load_cmd=("${K6_LOAD[@]}" --address "$K6_API_ADDR" \
    --log-output "file=$RUN_DIR/k6_console.log" --log-format raw \
    -e SUMMARY_PATH="$RUN_DIR" -e MODE="$MODE" \
    -e MEASURE_SECONDS="$MEASURE_SECONDS" -e BENCH_RATE="$BENCH_RATE" \
    -e SUBGRAPH_DELAY_MS="$SUBGRAPH_DELAY_MS" "$SCRIPT_DIR/k6.js")
  if $HAS_TASKSET && [[ -n "$LOAD_CPUSET" ]]; then
    load_cmd=(taskset -c "$LOAD_CPUSET" "${load_cmd[@]}")
  fi
  "${load_cmd[@]}" &
  K6_PID=$!

  start_monitor "$RUN_DIR" --k6-api "$K6_API_ADDR"

  load_exit=0
  wait "$K6_PID" || load_exit=$?
  stop_monitor

  curl -fsS http://127.0.0.1:4200/_cache/stats > "$RUN_DIR/subgraph_cache.json"

  collect_k6_log "$RUN_DIR"
  "$TOOLKIT" usage "$RUN_DIR" "$MACHINE_FILE"
  if (( load_exit != 0 )); then
    exit "$load_exit"
  fi

  sleep 2
  "$TOOLKIT" report "$RUN_DIR" "$MACHINE_FILE"
done

echo ""
echo "Summary:"
# Copies the median run's files here and writes runs.json.
"$TOOLKIT" aggregate "$RESULT_DIR" "$WARMUP_SECONDS"

echo "Test for gateway '$GATEWAY_NAME' completed successfully."
