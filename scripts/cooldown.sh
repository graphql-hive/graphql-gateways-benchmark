#!/usr/bin/env bash
# Lets the CPU cool down before a measured run. A hot CPU is slower, so without
# this, a result would depend on what ran before it. Sourced by bench.sh, test.sh
# and doctor.sh.

COOLDOWN_SECONDS="${COOLDOWN_SECONDS:-0}"
COOLDOWN_CELSIUS="${COOLDOWN_CELSIUS:-50}"
for name in COOLDOWN_SECONDS COOLDOWN_CELSIUS; do
  if ! [[ "${!name}" =~ ^[0-9]+$ ]]; then
    echo "Error: $name must be a whole number (got '${!name}')." >&2
    exit 1
  fi
done
# Only the tests of this script need another one.
SYSFS="${SYSFS:-/sys}"

# The hottest sensor of the CPU, in °C. Prints nothing if there is none, as on
# macOS and in virtual machines.
cpu_temperature() {
  local hwmon
  for hwmon in "$SYSFS"/class/hwmon/hwmon*; do
    case "$(cat "$hwmon/name" 2>/dev/null || true)" in
      coretemp | k10temp | zenpower | cpu_thermal)
        cat "$hwmon"/temp*_input 2>/dev/null || true
        ;;
    esac
  done | awk '$1 > max { max = $1 } END { if (max) printf "%d\n", max / 1000 }'
}

# Waits until the CPU is at COOLDOWN_CELSIUS, but at most COOLDOWN_SECONDS.
cool_down() {
  local started=$SECONDS celsius
  ((COOLDOWN_SECONDS > 0)) || return 0
  celsius="$(cpu_temperature)"
  if [[ -z "$celsius" ]]; then
    echo "No cooldown: this machine doesn't show the CPU's temperature."
    return 0
  fi
  while ((${celsius:-0} > COOLDOWN_CELSIUS && SECONDS - started < COOLDOWN_SECONDS)); do
    sleep 1
    celsius="$(cpu_temperature)"
  done
  if ((${celsius:-0} > COOLDOWN_CELSIUS)); then
    echo "WARN: the CPU is still at $celsius °C after a cooldown of $((SECONDS - started)) s, not at $COOLDOWN_CELSIUS °C." >&2
  else
    echo "The CPU is at $celsius °C after a cooldown of $((SECONDS - started)) s."
  fi
}
