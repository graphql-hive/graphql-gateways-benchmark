# https://github.com/graphql-hive/gateway/releases
#
# Dependencies are installed by the root `npm install` via npm workspaces;
# running `npm i` here would only re-trigger the root `postinstall` and race
# with Puppeteer's bundled Chrome installer.
#
# The start script doesn't pass `--jit`: with Hive Gateway 3.0.2 it answers
# every operation after the first one with the first operation's response.
