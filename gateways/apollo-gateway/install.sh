#!/usr/bin/env bash
set -Eeuo pipefail

# Dependencies are installed by the root `npm install`, via npm workspaces.

# Shown in the reports.
node -p "require('./package.json').dependencies['@apollo/gateway']" > version.txt
