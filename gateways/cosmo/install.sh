#!/usr/bin/env bash
set -Eeuo pipefail

# https://github.com/wundergraph/cosmo/releases
VERSION="0.389.0"

os="$(uname -s | tr '[:upper:]' '[:lower:]')"
case "$(uname -m)" in
  arm64 | aarch64) arch=arm64 ;;
  *) arch=amd64 ;;
esac
url="https://github.com/wundergraph/cosmo/releases/download/router@$VERSION/router-router@$VERSION-$os-$arch.tar.gz"

echo "Downloading $url ..."
dir="$(mktemp -d)"
trap 'rm -rf "$dir"' EXIT
curl -fsSL "$url" -o "$dir/router.tar.gz"
tar xzf "$dir/router.tar.gz" -C "$dir"
mv "$dir/router" cosmo

# Shown in the reports.
echo "$VERSION" > version.txt
