#!/usr/bin/env bash
set -Eeuo pipefail

# Prefer the SDK that install.sh installed locally (if any).
if [ -x "$(pwd)/.dotnet/dotnet" ]; then
  export DOTNET_ROOT="$(pwd)/.dotnet"
fi

export ASPNETCORE_ENVIRONMENT=Production
export ASPNETCORE_URLS=http://0.0.0.0:4000
# See UseSockets in Program.cs. Fusion only stays on a socket's thread if there
# are at least two of these threads per CPU.
export DOTNET_SYSTEM_NET_SOCKETS_INLINE_COMPLETIONS=1
CPUS="$(nproc 2>/dev/null || sysctl -n hw.logicalcpu)"
export DOTNET_SYSTEM_NET_SOCKETS_THREAD_COUNT=$((2 * CPUS))

exec ./out/Gateway > ./gateway_log.txt 2>&1
