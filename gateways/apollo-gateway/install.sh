#!/usr/bin/env bash
set -Eeuo pipefail

# Dependencies are installed by the root `npm install` via npm workspaces;
# running `npm i` here would only re-trigger the root `postinstall` and race
# with Puppeteer's bundled Chrome installer.

# Shown in the reports.
node -p "require('./package.json').dependencies['@apollo/gateway']" > version.txt
