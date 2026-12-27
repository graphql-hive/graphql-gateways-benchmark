#!/usr/bin/env bash
set -Eeuo pipefail

# Apollo Router v3 development branch, built from source because it has no
# downloadable release: https://github.com/apollographql/router/tree/dev-v3.x
# Keep the commit in sync between apollo-router-v3 and apollo-router-v3-incremental.
COMMIT="565184b0e804314e5c6a79931da9935f00927b57"
../../scripts/install-apollo-router-from-source.sh "$COMMIT"

# Shown in the reports. Not a release, so name the branch and the commit.
echo "dev-v3.x@${COMMIT:0:7}" > version.txt
