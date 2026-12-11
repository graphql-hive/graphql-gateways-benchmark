#!/usr/bin/env bash
set -Eeuo pipefail

# Samples CPU, RSS, and k6 metrics for the gateway, subgraphs, and load generator.
# Usage: ./monitor.sh [-g <pgid> | -p pid] [-l k6_pid] [-s subgraph_pids]
#                      [-o data.csv] [-r resources.csv] [-i 1] [-k k6_api_addr]
#   -g PGID        Process group id to monitor (required if -p not set)
#   -p PID         Leader process id to monitor (required if -g not set)
#   -o OUTPUT      CSV file (default: data.csv)
#   -i INTERVAL    Seconds between samples (default: 1)
#   -k K6_API      k6 REST API address (e.g., 127.0.0.1:6565)

PGID=""
LEADER_PID=""
OUTPUT_FILE="data.csv"
INTERVAL="1"
K6_API=""
K6_PID=""
SUBGRAPH_PIDS=""
RESOURCES_FILE="resources.csv"
PREVIOUS_GATEWAY_TICKS=""
PREVIOUS_SUBGRAPH_TICKS=""
PREVIOUS_K6_TICKS=""
PREVIOUS_GATEWAY_NS=""
PREVIOUS_SUBGRAPH_NS=""
PREVIOUS_K6_NS=""
CLK_TCK="$(getconf CLK_TCK 2>/dev/null || echo 100)"

while getopts ":g:p:o:i:k:l:s:r:" opt; do
  case "$opt" in
    g) PGID="$OPTARG" ;;
    p) LEADER_PID="$OPTARG" ;;
    o) OUTPUT_FILE="$OPTARG" ;;
    i) INTERVAL="$OPTARG" ;;
    k) K6_API="$OPTARG" ;;
    l) K6_PID="$OPTARG" ;;
    s) SUBGRAPH_PIDS="$OPTARG" ;;
    r) RESOURCES_FILE="$OPTARG" ;;
    *) echo "Usage: $0 [-g <pgid> | -p <pid>] [-l k6_pid] [-s subgraph_pids] [-o data.csv] [-r resources.csv] [-i interval] [-k k6_api]"; exit 1 ;;
  esac
done

if [[ -z "$PGID" && -z "$LEADER_PID" ]]; then
  echo "Error: Either -g <pgid> or -p <pid> is required."
  echo "Usage: $0 [-g <pgid> | -p <pid>] [-o output.csv] [-i interval]"
  exit 1
fi

if [[ -n "$PGID" ]]; then
    echo "Monitoring PGID $PGID. Writing to $OUTPUT_FILE. Ctrl+C to stop."
else
    echo "Monitoring PID tree $LEADER_PID. Writing to $OUTPUT_FILE. Ctrl+C to stop."
fi

echo "Seconds,VUs,RPS,P95_ms,Req_success_rate,Total_CPU,Total_RSS_KB" > "$OUTPUT_FILE"
echo "Seconds,Gateway_CPU,Gateway_RSS_KB,Subgraphs_CPU,Subgraphs_RSS_KB,K6_CPU,K6_RSS_KB,Combined_CPU,Combined_RSS_KB" > "$RESOURCES_FILE"

# Helper: list all PIDs in the process group
get_target_pids() {
  local pids=""
  if [[ -n "$PGID" ]]; then
    # pgrep -g lists processes in the group.
    pids=$(pgrep -g "$PGID" || true)
  elif [[ -n "$LEADER_PID" ]]; then
    # Find the main process and all its children.
    pids=$(pgrep -P "$LEADER_PID" || true)
    pids="$LEADER_PID $pids"
  fi
  # tr converts newlines to spaces for use in loops or other commands.
  echo "$pids" | tr '\n' ' '
}

