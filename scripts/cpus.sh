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
      # Ordered by physical core, so that the last role is the least likely to
      # share its core with another one.
      IFS=' ' read -ra cpus_by_core <<< "${CORE_CPU_LISTS[*]//,/ }"
      cpu_index=0
      for ((i = 0; i < load_core_count; i++)); do
        default_load+="${default_load:+,}${cpus_by_core[$cpu_index]}"
        cpu_index=$((cpu_index + 1))
      done
      for ((i = 0; i < subgraphs_core_count; i++)); do
        default_subgraphs+="${default_subgraphs:+,}${cpus_by_core[$cpu_index]}"
        cpu_index=$((cpu_index + 1))
      done
      for ((i = 0; i < gateway_core_count; i++)); do
        default_gateway+="${default_gateway:+,}${cpus_by_core[$cpu_index]}"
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
