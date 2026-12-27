#!/usr/bin/env bash
set -Eeuo pipefail

# Usage: ./test.sh <gateway_name> <constant|stress|planning|planning-large>
# Optional env:
#   GATEWAY_CPUSET="4-15"  # logical CPUs for the gateway
#   SUBGRAPHS_CPUSET="2-3" # logical CPUs for the subgraphs
#   LOAD_CPUSET="0-1"      # logical CPUs for k6
#   CPU_LIMIT=16           # maximum logical CPUs to allocate
#   WAIT_FOR_URL="http://127.0.0.1:4000/health"  # healthcheck URL
#   WARMUP_SECONDS=15           # one warmup before the measured runs, discarded
#   MEASURE_SECONDS=60          # duration of each measured run in constant mode
#                               # (BENCH_OVER_TIME="60s" does the same, as a k6 duration)
#   BENCH_RUNS=1                # constant and stress: measured runs; the median by RPS is reported
#   PLANNING_ITERATIONS=1000    # planning modes: measured iterations per query tier
#                               # (default: 1000, or 200 for planning-large)
#   SKIP_BUILD=1                # use prebuilt target/release/{subgraphs,toolkit}
#
# Output of constant and stress, in gateways/<gateway_name>/:
#   runs/<n>/   data.csv, resources.csv, k6_summary.*, stats.json, timestamps.txt
#               and, if requests failed, error_responses.jsonl, for every run
#   the same files, copied from the median run
#   runs.json   gateway version, median, best and worst RPS, and CV across the runs

command -v realpath >/dev/null || { echo "realpath required"; exit 1; }
SCRIPT_DIR="$(dirname "$(realpath "$0")")"

get_logical_cores() {
  if command -v nproc >/dev/null 2>&1; then
    nproc                    # respects cgroups/cpuset if applicable
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    sysctl -n hw.logicalcpu
  else
    grep -c ^processor /proc/cpuinfo 2>/dev/null || echo 1
  fi
}

