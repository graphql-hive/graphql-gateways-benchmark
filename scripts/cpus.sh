#!/usr/bin/env bash
# Decides which logical CPUs k6, the subgraphs and the gateway get. Sourced by
# test.sh and doctor.sh, which set SCRIPT_DIR to the root of the repository.
#
# Reads BENCH_PROFILE and the settings listed in the README ("CPUs per role").
# Sets HAS_TASKSET, CORES, CORE_KEYS (one per physical core), LOAD_CPUSET,
# SUBGRAPHS_CPUSET and GATEWAY_CPUSET.

get_logical_cores() {
  if command -v nproc >/dev/null 2>&1; then
    nproc                    # respects cgroups/cpuset if applicable
  elif [[ "$(uname -s)" == "Darwin" ]]; then
    sysctl -n hw.logicalcpu
  else
    grep -c ^processor /proc/cpuinfo 2>/dev/null || echo 1
  fi
}

# The CPUs in a list like "0,2-3", one per line.
expand_cpus() {
  local part
  for part in ${1//,/ }; do
    seq "${part%-*}" "${part#*-}"
  done
}

# Joins its arguments with commas.
join() {
  local IFS=,
  echo "$*"
}

HAS_TASKSET=false
if command -v taskset >/dev/null; then
  HAS_TASKSET=true
fi

if [[ -n "${BENCH_PROFILE:-}" ]]; then
  PROFILE_FILE="$SCRIPT_DIR/profiles/$BENCH_PROFILE.env"
  if [[ ! -f "$PROFILE_FILE" ]]; then
    echo "Error: '$PROFILE_FILE' not found. Profiles: $(cd "$SCRIPT_DIR/profiles" && ls | sed 's/\.env$//' | xargs)" >&2
    exit 1
  fi
  while IFS='=' read -r name value; do
    case "$name" in
      '' | '#'*) ;;
      LOAD_CPUSET | SUBGRAPHS_CPUSET | GATEWAY_CPUSET | CPU_LIMIT | \
      LOAD_CORE_COUNT | SUBGRAPHS_CORE_COUNT | GATEWAY_CORE_COUNT | GATEWAY_LOGICAL_CPUS | \
      BENCH_RATE | COOLDOWN_CELSIUS)
        [[ -n "${!name:-}" ]] || printf -v "$name" '%s' "$value"
        ;;
      *) echo "Error: unknown setting '$name' in '$PROFILE_FILE'." >&2; exit 1 ;;
    esac
  done < "$PROFILE_FILE"
fi

CORES="$(get_logical_cores)"

# The CPUs this script may use. All of them, if the system doesn't tell.
cpu_list=""
if $HAS_TASKSET; then
  cpu_list="$(taskset -pc "$$" 2>/dev/null | sed 's/.*: //')"
fi
if [[ -z "$cpu_list" && -r /proc/self/status ]]; then
  cpu_list="$(sed -n 's/^Cpus_allowed_list:[[:space:]]*//p' /proc/self/status)"
fi
AVAILABLE_CPUS=($(expand_cpus "${cpu_list:-0-$((CORES - 1))}"))
if [[ -n "${CPU_LIMIT:-}" ]]; then
  AVAILABLE_CPUS=("${AVAILABLE_CPUS[@]:0:CPU_LIMIT}")
fi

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

if ((${#CORE_KEYS[@]} < 3 && ${#AVAILABLE_CPUS[@]} >= 3)); then
  # With too few physical cores to reserve one whole core per role, allocate
  # disjoint logical CPUs instead. This preserves a 2-CPU gateway on a
  # four-logical-CPU runner, though SMT siblings may still contend physically.
  echo "WARN: Fewer than three physical cores are available; roles will use disjoint logical CPUs and may share SMT cores." >&2
  default_load="${AVAILABLE_CPUS[0]}"
  default_subgraphs="${AVAILABLE_CPUS[1]}"
  default_gateway="$(join "${AVAILABLE_CPUS[@]:2}")"
elif ((${#CORE_KEYS[@]} >= 3)); then
  default_load="${CORE_CPU_LISTS[0]}"
  default_subgraphs="${CORE_CPU_LISTS[1]}"
  default_gateway="$(join "${CORE_CPU_LISTS[@]:2}")"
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
    requested=$((load_core_count + subgraphs_core_count + gateway_core_count))
    gateway_limit=""
    if ((${#CORE_KEYS[@]} >= requested)); then
      units=("${CORE_CPU_LISTS[@]}")
      gateway_limit="${GATEWAY_LOGICAL_CPUS:-}"
    else
      # Ordered by physical core, so that the last role is the least likely to
      # share its core with another one.
      units=(${CORE_CPU_LISTS[*]//,/ })
    fi
    if ((${#units[@]} < requested)); then
      echo "WARN: Not enough CPUs for requested role allocation; using automatic allocation." >&2
    else
      if ((${#CORE_KEYS[@]} < requested)); then
        echo "WARN: Requested role core groups are unavailable; assigning disjoint logical CPUs instead." >&2
      fi
      default_load="$(join "${units[@]:0:load_core_count}")"
      default_subgraphs="$(join "${units[@]:load_core_count:subgraphs_core_count}")"
      default_gateway="$(join "${units[@]:load_core_count+subgraphs_core_count:gateway_core_count}")"
      if [[ "$gateway_limit" =~ ^[1-9][0-9]*$ ]]; then
        default_gateway="$(cut -d, -f"1-$gateway_limit" <<< "$default_gateway")"
      fi
    fi
  else
    echo "WARN: LOAD_CORE_COUNT, SUBGRAPHS_CORE_COUNT, and GATEWAY_CORE_COUNT must be positive integers." >&2
  fi
fi

LOAD_CPUSET="${LOAD_CPUSET:-$default_load}"
SUBGRAPHS_CPUSET="${SUBGRAPHS_CPUSET:-$default_subgraphs}"
GATEWAY_CPUSET="${GATEWAY_CPUSET:-$default_gateway}"
