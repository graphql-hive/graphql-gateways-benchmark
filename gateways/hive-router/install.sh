#!/usr/bin/env bash
set -Eeuo pipefail

# https://github.com/graphql-hive/router/releases
VERSION="v0.6.2"
curl -fsSL https://raw.githubusercontent.com/graphql-hive/router/main/install.sh | sh -s "$VERSION"

# Shown in the reports.
echo "$VERSION" > version.txt
