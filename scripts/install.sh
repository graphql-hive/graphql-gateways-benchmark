#!/usr/bin/env bash
set -Eeuo pipefail

# Installs the given gateways, or all of them.
# Usage: ./scripts/install.sh [gateway]...
#   SKIP_NPM_INSTALL=1   # the npm packages are already installed

cd "$(dirname "${BASH_SOURCE[0]}")/.."
if (($# == 0)); then
  set -- $(ls gateways)
fi

# The Node gateways are npm workspaces, so one install at the root covers all.
for gateway in "$@"; do
  [[ -d "gateways/$gateway" ]] || { echo "Error: there is no gateway '$gateway'. Gateways: $(ls gateways | xargs)" >&2; exit 1; }
  if [[ -f "gateways/$gateway/package.json" && -z "${SKIP_NPM_INSTALL:-}" ]]; then
    npm install
    SKIP_NPM_INSTALL=1
  fi
done

for gateway in "$@"; do
  echo "Installing $gateway ..."
  # Again if it fails, because a failed download would cost all results of this
  # gateway.
  (cd "gateways/$gateway" && ./install.sh) || {
    echo "Installing $gateway failed. Trying again ..." >&2
    sleep 5
    (cd "gateways/$gateway" && ./install.sh)
  }
done