if [[ $# -lt 2 ]]; then
  echo "Usage: $0 <gateway_name> <mode>"
  exit 1
fi

GATEWAY_NAME="$1"
LOAD_MODE="$2"
GATEWAY_DIR="$SCRIPT_DIR/gateways/$GATEWAY_NAME"
[[ -d "$GATEWAY_DIR" ]] || { echo "Error: Gateway '$GATEWAY_NAME' not found at '$GATEWAY_DIR'."; exit 1; }
[[ -x "$GATEWAY_DIR/run.sh" ]] || { echo "Error: '$GATEWAY_DIR/run.sh' missing or not executable. It should 'exec' the binary."; exit 1; }

# planning-large is the planning benchmark pointed at the generated ecommerce
# supergraph (~80 subgraphs, see scripts/generate-large-graph.ts). Gateways
# pick the supergraph up from these variables in their run.sh.
PLANNING_SCENARIO="default"
if [[ "$LOAD_MODE" == "planning-large" ]]; then
  # Fusion runs from its own archive, composed from the subgraph schemas, and
  # there is none for the large graph yet.
  if [[ "$GATEWAY_NAME" == "hotchocolate" ]]; then
    echo "Error: planning-large is not supported for hotchocolate." >&2
    exit 1
  fi
  LOAD_MODE="planning"
  PLANNING_SCENARIO="large"
  export SUPERGRAPH_PATH="$SCRIPT_DIR/large-graph/supergraph.graphql"
  export COSMO_CONFIG_PATH="$SCRIPT_DIR/large-graph/cosmo-config.json"
  [[ -f "$SUPERGRAPH_PATH" ]] || { echo "Error: '$SUPERGRAPH_PATH' not found. Run 'npm run generate-large-graph'."; exit 1; }
fi

# Defaults
WARMUP_SECONDS="${WARMUP_SECONDS:-15}"
if [[ -n "${MEASURE_SECONDS:-}" ]]; then
  MEASURE_DURATION="${MEASURE_SECONDS}s"
else
  MEASURE_DURATION="${BENCH_OVER_TIME:-60s}"
fi
BENCH_RUNS="${BENCH_RUNS:-1}"
if ! [[ "$BENCH_RUNS" =~ ^[1-9][0-9]*$ ]]; then
  echo "Error: BENCH_RUNS must be a positive integer (got '$BENCH_RUNS')." >&2
  exit 1
fi
K6_API_ADDR="127.0.0.1:6565"

# Check for required commands
HAS_SETSID=false
if command -v setsid >/dev/null; then
  HAS_SETSID=true
fi

HAS_TASKSET=false
if command -v taskset >/dev/null; then
  HAS_TASKSET=true
fi

CORES="$(get_logical_cores)"
echo "Host logical CPU cores: $CORES"

get_available_cpus() {
  local cpu_list=""
  if $HAS_TASKSET; then
    cpu_list="$(taskset -pc "$$" 2>/dev/null | sed 's/.*: //')"
  fi
  if [[ -z "$cpu_list" ]] && [[ -r /proc/self/status ]]; then
    cpu_list="$(sed -n 's/^Cpus_allowed_list:[[:space:]]*//p' /proc/self/status)"
  fi
  if [[ -n "$cpu_list" ]]; then
    local part start end cpu
    IFS=',' read -ra parts <<< "$cpu_list"
    for part in "${parts[@]}"; do
      if [[ "$part" == *-* ]]; then
        start="${part%-*}"
        end="${part#*-}"
        for ((cpu = start; cpu <= end; cpu++)); do AVAILABLE_CPUS+=("$cpu"); done
      else
        AVAILABLE_CPUS+=("$part")
      fi
    done
  else
    for ((cpu = 0; cpu < CORES; cpu++)); do AVAILABLE_CPUS+=("$cpu"); done
  fi

  if [[ -n "${CPU_LIMIT:-}" ]]; then
    if (( CPU_LIMIT < ${#AVAILABLE_CPUS[@]} )); then
      AVAILABLE_CPUS=("${AVAILABLE_CPUS[@]:0:CPU_LIMIT}")
    fi
  fi
}

AVAILABLE_CPUS=()
get_available_cpus

cpu_is_allowed() {
  local candidate="$1" allowed
  for allowed in "${AVAILABLE_CPUS[@]}"; do
    [[ "$candidate" == "$allowed" ]] && return 0
  done
  return 1
}

# Group logical CPUs by physical core where topology is available, then keep
# k6 and the subgraphs off the gateway's physical cores by default.
CORE_KEYS=()
CORE_CPU_LISTS=()
if command -v lscpu >/dev/null 2>&1; then
  while IFS=, read -r cpu core socket online; do
    [[ "$online" == "Y" ]] && cpu_is_allowed "$cpu" || continue
    key="$socket:$core"
    key_index=-1
    for i in "${!CORE_KEYS[@]}"; do
      if [[ "${CORE_KEYS[$i]}" == "$key" ]]; then key_index="$i"; break; fi
    done
    if ((key_index == -1)); then
      CORE_KEYS+=("$key")
      CORE_CPU_LISTS+=("$cpu")
    else
      CORE_CPU_LISTS[$key_index]+=",$cpu"
    fi
  done < <(lscpu -p=CPU,CORE,SOCKET,ONLINE 2>/dev/null | awk -F, '!/^#/ {print $1 "," $2 "," $3 "," $4}')
fi

if ((${#CORE_KEYS[@]} == 0)); then
  for cpu in "${AVAILABLE_CPUS[@]}"; do
    CORE_KEYS+=("$cpu")
    CORE_CPU_LISTS+=("$cpu")
  done
fi

default_load=""
default_subgraphs=""
default_gateway=""
if ((${#CORE_KEYS[@]} < 3 && ${#AVAILABLE_CPUS[@]} >= 3)); then
  # With too few physical cores to reserve one whole core per role, allocate
  # disjoint logical CPUs instead. This preserves a 2-CPU gateway on a
  # four-logical-CPU runner, though SMT siblings may still contend physically.
  echo "WARN: Fewer than three physical cores are available; roles will use disjoint logical CPUs and may share SMT cores." >&2
  default_load="${AVAILABLE_CPUS[0]}"
  default_subgraphs="${AVAILABLE_CPUS[1]}"
  for cpu in "${AVAILABLE_CPUS[@]:2}"; do
    default_gateway+="${default_gateway:+,}${cpu}"
  done
elif ((${#CORE_KEYS[@]} >= 3)); then
  default_load="${CORE_CPU_LISTS[0]}"
  default_subgraphs="${CORE_CPU_LISTS[1]}"
  for core_cpus in "${CORE_CPU_LISTS[@]:2}"; do
    default_gateway+="${default_gateway:+,}${core_cpus}"
  done
elif ((${#CORE_KEYS[@]} == 2)); then
  echo "WARN: Only two physical cores are available; gateway and subgraphs will share one." >&2
  default_load="${CORE_CPU_LISTS[0]}"
  default_subgraphs="${CORE_CPU_LISTS[1]}"
  default_gateway="$default_subgraphs"
else
  echo "WARN: Only one physical core is available; k6, gateway, and subgraphs will share it." >&2
  default_load="${CORE_CPU_LISTS[0]}"
  default_subgraphs="$default_load"
  default_gateway="$default_load"
fi

# Optional role allocation by physical-core groups. If the requested number of
# groups is not available, fall back to disjoint logical CPUs when possible.
if [[ -n "${LOAD_CORE_COUNT:-}${SUBGRAPHS_CORE_COUNT:-}${GATEWAY_CORE_COUNT:-}" ]]; then
  load_core_count="${LOAD_CORE_COUNT:-1}"
  subgraphs_core_count="${SUBGRAPHS_CORE_COUNT:-1}"
  gateway_core_count="${GATEWAY_CORE_COUNT:-1}"
  if [[ "$load_core_count" =~ ^[1-9][0-9]*$ &&
        "$subgraphs_core_count" =~ ^[1-9][0-9]*$ &&
        "$gateway_core_count" =~ ^[1-9][0-9]*$ ]]; then
    requested_core_count=$((load_core_count + subgraphs_core_count + gateway_core_count))
    automatic_load="$default_load"
    automatic_subgraphs="$default_subgraphs"
    automatic_gateway="$default_gateway"
    default_load=""
    default_subgraphs=""
    default_gateway=""
    if ((${#CORE_KEYS[@]} >= requested_core_count)); then
      core_index=0
      for ((i = 0; i < load_core_count; i++)); do
        default_load+="${default_load:+,}${CORE_CPU_LISTS[$core_index]}"
        core_index=$((core_index + 1))
      done
      for ((i = 0; i < subgraphs_core_count; i++)); do
        default_subgraphs+="${default_subgraphs:+,}${CORE_CPU_LISTS[$core_index]}"
        core_index=$((core_index + 1))
      done
      for ((i = 0; i < gateway_core_count; i++)); do
        default_gateway+="${default_gateway:+,}${CORE_CPU_LISTS[$core_index]}"
        core_index=$((core_index + 1))
      done
      if [[ "${GATEWAY_LOGICAL_CPUS:-}" =~ ^[1-9][0-9]*$ ]]; then
        IFS=',' read -ra gateway_cpus <<< "$default_gateway"
        default_gateway="$(IFS=,; echo "${gateway_cpus[*]:0:GATEWAY_LOGICAL_CPUS}")"
      fi
    elif ((${#AVAILABLE_CPUS[@]} >= requested_core_count)); then
      echo "WARN: Requested role core groups are unavailable; assigning disjoint logical CPUs instead." >&2
      cpu_index=0
      for ((i = 0; i < load_core_count; i++)); do
        default_load+="${default_load:+,}${AVAILABLE_CPUS[$cpu_index]}"
        cpu_index=$((cpu_index + 1))
      done
      for ((i = 0; i < subgraphs_core_count; i++)); do
        default_subgraphs+="${default_subgraphs:+,}${AVAILABLE_CPUS[$cpu_index]}"
        cpu_index=$((cpu_index + 1))
      done
      for ((i = 0; i < gateway_core_count; i++)); do
        default_gateway+="${default_gateway:+,}${AVAILABLE_CPUS[$cpu_index]}"
        cpu_index=$((cpu_index + 1))
      done
    else
      echo "WARN: Not enough CPUs for requested role allocation; using automatic allocation." >&2
      default_load="$automatic_load"
      default_subgraphs="$automatic_subgraphs"
      default_gateway="$automatic_gateway"
    fi
  else
    echo "WARN: LOAD_CORE_COUNT, SUBGRAPHS_CORE_COUNT, and GATEWAY_CORE_COUNT must be positive integers." >&2
  fi
fi

LOAD_CPUSET="${LOAD_CPUSET:-$default_load}"
SUBGRAPHS_CPUSET="${SUBGRAPHS_CPUSET:-$default_subgraphs}"
GATEWAY_CPUSET="${GATEWAY_CPUSET:-$default_gateway}"

if $HAS_TASKSET; then
  [[ -n "${GATEWAY_CPUSET:-}" ]] && echo "Gateway pinned to CPU set: $GATEWAY_CPUSET"
  [[ -n "${SUBGRAPHS_CPUSET:-}" ]] && echo "Subgraphs pinned to CPU set: $SUBGRAPHS_CPUSET"
  [[ -n "${LOAD_CPUSET:-}"    ]] && echo "Load gen pinned to CPU set: $LOAD_CPUSET"
fi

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
}
# Usage: print_peak_resource_usage <resources.csv>
print_peak_resource_usage() {
  awk -F, '
    NR > 1 {
      if (!seen || $2 > gateway) gateway = $2
      if (!seen || $3 > gateway_rss) gateway_rss = $3
      if (!seen || $4 > subgraphs) subgraphs = $4
      if (!seen || $6 > k6) k6 = $6
      seen = 1
    }
    END {
      if (seen) {
        printf "Peak CPU usage: gateway %.2f%%, subgraphs %.2f%%, k6 %.2f%%\n", gateway, subgraphs, k6
        printf "Peak gateway memory (RSS): %.2f MB\n", gateway_rss / 1024
      } else {
        print "Peak resource usage: unavailable (no resource samples)"
      }
    }
  ' "$1"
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

trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

if pgrep -x subgraphs >/dev/null 2>&1; then
  echo "Error: a subgraphs process is already running. Stop it before starting a test." >&2
  exit 1
fi

# CI builds these once in a separate job and sets SKIP_BUILD=1.
if [[ -z "${SKIP_BUILD:-}" ]]; then
  echo "Building subgraphs and toolkit ..."
  (cd "$SCRIPT_DIR" && cargo build --release -p subgraphs -p toolkit)
fi
TOOLKIT="$SCRIPT_DIR/target/release/toolkit"

echo "Starting subgraphs ..."
subgraphs_cmd=(env PORT=4200 "$SCRIPT_DIR/target/release/subgraphs")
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

SUBGRAPHS_PIDS="$SUBGRAPHS_PID"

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
if [[ -n "${MEM_LIMIT:-}" ]]; then
  # Check if cgexec is available
  if command -v cgexec >/dev/null; then
    cgcreate -g memory:gateway_group || true
    cgset -r memory.limit_in_bytes="$mem_bytes" gateway_group
    echo "Applying memory limit of $MEM_LIMIT bytes to gateway group"
    start_cmd=("cgexec" "-g" "memory:gateway_group" "${start_cmd[@]}")
  fi
  if ! command -v cgexec >/dev/null; then
    echo "WARN: cgexec not found; cannot apply memory limit of $MEM_LIMIT" >&2
  fi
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

# Readiness check (optional)
if [[ -n "${WAIT_FOR_URL:-}" ]]; then
  echo "Waiting for readiness at $WAIT_FOR_URL ..."
  for _ in {1..60}; do
    if curl -fsS --max-time 1 "$WAIT_FOR_URL" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done
fi

if [[ -n "$GATEWAY_PGID" ]]; then
  echo "Gateway PGID: $GATEWAY_PGID"
else
  echo "Gateway Leader PID: $GATEWAY_LEADER_PID"
fi

if [[ "$LOAD_MODE" == "planning" ]]; then
  # The planning benchmark sends requests from k6's setup() right away, so
  # wait until the gateway actually serves GraphQL.
  echo "Waiting for the gateway to serve GraphQL ..."
  for _ in {1..120}; do
    if curl -fsS --max-time 1 -H 'Content-Type: application/json' \
      -d '{"query":"{ __typename }"}' "http://127.0.0.1:4000/graphql" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done

  echo "Query planning benchmark ..."
  planning_cmd=(k6 run --address "$K6_API_ADDR" -e SUMMARY_PATH="$(pwd)" \
    -e PLANNING_SCENARIO="$PLANNING_SCENARIO" "$SCRIPT_DIR/k6-planning.js")
  if $HAS_TASKSET && [[ -n "$LOAD_CPUSET" ]]; then
    planning_cmd=("taskset" "-c" "$LOAD_CPUSET" "${planning_cmd[@]}")
  fi
  "${planning_cmd[@]}" &
  K6_PID=$!

  monitor_target_opts=()
  if [[ -n "$GATEWAY_PGID" ]]; then
    monitor_target_opts=("-g" "$GATEWAY_PGID")
  else
    monitor_target_opts=("-p" "$GATEWAY_LEADER_PID")
  fi
  "$SCRIPT_DIR/monitor.sh" "${monitor_target_opts[@]}" -l "$K6_PID" \
    -s "$SUBGRAPHS_PIDS" -o data.csv -r resources.csv -i "0.2" >/dev/null 2>&1 &
  MONITOR_PID=$!

  planning_exit=0
  if wait "$K6_PID"; then
    planning_exit=0
  else
    planning_exit=$?
  fi
  sleep 0.2
  kill "$MONITOR_PID" >/dev/null 2>&1 || true
  wait "$MONITOR_PID" >/dev/null 2>&1 || true
  MONITOR_PID=""
  print_peak_resource_usage resources.csv
  if (( planning_exit != 0 )); then
    exit "$planning_exit"
  fi

  echo "Summary:"
  "$TOOLKIT" planning-report "$(pwd)" "$PLANNING_SCENARIO"

  echo "Planning test for gateway '$GATEWAY_NAME' completed successfully."
  exit 0
fi

# Warmup
echo "Warmup ($WARMUP_SECONDS s) ..."
maybe_taskset "${LOAD_CPUSET}" k6 run -e SUMMARY_PATH="$(pwd)" \
  -e MODE="constant" -e BENCH_GATEWAY_PID="$GATEWAY_LEADER_PID" -e BENCH_OVER_TIME="${WARMUP_SECONDS}s" "$SCRIPT_DIR/k6.js" >/dev/null

export K6_PROMETHEUS_RW_SERVER_URL=http://localhost:9090/api/v1/write
export K6_PROMETHEUS_RW_TREND_AS_NATIVE_HISTOGRAM=true

# Monitor target: the process group if available, otherwise the leader's tree.
if [[ -n "$GATEWAY_PGID" ]]; then
  monitor_target_opts=("-g" "$GATEWAY_PGID")
else
  monitor_target_opts=("-p" "$GATEWAY_LEADER_PID")
fi

# The warmup and earlier tests leave their summaries here; drop them so a
# failing run can't be mistaken for a result.
rm -rf runs runs.json data.csv resources.csv k6_summary.json k6_summary.txt \
  stats.json error_responses.jsonl timestamps.txt

# The gateway and the subgraphs keep running between the measured runs.
for ((run = 1; run <= BENCH_RUNS; run++)); do
  RUN_DIR="$GATEWAY_DIR/runs/$run"
  mkdir -p "$RUN_DIR"

  echo ""
  echo "Measured run $run of $BENCH_RUNS ($LOAD_MODE) ..."
  run_start="$(date +%s)"

  # Run k6 in the background so its CPU and RSS can be sampled.
  load_cmd=(k6 run)
  if [[ "${CI:-}" == "true" ]]; then
    load_cmd+=(--out=experimental-prometheus-rw)
  fi
  load_cmd+=(--address "$K6_API_ADDR" \
    --log-output "file=$RUN_DIR/k6_console.log" --log-format raw \
    -e SUMMARY_PATH="$RUN_DIR" -e MODE="$LOAD_MODE" \
    -e BENCH_GATEWAY_PID="$GATEWAY_LEADER_PID" \
    -e BENCH_OVER_TIME="$MEASURE_DURATION" "$SCRIPT_DIR/k6.js")
  if $HAS_TASKSET && [[ -n "$LOAD_CPUSET" ]]; then
    load_cmd=(taskset -c "$LOAD_CPUSET" "${load_cmd[@]}")
  fi
  "${load_cmd[@]}" &
  K6_PID=$!

  # Monitor gateway, subgraphs, and load generator while k6 is running.
  "$SCRIPT_DIR/monitor.sh" "${monitor_target_opts[@]}" -k "$K6_API_ADDR" -l "$K6_PID" \
    -s "$SUBGRAPHS_PIDS" -o "$RUN_DIR/data.csv" -r "$RUN_DIR/resources.csv" -i "0.2" >/dev/null 2>&1 &
  MONITOR_PID=$!

  load_exit=0
  wait "$K6_PID" || load_exit=$?
  sleep 1
  kill "$MONITOR_PID" >/dev/null 2>&1 || true
  wait "$MONITOR_PID" >/dev/null 2>&1 || true
  MONITOR_PID=""

  collect_k6_log "$RUN_DIR"
  print_peak_resource_usage "$RUN_DIR/resources.csv"
  if (( load_exit != 0 )); then
    exit "$load_exit"
  fi

  sleep 2
  echo "$run_start $(date +%s)" > "$RUN_DIR/timestamps.txt"
  "$TOOLKIT" report "$RUN_DIR"
done

echo ""
echo "Summary:"
# Copies the median run's files here and writes runs.json.
"$TOOLKIT" aggregate "$GATEWAY_DIR"

# If CI
if [[ "${CI:-}" == "true" ]]; then
  # Screenshots show the median run, like the rest of the report.
  read -r START_TIME END_TIME < timestamps.txt

  rm -rf $GATEWAY_DIR/overview.png || echo ""
  if ! npx --quiet capture-website-cli "http://localhost:3000/d/01npcT44k/k6?orgId=1&from=${START_TIME}000&to=${END_TIME}000&kiosk" --output $GATEWAY_DIR/overview.png --width 1200 --height 950 --wait-for-network-idle --delay 2; then
    echo "WARN: Failed to capture overview.png; continuing benchmark without screenshots." >&2
  fi

  rm -rf $GATEWAY_DIR/http.png || echo ""
  if ! npx --quiet capture-website-cli "http://localhost:3000/d-solo/01npcT44k/k6?orgId=1&from=${START_TIME}000&to=${END_TIME}000&panelId=41" --output $GATEWAY_DIR/http.png --width 1200 --height 950 --wait-for-network-idle --delay 2; then
    echo "WARN: Failed to capture http.png; continuing benchmark without screenshots." >&2
  fi
fi

echo "Test for gateway '$GATEWAY_NAME' completed successfully."
