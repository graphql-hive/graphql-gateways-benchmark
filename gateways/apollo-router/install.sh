#!/usr/bin/env bash
set -Eeuo pipefail

# https://github.com/apollographql/router/releases
VERSION="v2.19.2"
curl -fsSL "https://router.apollo.dev/download/nix/$VERSION" | sh

# Shown in the reports.
echo "$VERSION" > version.txt
