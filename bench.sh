#!/usr/bin/env bash
set -Eeuo pipefail

# Runs the benchmark the way the published results are made: every scenario, one
# after the other, with one warmup and five measured runs per gateway.
#
# Usage: ./bench.sh [gateway]...      (default: all gateways)
# Optional env:
#   BENCH_MODES="constant rate delay stress"   # see test.sh; also planning, planning-large
#   BENCH_QUICK=1   # a few seconds per scenario, to check that everything works;
#                   # writes to results-quick/, to keep the real results
#   and the settings of test.sh
#
# Results are in results/<mode>/<gateway>/, and stay there until the same test
# runs again. Print all of them with `cargo run -p toolkit summary`.

cd "$(dirname "${BASH_SOURCE[0]}")"
if (($# == 0)); then
  set -- $(ls gateways)
fi
for gateway in "$@"; do
  [[ -d "gateways/$gateway" ]] || { echo "Error: there is no gateway '$gateway'. Gateways: $(ls gateways | xargs)" >&2; exit 1; }
done

RESULTS="results"
if [[ -n "${BENCH_QUICK:-}" ]]; then
  RESULTS="results-quick"
  export WARMUP_SECONDS="${WARMUP_SECONDS:-5}" MEASURE_SECONDS="${MEASURE_SECONDS:-10}"
  export BENCH_RUNS="${BENCH_RUNS:-1}" COOLDOWN_SECONDS="${COOLDOWN_SECONDS:-0}"
  export PLANNING_ITERATIONS="${PLANNING_ITERATIONS:-5}"
  export PLANNING_WARMUP_ITERATIONS="${PLANNING_WARMUP_ITERATIONS:-2}"
fi
export WARMUP_SECONDS="${WARMUP_SECONDS:-60}" MEASURE_SECONDS="${MEASURE_SECONDS:-60}"
export BENCH_RUNS="${BENCH_RUNS:-5}" COOLDOWN_SECONDS="${COOLDOWN_SECONDS:-30}"
export RESULTS_DIR="$PWD/$RESULTS"
read -ra MODES <<< "${BENCH_MODES:-constant rate delay stress}"

source scripts/cooldown.sh
./scripts/doctor.sh
echo

if [[ -z "${SKIP_BUILD:-}" ]]; then
  echo "Building subgraphs and toolkit ..."
  cargo build --release -p subgraphs -p toolkit
fi

# install.sh writes version.txt last. Older than its sources means that the
# gateway was updated since.
is_installed() {
  local source
  for source in install.sh package.json Gateway.csproj Program.cs; do
    source="gateways/$1/$source"
    if [[ -f "$source" && ! "gateways/$1/version.txt" -nt "$source" ]]; then
      return 1
    fi
  done
}

# A gateway that can't be installed must not cost the results of the others.
FAILED=()
INSTALLED=()
for gateway in "$@"; do
  if is_installed "$gateway" || ./scripts/install.sh "$gateway"; then
    INSTALLED+=("$gateway")
  else
    FAILED+=("install/$gateway")
  fi
done
if ((${#INSTALLED[@]} == 0)); then
  echo "Error: no gateway could be installed." >&2
  exit 1
fi
set -- "${INSTALLED[@]}"
export SKIP_BUILD=1

if [[ -n "${BENCH_QUICK:-}" ]]; then
  # Otherwise the smoke check would also expect the modes of the last quick run.
  rm -rf "$RESULTS"
fi

TESTS=()
load_tests=0
for mode in "${MODES[@]}"; do
  for gateway in "$@"; do
    # See test.sh.
    [[ "$mode/$gateway" == "planning-large/hotchocolate" ]] && continue
    TESTS+=("$mode/$gateway")
    [[ "$mode" == planning* ]] || load_tests=$((load_tests + 1))
  done
done
# Starting, stopping and evaluating a test takes a few seconds more.
minutes=$((load_tests * (WARMUP_SECONDS + BENCH_RUNS * (MEASURE_SECONDS + 4) + 10) / 60 + 1))
cooldown=""
if ((COOLDOWN_SECONDS > 0)) && [[ -n "$(cpu_temperature)" ]]; then
  waits=$((load_tests * BENCH_RUNS + ${#TESTS[@]} - load_tests))
  cooldown=" Letting the CPU cool down takes up to $((waits * COOLDOWN_SECONDS / 60 + 1)) minutes more."
fi
echo "${#TESTS[@]} test(s). The load tests take about $minutes minutes.$cooldown"

for i in "${!TESTS[@]}"; do
  test="${TESTS[$i]}"
  mode="${test%%/*}"
  log="$RESULTS/$test.log"
  mkdir -p "$RESULTS/$mode"
  printf '[%d/%d] %-15s %-30s ' $((i + 1)) ${#TESTS[@]} "$mode" "${test#*/}"
  started=$SECONDS
  if ./test.sh "${test#*/}" "$mode" > "$log" 2>&1; then
    result="done"
  else
    result="FAILED, see $log"
    FAILED+=("$test")
  fi
  echo "$(((SECONDS - started) / 60))m $(((SECONDS - started) % 60))s  $result"
done

echo
if [[ -n "${BENCH_QUICK:-}" ]]; then
  ./target/release/toolkit smoke "$RESULTS" "$@" || FAILED+=("smoke")
else
  ./target/release/toolkit summary "$RESULTS" "${MODES[@]}" || true
fi
for test in ${FAILED[@]+"${FAILED[@]}"}; do
  echo
  if [[ "$test" == install/* ]]; then
    echo "== ${test#*/} was left out, because its installation failed. See above."
  fi
  [[ -f "$RESULTS/$test.log" ]] || continue
  echo "== $test failed. The end of $RESULTS/$test.log:"
  tail -n 40 "$RESULTS/$test.log"
done
((${#FAILED[@]} == 0))
