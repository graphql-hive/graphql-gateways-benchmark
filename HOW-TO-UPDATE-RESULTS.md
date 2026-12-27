## How to update the results?

Because of the limitations, GitHub Actions cannot push directly to `main`.
So first let's create a new branch from `main`, `update-results`. So that the Action can push the updated results to that branch.

```bash
git checkout main
git pull origin main
git checkout -b update-results
```

Then push it to the remote:

```bash
git push -u origin update-results
```

Then go to [federation-v1 Action](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/federation-v1.workflow.yaml) and click `Run workflow`, select the `update-results` branch and run it.

Leave `runner` and `gateways` as they are. The workflow runs all gateways one after the other on `benchmark-runner-1`, which takes about 5 hours: 4 for the load tests and 1 for query planning. If you start another run meanwhile, it waits. A third one replaces the one that waits.

The workflow commits a `<mode>_result.md` per scenario and the website's `*-data.csv`, first for the load tests and later for query planning. If a test of one of these two parts fails, that part is not committed, so check that both commits are there. If you chose another runner or some of the gateways, nothing is committed. In any case, the report is in the summary of the workflow run, and all files are in its artifacts.

After the workflow is done, create a Pull Request from `update-results` to `main` and merge it.

> The pull request runs the benchmark again, on GitHub's own runners and with fewer and shorter runs, and comments the results. Expect other numbers there, and keep the committed ones.

## How to deploy the updated website?

After merging the updated results to `main`, you can deploy the updated website by running [website Action](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/website.yaml) on `main` branch. Go to that action, click `Run workflow`, select the `main` branch and run it. This will update the website at [the-guild.dev/graphql/hive/federation-gateway-performance](http://the-guild.dev/graphql/hive/federation-gateway-performance).

> The steps above will only update the numbers in the website but it won't update the commentary or other texts in general.
> Make sure the content is up to date according the new results.