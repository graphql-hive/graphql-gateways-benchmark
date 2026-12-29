#!/usr/bin/env bash
set -Eeuo pipefail

# A preview, because there is no stable v3 yet:
# https://github.com/apollographql/router/releases
# apollo-router-v3-incremental/install.sh is a link to this file, because only
# config.yaml differs between the two.
VERSION="v3.0.0-preview.1"
curl -fsSL "https://router.apollo.dev/download/nix/$VERSION" | sh

# Shown in the reports.
echo "$VERSION" > version.txt
