#!/usr/bin/env bash
set -Eeuo pipefail

# Builds Apollo Router from source at a pinned commit and copies the binary to
# `./router` in the current directory.
#
# Usage: install-apollo-router-from-source.sh <commit-sha>
#
# Used for branches that have no downloadable release (e.g. `dev-v3.x`).
# The checkout and its build cache live in `target/apollo-router-src`, so the
# gateways that share a commit only compile it once.
#
# When SKIP_BUILD=1 and `target/release/apollo-router-v3` exists (as in CI,
# where `build.template.yaml` builds it once), that binary is copied instead.

COMMIT="${1:?Usage: $0 <commit-sha>}"
PROTOC_VERSION="37.1"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_DIR="${APOLLO_ROUTER_SRC_DIR:-$SCRIPT_DIR/../target/apollo-router-src}"
OUT="$(pwd)/router"
PREBUILT="$SCRIPT_DIR/../target/release/apollo-router-v3"

if [[ -n "${SKIP_BUILD:-}" && -x "$PREBUILT" ]]; then
  cp "$PREBUILT" "$OUT"
  echo "Installed prebuilt $("$OUT" --version) to $OUT"
  exit 0
fi

mkdir -p "$SRC_DIR"
cd "$SRC_DIR"

if [[ ! -e .git ]]; then
  git init -q .
  git remote add origin https://github.com/apollographql/router.git
fi

if [[ "$(git rev-parse -q --verify HEAD 2>/dev/null || true)" != "$COMMIT" ]]; then
  echo "Fetching apollographql/router@$COMMIT ..."
  git fetch -q --depth 1 origin "$COMMIT"
  git checkout -q --detach FETCH_HEAD
fi

# The router's build script compiles protobuf definitions and needs `protoc`.
if [[ -z "${PROTOC:-}" ]] && ! command -v protoc >/dev/null; then
  case "$(uname -ms)" in
    'Darwin arm64') protoc_target=osx-aarch_64 ;;
    'Darwin x86_64') protoc_target=osx-x86_64 ;;
    'Linux aarch64' | 'Linux arm64') protoc_target=linux-aarch_64 ;;
    *) protoc_target=linux-x86_64 ;;
  esac
  protoc_dir="$SRC_DIR/target/protoc-$PROTOC_VERSION"
  if [[ ! -x "$protoc_dir/bin/protoc" ]]; then
    echo "Downloading protoc $PROTOC_VERSION ..."
    mkdir -p "$protoc_dir"
    curl -sSfL -o "$protoc_dir/protoc.zip" \
      "https://github.com/protocolbuffers/protobuf/releases/download/v$PROTOC_VERSION/protoc-$PROTOC_VERSION-$protoc_target.zip"
    unzip -q -o "$protoc_dir/protoc.zip" -d "$protoc_dir"
  fi
  export PROTOC="$protoc_dir/bin/protoc"
fi

echo "Building Apollo Router ($COMMIT) ..."
# The router pins its toolchain in rust-toolchain.toml. Select it explicitly,
# because a `rustup override` on this repository (which CI sets) would
# otherwise take precedence over that file.
toolchain="$(sed -n 's/^channel *= *"\(.*\)"/\1/p' rust-toolchain.toml)"
if [[ -n "$toolchain" ]] && command -v rustup >/dev/null; then
  rustup toolchain install "$toolchain" --profile minimal --no-self-update
  export RUSTUP_TOOLCHAIN="$toolchain"
fi
cargo build --release --locked -p apollo-router --bin router

cp target/release/router "$OUT"
echo "Installed $("$OUT" --version) to $OUT"
