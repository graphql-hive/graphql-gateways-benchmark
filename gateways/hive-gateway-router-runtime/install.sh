#!/usr/bin/env bash
set -Eeuo pipefail

# https://github.com/graphql-hive/gateway/releases
#
# Dependencies are installed by the root `npm install` via npm workspaces;
# running `npm i` here would only re-trigger the root `postinstall` and race
# with Puppeteer's bundled Chrome installer.

# Shown in the reports.
node -p "const d = require('./package.json').dependencies; d['@graphql-hive/gateway'] + ' (router-runtime ' + d['@graphql-hive/router-runtime'] + ')'" > version.txt
