## How to publish new results?

1. Run [federation-v1](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/federation-v1.workflow.yaml) on `main`. Leave `runner` and `gateways` as they are. It takes about 5 hours.
2. Open the preview of the website. The link is in the summary of the run.
3. Run [website](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/website.yaml) on `main`, with `run` set to the ID of the run: the number in its URL, also in its summary. The first time, also select `fresh`.

This updates [the-guild.dev/graphql/hive/federation-gateway-performance](https://the-guild.dev/graphql/hive/federation-gateway-performance). Nothing is committed.

Runs with another runner or only some gateways get a preview too, but can't be published. The same is true if a test failed: use `Re-run failed jobs` within 7 days, which only repeats the load tests or query planning, whichever failed.

If you start another run meanwhile, it waits. A third one replaces the one that waits.

## How to deploy a change to the website?

Merge it to `main` and run [website](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/website.yaml) there, without a `run`. It keeps the published results. On another branch, it deploys a preview to `<branch>.federation-gateway-benchmark.pages.dev` instead.

## Where are the results?

The published ones are at [results.json](https://federation-gateway-benchmark.pages.dev/results.json), with the history of earlier runs. There is no other copy, but every old deployment in Cloudflare has the file as it was then. All files of a run are in its artifacts for 90 days.
