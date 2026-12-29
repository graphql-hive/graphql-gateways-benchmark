## How to publish new results?

Run [federation-v1](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/federation-v1.workflow.yaml) on `main` and select `publish`. Leave the other inputs as they are. It takes about 5 hours.

If every test passes, this updates [the-guild.dev/graphql/hive/federation-gateway-performance](https://the-guild.dev/graphql/hive/federation-gateway-performance). Nothing is committed.

To look at the results first, don't select `publish`:

1. Open the preview of the website. The link is in the summary of the run.
2. Run [website](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/website.yaml) on `main`, with `run` set to the ID of the run: the number in its URL, also in its summary.

Runs with another runner, only some gateways or `quick` get a preview too, but can't be published. The same is true if a test failed: use `Re-run failed jobs` within 7 days, which only repeats the load tests or query planning, whichever failed. If you selected `publish`, that also publishes them.

If you start another run meanwhile, it waits. A third one replaces the one that waits.

## How to set up the machine?

The runner is an AMD Ryzen 9 9950X with Linux and the label `physical-benchmark-machine`. [`profiles/ryzen-9950x.env`](profiles/ryzen-9950x.env) says which CPUs k6, the subgraphs and the gateway get. The workflow installs Node, k6 and the gateways by itself.

1. Keep the CPUs at a constant speed, also after a reboot:

   ```bash
   sudo tee /etc/systemd/system/benchmark-cpu.service > /dev/null <<'EOF'
   [Unit]
   Description=Constant CPU speed for benchmarks

   [Service]
   Type=oneshot
   ExecStart=/bin/sh -c 'echo performance | tee /sys/devices/system/cpu/cpu*/cpufreq/scaling_governor && echo 0 > /sys/devices/system/cpu/cpufreq/boost'

   [Install]
   WantedBy=multi-user.target
   EOF
   sudo systemctl enable --now benchmark-cpu
   ```

   If it fails because there is no file `boost`, turn off Core Performance Boost in the BIOS.

2. Run nothing else on it, no other runner either.
3. Run [federation-v1](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/federation-v1.workflow.yaml) with `quick` selected. It takes 20 to 40 minutes. The log of the "benchmark" step starts with a check of the machine: fix its warnings.

This repository is public, and a pull request can change the workflows, so it could run its own code on this machine. Under Settings > Actions > General, require approval for all external contributors, and don't approve a run before you read what the pull request changes.

## How to deploy a change to the website?

Merge it to `main` and run [website](https://github.com/graphql-hive/graphql-gateways-benchmark/actions/workflows/website.yaml) there, without a `run`. It keeps the published results. On another branch, it deploys a preview to `<branch>.federation-gateway-benchmark.pages.dev` instead.

## Where are the results?

The published ones are at [results.json](https://federation-gateway-benchmark.pages.dev/results.json), with the history of earlier runs. There is no other copy, but every old deployment in Cloudflare has the file as it was then. All files of a run are in its artifacts for 90 days.