# Queries the k6 API for key performance metrics.
get_k6_metrics() {
    # If the API isn't specified, return zero values.
    if [[ -z "$K6_API" ]]; then
        printf "0,0.00,0.00,0.00\n" # VUs, RPS, P95, Success rate
        return
    fi

    # Get all metrics in one go. Handle errors gracefully.
    local metrics_json
    metrics_json=$(curl -fsS "http://$K6_API/v1/metrics" 2>/dev/null || echo "{}")

    # Use a single, more efficient jq command to parse all metrics.
    # It converts the metrics array into an object for easy key-based access.
    local result
    result=$(echo "$metrics_json" | jq -r '
        # If .data is null, default to an empty array [] to prevent iteration errors.
        ((.data // []) | map({key: .id, value: .}) | from_entries) as $metrics |
        # Safely extract each value, providing a default of 0.
        ($metrics.vus.attributes.sample.value // 0) as $vus |
        ($metrics.http_reqs.attributes.sample.rate // 0) as $rps |
        ($metrics.http_req_duration.attributes.sample."p(95)" // 0) as $p95 |
        ($metrics.success_rate.attributes.sample.rate // 1) as $req_success_rate |
        # Output the results as a comma-separated string.
        "\($vus),\($rps),\($p95),\($req_success_rate)"
    ' || printf "0,0.00,0.00,0.00\n")

    # If jq fails (e.g., empty JSON), default the result.
    if [[ -z "$result" ]]; then
        printf "0,0.00,0.00,0.00\n"
        return
    fi
    echo "$result"
}


sum_cpu_rss() {
  local pids="$1" role="$2"
  # If no PIDs, return zero values.
  if [[ -z "$pids" ]]; then
    CPU_RESULT="0.00"
    RSS_RESULT=0
    return
  fi
  # On Linux, sample /proc CPU ticks so values reflect this interval rather
  # than ps's lifetime-average CPU percentage.
  if [[ -r /proc/stat ]]; then
    local ticks=0 rss=0 pid stat rest user_ticks system_ticks previous delta rss_value previous_ns elapsed_ns
    local -a fields
    for pid in $pids; do
      [[ -r "/proc/$pid/stat" ]] || continue
      IFS= read -r stat < "/proc/$pid/stat" || continue
      rest="${stat##*) }"
      read -ra fields <<< "$rest"
      ((${#fields[@]} >= 13)) || continue
      user_ticks="${fields[11]}"
      system_ticks="${fields[12]}"
      ticks=$((ticks + user_ticks + system_ticks))
      rss_value=0
      if [[ -r "/proc/$pid/status" ]]; then
        while read -r label value _; do
          if [[ "$label" == "VmRSS:" ]]; then rss_value="$value"; break; fi
        done < "/proc/$pid/status"
      fi
      rss=$((rss + ${rss_value:-0}))
    done
    ROLE_SAMPLE_TIME_NS="$(date +%s%N)"
    case "$role" in
      gateway) previous="${PREVIOUS_GATEWAY_TICKS:-$ticks}" ;;
      subgraphs) previous="${PREVIOUS_SUBGRAPH_TICKS:-$ticks}" ;;
      k6) previous="${PREVIOUS_K6_TICKS:-$ticks}" ;;
    esac
    delta=$((ticks - previous))
    case "$role" in
      gateway)
        PREVIOUS_GATEWAY_TICKS="$ticks"
        previous_ns="${PREVIOUS_GATEWAY_NS:-$ROLE_SAMPLE_TIME_NS}"
        PREVIOUS_GATEWAY_NS="$ROLE_SAMPLE_TIME_NS"
        ;;
      subgraphs)
        PREVIOUS_SUBGRAPH_TICKS="$ticks"
        previous_ns="${PREVIOUS_SUBGRAPH_NS:-$ROLE_SAMPLE_TIME_NS}"
        PREVIOUS_SUBGRAPH_NS="$ROLE_SAMPLE_TIME_NS"
        ;;
      k6)
        PREVIOUS_K6_TICKS="$ticks"
        previous_ns="${PREVIOUS_K6_NS:-$ROLE_SAMPLE_TIME_NS}"
        PREVIOUS_K6_NS="$ROLE_SAMPLE_TIME_NS"
        ;;
    esac
    elapsed_ns=$((ROLE_SAMPLE_TIME_NS - previous_ns))
    CPU_RESULT="$(awk -v delta="$delta" -v hz="$CLK_TCK" -v elapsed_ns="$elapsed_ns" \
      'BEGIN { printf("%.2f", (elapsed_ns > 0 ? delta / hz / (elapsed_ns / 1000000000) * 100 : 0)) }')"
    RSS_RESULT="$rss"
    return
  fi

  # macOS fallback: ps reports average CPU since process start.
  local ps_args=()
  for pid in $pids; do
    ps_args+=(-p "$pid")
  done
  # On macOS, `ps -o %cpu,rss` includes a header, which awk can skip with NR>1.
  # The '=' to suppress headers is a Linux-specific feature.
  # The || clause provides a fallback if ps or awk fails.
  read -r CPU_RESULT RSS_RESULT < <(
    ps "${ps_args[@]}" -o %cpu,rss 2>/dev/null | awk '
      NR > 1 { cpu+=$1; rss+=$2 } END { printf("%.2f %d\n", cpu, rss) }
    '
  )
  CPU_RESULT="${CPU_RESULT:-0.00}"
  RSS_RESULT="${RSS_RESULT:-0}"
}

START_TIME=$(date +%s)
if [[ -r /proc/stat ]]; then
  START_TIME_NS="$(date +%s%N)"
else
  START_TIME_NS="$((START_TIME * 1000000000))"
fi
while true; do
  if [[ -r /proc/stat ]]; then
    SAMPLE_TIME_NS="$(date +%s%N)"
  else
    SAMPLE_TIME_NS="$(( $(date +%s) * 1000000000 ))"
  fi
  PIDS="$(get_target_pids)"
  if [[ -z "$PIDS" ]]; then
    if [[ -n "$PGID" ]]; then
        echo "Process group $PGID is empty. Stopping monitoring."
    else
        echo "Process tree for $LEADER_PID is empty. Stopping monitoring."
    fi
    break
  fi

  # k6 Metrics
  k6_metrics="$(get_k6_metrics)"
  # Use IFS and read to safely parse the comma-separated values.
  IFS=',' read -r VUS RPS P95_MS REQ_SUCCESS_RATE <<< "$k6_metrics"

  # CPU & RSS
  sum_cpu_rss "$PIDS" gateway
  CPU="$CPU_RESULT"
  RSS_KB="$RSS_RESULT"
  sum_cpu_rss "$SUBGRAPH_PIDS" subgraphs
  SUBGRAPH_CPU="$CPU_RESULT"
  SUBGRAPH_RSS_KB="$RSS_RESULT"
  sum_cpu_rss "$K6_PID" k6
  K6_CPU="$CPU_RESULT"
  K6_RSS_KB="$RSS_RESULT"

  # k6 time-series samples only apply while the test has active VUs.
  if [[ $VUS -gt 0 ]]; then
      NOW=$(date +%s)
      ELAPSED=$((NOW - START_TIME))
      echo "$ELAPSED,$VUS,$RPS,$P95_MS,$REQ_SUCCESS_RATE,$CPU,$RSS_KB" >> "$OUTPUT_FILE"
  fi
  COMBINED_CPU="$(awk -v g="$CPU" -v s="$SUBGRAPH_CPU" -v k="$K6_CPU" 'BEGIN { printf("%.2f", g+s+k) }')"
  COMBINED_RSS_KB=$((RSS_KB + SUBGRAPH_RSS_KB + K6_RSS_KB))
  RESOURCES_ELAPSED="$(awk -v now="$SAMPLE_TIME_NS" -v start="$START_TIME_NS" 'BEGIN { printf("%.3f", (now-start)/1000000000) }')"
  echo "$RESOURCES_ELAPSED,$CPU,$RSS_KB,$SUBGRAPH_CPU,$SUBGRAPH_RSS_KB,$K6_CPU,$K6_RSS_KB,$COMBINED_CPU,$COMBINED_RSS_KB" >> "$RESOURCES_FILE"

  sleep "$INTERVAL"
done
