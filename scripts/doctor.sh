#!/usr/bin/env bash
set -Eeuo pipefail

# Checks that this machine can run the benchmark, and how much the results will
# say. Exits with 1 if something is missing. Usage: ./scripts/doctor.sh

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PROBLEMS=0
WARNINGS=0
ok() { echo "  ok    $*"; }
warn() { echo "  WARN  $*"; WARNINGS=$((WARNINGS + 1)); }
fail() { echo "  FAIL  $*"; PROBLEMS=$((PROBLEMS + 1)); }

echo "Tools"
if command -v cargo >/dev/null || [[ -n "${SKIP_BUILD:-}" ]]; then
  ok "cargo"
else
  fail "cargo not found. Install Rust: https://rustup.rs"
fi
command -v curl >/dev/null && ok "curl" || fail "curl not found"
K6_VERSION="$(cat "$SCRIPT_DIR/.k6-version")"
if ! command -v k6 >/dev/null; then
  fail "k6 not found. Install v$K6_VERSION: https://github.com/grafana/k6/releases/tag/v$K6_VERSION"
elif [[ "$(k6 version)" == "k6 v$K6_VERSION "* ]]; then
  ok "k6 v$K6_VERSION"
else
  warn "$(k6 version | cut -d' ' -f1,2) is installed, but the published results use v$K6_VERSION"
fi
if command -v node >/dev/null; then
  ok "node $(node --version)"
else
  warn "node not found. apollo-gateway, hive-gateway, hive-gateway-router-runtime and hotchocolate need it"
fi

echo "Ports"
for port in 4000 4200 6565; do
  if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
    fail "something already listens on port $port"
  else
    ok "$port is free"
  fi
done

echo "CPUs"
source "$SCRIPT_DIR/scripts/cpus.sh"
source "$SCRIPT_DIR/scripts/cooldown.sh"
if [[ "$(uname -s)" != "Linux" ]]; then
  warn "macOS can't give each role its own CPUs, so the results are NOT COMPARABLE. Use Linux to compare gateways"
elif ! $HAS_TASKSET || ! command -v setsid >/dev/null || ! command -v lscpu >/dev/null; then
  fail "taskset, setsid or lscpu not found. Install util-linux"
else
  ok "k6: $LOAD_CPUSET, subgraphs: $SUBGRAPHS_CPUSET, gateway: $GATEWAY_CPUSET (${BENCH_PROFILE:+profile $BENCH_PROFILE, }${#CORE_KEYS[@]} physical cores)"
  # Which physical cores a list of CPUs is on.
  cores_of() {
    local cpu i
    for cpu in $(expand_cpus "$1"); do
      for i in "${!CORE_CPU_LISTS[@]}"; do
        [[ ",${CORE_CPU_LISTS[$i]}," == *",$cpu,"* ]] && echo "$i"
      done
    done | sort -u
  }
  for role in "k6 $LOAD_CPUSET" "the subgraphs $SUBGRAPHS_CPUSET"; do
    if [[ -n "$(comm -12 <(cores_of "$GATEWAY_CPUSET") <(cores_of "${role##* }"))" ]]; then
      warn "the gateway shares a physical core with ${role% *}, which slows it down"
    fi
  done
  governor="$(cat /sys/devices/system/cpu/cpu0/cpufreq/scaling_governor 2>/dev/null || true)"
  if [[ -n "$governor" && "$governor" != "performance" ]]; then
    warn "the CPU frequency governor is '$governor', so the CPUs' speed can change. Run: sudo cpupower frequency-set -g performance"
  fi
  # Intel's file means the opposite. Virtual machines have neither.
  boost_off=""
  if [[ -f "$SYSFS/devices/system/cpu/intel_pstate/no_turbo" ]]; then
    if [[ "$(cat "$SYSFS/devices/system/cpu/intel_pstate/no_turbo")" == 0 ]]; then
      boost_off="echo 1 | sudo tee /sys/devices/system/cpu/intel_pstate/no_turbo"
    fi
  elif [[ "$(cat "$SYSFS/devices/system/cpu/cpufreq/boost" 2>/dev/null)" == 1 ]]; then
    boost_off="echo 0 | sudo tee /sys/devices/system/cpu/cpufreq/boost"
  fi
  if [[ -n "$boost_off" ]]; then
    warn "CPU boost is on, so the CPUs' speed depends on how hot and how busy they are. Until the next reboot: $boost_off"
  fi
  celsius="$(cpu_temperature)"
  if [[ -z "$celsius" ]]; then
    # Virtual machines never have a sensor.
    if awk '/^flags/ { x86 = 1; if (/ hypervisor/) vm = 1 } END { exit !(x86 && !vm) }' /proc/cpuinfo; then
      warn "no CPU temperature sensor found, so there is no cooldown between the runs. Try: sudo modprobe coretemp (Intel) or sudo modprobe k10temp (AMD)"
    fi
  elif ((celsius > COOLDOWN_CELSIUS)); then
    warn "the CPU is at $celsius °C, and the cooldown waits for $COOLDOWN_CELSIUS °C. If it is never cooler than this, set COOLDOWN_CELSIUS higher"
  else
    ok "the CPU is at $celsius °C"
  fi
fi
load="$(uptime | sed 's/.*load average[s]*: *//; s/[, ].*//')"
if awk -v load="$load" -v cpus="$CORES" 'BEGIN { exit !(load > cpus / 4) }'; then
  warn "the machine is busy: load average $load on $CORES CPUs. Stop other programs first"
else
  ok "the machine is idle enough (load average $load on $CORES CPUs)"
fi

echo
if ((PROBLEMS > 0)); then
  echo "$PROBLEMS problem(s) to fix first."
  exit 1
fi
echo "Ready to run the benchmark, with $WARNINGS warning(s)."
