mod machine;
mod monitor;
mod usage;

use std::collections::{BTreeMap, HashMap};
use std::env;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sonic_rs::{JsonContainerTrait, JsonValueTrait};

use machine::Machine;
use usage::{Bottleneck, Usage};

#[derive(Serialize, Deserialize)]
struct Stats {
    mem_max: i64,
    cpu_max: f64,
    p99_9: f64,
    p95: f64,
    p90: f64,
    min: f64,
    max: f64,
    avg: f64,
    med: f64,
    count: i64,
    rps: f64,
    success_rate: f64,
    // Missing in files written before these were added.
    #[serde(default)]
    usage: Option<Usage>,
    #[serde(default)]
    bottleneck: Option<Bottleneck>,
}

/// Latency percentiles in ms. Every value is NaN (`null` in the stats file)
/// when a query had no successful samples.
#[derive(Serialize, Deserialize)]
struct Percentiles {
    #[serde(deserialize_with = "nan_if_null")]
    avg: f64,
    #[serde(deserialize_with = "nan_if_null")]
    min: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p50: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p75: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p90: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p95: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p99: f64,
    #[serde(deserialize_with = "nan_if_null")]
    p99_9: f64,
    #[serde(deserialize_with = "nan_if_null")]
    max: f64,
}

fn nan_if_null<'de, D: serde::Deserializer<'de>>(deserializer: D) -> Result<f64, D::Error> {
    Ok(Option::<f64>::deserialize(deserializer)?.unwrap_or(f64::NAN))
}

/// Formats a latency for the report tables.
fn ms(value: f64) -> String {
    if value.is_nan() {
        "n/a".to_string()
    } else {
        format!("{:.3}", value)
    }
}

/// Shape of the plan the gateway executed, observed from the subgraphs.
#[derive(Serialize, Deserialize, Clone, Copy)]
struct PlanShape {
    /// Subgraph requests sent.
    fetches: u64,
    /// Distinct subgraphs they went to.
    subgraphs: u64,
    /// Longest chain of fetches that had to wait for one another.
    depth: u64,
}

#[derive(Serialize, Deserialize)]
struct PlanningTierStats {
    tier: String,
    /// Paired (cold - warm) latency: time spent preparing a never-seen operation.
    overhead: Percentiles,
    cold: Percentiles,
    warm: Percentiles,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    plan: Option<PlanShape>,
}

#[derive(Serialize, Deserialize)]
struct PlanningStats {
    success_rate: f64,
    tiers: Vec<PlanningTierStats>,
}

fn main() {
    let args: Vec<String> = env::args().collect();

    if &args[1] == "report" {
        report(&args[2], args.get(3).map(|s| s.as_str()));
    } else if &args[1] == "monitor" {
        exit_on_error(monitor::run(&args[2..]));
    } else if &args[1] == "machine" {
        exit_on_error(machine::run(&args[2..]));
    } else if &args[1] == "usage" {
        usage::print(
            usage::read(Path::new(&args[2])).as_ref(),
            args.get(3)
                .and_then(|path| Machine::read(Path::new(path)))
                .as_ref(),
        );
    } else if &args[1] == "aggregate" {
        aggregate(&args[2]);
    } else if &args[1] == "summary" {
        summary();
    } else if &args[1] == "data" {
        data();
    } else if &args[1] == "planning-report" {
        planning_report(&args[2], PlanningScenario::from_arg(args.get(3)));
    } else if &args[1] == "planning-summary" {
        planning_summary(
            args.get(2).map(|s| s.as_str()).unwrap_or("gateways"),
            PlanningScenario::from_arg(args.get(3)),
        );
    } else {
        eprintln!("Usage: cargo run -p toolkit monitor --gateway-pgid <pgid> --subgraphs-pid <pid> --k6-pid <pid> --dir <run-dir> [--k6-api <host:port>] [--gateway-cpus <list>] [--subgraphs-cpus <list>] [--k6-cpus <list>]");
        eprintln!("Usage: cargo run -p toolkit machine <machine.json> [--gateway-cpus <list>] [--subgraphs-cpus <list>] [--k6-cpus <list>]");
        eprintln!("Usage: cargo run -p toolkit usage <run-dir> [machine.json]");
        eprintln!("Usage: cargo run -p toolkit report <run-dir> [machine.json]");
        eprintln!("Usage: cargo run -p toolkit aggregate <gateway-dir>");
        eprintln!("Usage: cargo run -p toolkit summary");
        eprintln!("Usage: cargo run -p toolkit data");
        eprintln!("Usage: cargo run -p toolkit planning-report <gateway-dir> [default|large]");
        eprintln!("Usage: cargo run -p toolkit planning-summary [dir] [default|large]");
    }
}

fn exit_on_error(result: Result<(), String>) {
    if let Err(error) = result {
        eprintln!("Error: {error}");
        std::process::exit(1);
    }
}

/// Parses "--name value" pairs.
fn parse_flags(args: &[String]) -> Result<HashMap<String, String>, String> {
    args.chunks(2)
        .map(|pair| match pair {
            [name, value] if name.starts_with("--") => {
                Ok((name[2..].to_string(), value.to_string()))
            }
            _ => Err(format!("expected --name value, got: {}", pair.join(" "))),
        })
        .collect()
}

/// The CPU sets of the gateway, the subgraphs and k6.
fn role_cpus(flags: &HashMap<String, String>) -> Result<[Vec<u32>; 3], String> {
    let cpus = |name: &str| flags.get(name).map_or(Ok(Vec::new()), |v| parse_cpu_list(v));
    Ok([
        cpus("gateway-cpus")?,
        cpus("subgraphs-cpus")?,
        cpus("k6-cpus")?,
    ])
}

/// Parses a CPU list as taskset takes it, like "0,2-3".
fn parse_cpu_list(list: &str) -> Result<Vec<u32>, String> {
    let cpu = |s: &str| {
        s.trim()
            .parse::<u32>()
            .map_err(|_| format!("not a CPU list: {list}"))
    };
    let mut cpus = Vec::new();
    for part in list.split(',').filter(|part| !part.trim().is_empty()) {
        match part.split_once('-') {
            Some((first, last)) => cpus.extend(cpu(first)?..=cpu(last)?),
            None => cpus.push(cpu(part)?),
        }
    }
    Ok(cpus)
}

/// Files of the median run that are copied to the gateway directory.
const RUN_FILES: [&str; 7] = [
    "data.csv",
    "resources.csv",
    "k6_summary.json",
    "k6_summary.txt",
    "stats.json",
    "error_responses.jsonl",
    "subgraph_cache.json",
];

/// One measured run, as listed in runs.json.
#[derive(Serialize, Deserialize, Clone)]
struct RunSummary {
    run: u32,
    rps: f64,
    p95: f64,
    p99_9: f64,
    cpu_max: f64,
    mem_max: i64,
    success_rate: f64,
    usage: Option<Usage>,
    bottleneck: Option<Bottleneck>,
}

/// All measured runs of one gateway (runs.json).
#[derive(Serialize, Deserialize)]
struct RunsReport {
    measured_runs: usize,
    median_run: u32,
    median_rps: f64,
    best_rps: f64,
    worst_rps: f64,
    /// Sample standard deviation of the per-run RPS, as a percentage of the median RPS.
    cv_pct: f64,
    /// Content of version.txt (written by install.sh), if present.
    version: Option<String>,
    runs: Vec<RunSummary>,
}

/// The benchmarked version, written to version.txt by the gateway's install.sh.
fn read_version(gateway_dir: &std::path::Path) -> Option<String> {
    std::fs::read_to_string(gateway_dir.join("version.txt"))
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
}

/// Reads runs/<n>/stats.json, picks the median run by RPS and copies its files
/// to the gateway directory, so everything that reads data.csv, k6_summary.*
/// or stats.json from there sees one real run. Writes the spread across all
/// runs to runs.json.
fn aggregate(gateway_dir: &str) {
    let gateway_dir = std::path::Path::new(gateway_dir);
    let runs_dir = gateway_dir.join("runs");
    let mut runs: Vec<RunSummary> = Vec::new();

    for entry in std::fs::read_dir(&runs_dir)
        .unwrap_or_else(|_| panic!("Unable to read {}", runs_dir.display()))
        .flatten()
    {
        let Ok(run) = entry.file_name().to_string_lossy().parse::<u32>() else {
            continue;
        };
        let Ok(stats) = std::fs::read_to_string(entry.path().join("stats.json")) else {
            eprintln!("WARN: run {} has no stats.json, skipping it", run);
            continue;
        };
        let stats: Stats = sonic_rs::from_str(&stats).unwrap();
        runs.push(RunSummary {
            run,
            rps: stats.rps,
            p95: stats.p95,
            p99_9: stats.p99_9,
            cpu_max: stats.cpu_max,
            mem_max: stats.mem_max,
            success_rate: stats.success_rate,
            usage: stats.usage,
            bottleneck: stats.bottleneck,
        });
    }
    if runs.is_empty() {
        eprintln!("No measured runs found in {}", runs_dir.display());
        std::process::exit(1);
    }
    runs.sort_by_key(|r| r.run);

    // With an even number of runs there is no middle one; take the upper of the
    // two so the reported numbers still come from a run that happened.
    let mut by_rps: Vec<&RunSummary> = runs.iter().collect();
    by_rps.sort_by(|a, b| a.rps.total_cmp(&b.rps));
    let median = by_rps[by_rps.len() / 2].clone();
    let worst_rps = by_rps[0].rps;
    let best_rps = by_rps[by_rps.len() - 1].rps;

    let cv_pct = if runs.len() > 1 && median.rps > 0.0 {
        let n = runs.len() as f64;
        let mean = runs.iter().map(|r| r.rps).sum::<f64>() / n;
        let variance = runs.iter().map(|r| (r.rps - mean).powi(2)).sum::<f64>() / (n - 1.0);
        variance.sqrt() / median.rps * 100.0
    } else {
        0.0
    };

    let version = read_version(gateway_dir);

    for file in RUN_FILES {
        let from = runs_dir.join(median.run.to_string()).join(file);
        let to = gateway_dir.join(file);
        if from.exists() {
            std::fs::copy(&from, &to).unwrap_or_else(|_| {
                panic!("Unable to copy {} to {}", from.display(), to.display())
            });
        } else {
            // Never leave a file of an earlier test next to this run's files.
            let _ = std::fs::remove_file(&to);
        }
    }

    println!("| Run | RPS | P95 (ms) | P99.9 (ms) | Gateway CPU (max %) | Gateway MEM (max MB) | Success Rate (%) | Limited by |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- |");
    for r in &runs {
        println!(
            "| {} | {:.2} | {:.2} | {:.2} | {:.2} | {} | {:.2} | {} |",
            r.run,
            r.rps,
            r.p95,
            r.p99_9,
            r.cpu_max,
            r.mem_max,
            r.success_rate * 100.0,
            limited_by(&r.bottleneck)
        );
    }
    println!();
    println!(
        "Median run: {} ({:.2} RPS). Best {:.2}, worst {:.2}, CV {:.1}%. Version: {}",
        median.run,
        median.rps,
        best_rps,
        worst_rps,
        cv_pct,
        version.as_deref().unwrap_or("unknown")
    );
    if let Some(bottleneck) = &median.bottleneck {
        bottleneck.print();
    }

    let report = RunsReport {
        measured_runs: runs.len(),
        median_run: median.run,
        median_rps: median.rps,
        best_rps,
        worst_rps,
        cv_pct,
        version,
        runs,
    };
    std::fs::write(
        gateway_dir.join("runs.json"),
        sonic_rs::to_string_pretty(&report).unwrap(),
    )
    .expect("Unable to write runs.json");
}

fn limited_by(bottleneck: &Option<Bottleneck>) -> &'static str {
    bottleneck.as_ref().map_or("-", |b| b.limited_by.name())
}

fn data() {
    // collect gateways/*/data.csv
    let gateways = std::fs::read_dir("gateways").unwrap();

    let mut buffer = String::new();
    let mut wrote_header = false;

    for gateway in gateways {
        if let Ok(gateway) = gateway {
            if !gateway.metadata().unwrap().is_dir() {
                continue;
            }

            let gateway_name = gateway.file_name().into_string().unwrap();
            let csv = std::fs::read_to_string(&format!("{}/data.csv", gateway.path().display()));
            if csv.is_err() {
                continue;
            }
            let csv: String = csv.unwrap();
            let lines = csv.lines();
            for (index, line) in lines.enumerate() {
                if index == 0 {
                    if !wrote_header {
                        buffer.push_str("Gateway,");
                        buffer.push_str(line);
                        buffer.push_str("\n");
                        wrote_header = true;
                    }
                } else {
                    buffer.push_str(&gateway_name);
                    buffer.push_str(",");
                    buffer.push_str(line);
                    buffer.push_str("\n");
                }
            }
        }
    }

    std::fs::write("data.csv", buffer).unwrap();
}

fn summary() {
    // collect gateways/*/stats.json
    let gateways = std::fs::read_dir("gateways").unwrap();
    let mut reports: Vec<(String, Stats, Option<RunsReport>)> = Vec::new();
    for gateway in gateways {
        if let Ok(gateway) = gateway {
            if !gateway.metadata().unwrap().is_dir() {
                continue;
            }

            let stats_path = gateway.path().join("stats.json");
            let Ok(stats) = std::fs::read_to_string(stats_path) else {
                continue;
            };
            let stats: Stats = sonic_rs::from_str(&stats).unwrap();
            let runs: Option<RunsReport> =
                std::fs::read_to_string(gateway.path().join("runs.json"))
                    .ok()
                    .and_then(|raw| sonic_rs::from_str(&raw).ok());
            reports.push((
                gateway.file_name().to_string_lossy().into_owned(),
                stats,
                runs,
            ));
        }
    }

    // Highest RPS first. Gateways with failed requests go last: failing is fast.
    reports.sort_by(|a, b| {
        (a.1.success_rate < 1.0)
            .cmp(&(b.1.success_rate < 1.0))
            .then(b.1.rps.total_cmp(&a.1.rps))
    });

    println!("| Gateway | Version | RPS | Ranked | Limited by | Runs | CV (%) | P99.9 (ms) | P95 (ms) | Count | CPU (max %) | MEM (max MB) | Success Rate (%) |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    let mut not_ranked = Vec::new();
    for (name, stats, runs) in reports {
        let ranked = match &stats.bottleneck {
            Some(Bottleneck { ranked: true, .. }) => "yes",
            Some(Bottleneck {
                reason: Some(reason),
                ..
            }) => {
                not_ranked.push(format!("- {name}: {reason}"));
                "no"
            }
            _ => "-",
        };
        let version = runs
            .as_ref()
            .and_then(|r| r.version.as_deref())
            .unwrap_or("-");
        let measured_runs = runs.as_ref().map_or(1, |r| r.measured_runs);
        let cv = match &runs {
            Some(r) if r.measured_runs > 1 => format!("{:.1}", r.cv_pct),
            _ => "-".to_string(),
        };
        println!(
            "| {} | {} | {:.2} | {} | {} | {} | {} | {:.2} | {:.2} | {} | {:.2} | {} | {:.2} |",
            name,
            version,
            stats.rps,
            ranked,
            limited_by(&stats.bottleneck),
            measured_runs,
            cv,
            stats.p99_9,
            stats.p95,
            stats.count,
            stats.cpu_max,
            stats.mem_max,
            stats.success_rate * 100.0
        );
    }
    if !not_ranked.is_empty() {
        println!("\nNot ranked:\n{}", not_ranked.join("\n"));
    }
}

fn report(pwd: &str, machine: Option<&str>) {
    let mem_cpu_raw = read_file(&format!("{}/data.csv", pwd));
    let lines = mem_cpu_raw.split('\n').collect::<Vec<&str>>();

    let mut max_mem: i64 = 0;
    let mut max_cpu: f64 = 0.0;

    for line in lines {
        let line = line.trim();

        if line.len() == 0 {
            continue;
        }

        if line.contains("Seconds") {
            continue;
        }

        let cols: Vec<&str> = line.split(',').collect();
        if cols.len() >= 3 {
            let cpu = cols[cols.len() - 2].parse::<f64>().unwrap_or(0.0);
            let mem = cols[cols.len() - 1].parse::<i64>().unwrap_or(0);
            max_cpu = max_cpu.max(cpu);
            max_mem = max_mem.max(mem);
        }
    }

    max_mem = max_mem / 1024;

    let k6_stats_raw = read_file(&format!("{}/k6_summary.json", pwd));
    let k6_stats: sonic_rs::Value =
        sonic_rs::from_str(&k6_stats_raw).expect("Unable to parse k6_summary.json");

    let k6_stats = k6_stats.as_object().unwrap();
    let metrics = k6_stats.get(&"metrics").unwrap().as_object().unwrap();
    let http_req_duration = metrics
        .get(&"http_req_duration")
        .unwrap()
        .as_object()
        .unwrap()
        .get(&"values")
        .unwrap()
        .as_object()
        .unwrap();

    let http_reqs = metrics
        .get(&"http_reqs")
        .unwrap()
        .as_object()
        .unwrap()
        .get(&"values")
        .unwrap()
        .as_object()
        .unwrap();

    let success_rate = metrics
        .get(&"success_rate")
        .unwrap()
        .as_object()
        .unwrap()
        .get(&"values")
        .unwrap()
        .as_object()
        .unwrap();

    let success_rate = success_rate.get(&"rate").unwrap().as_f64().unwrap();
    let machine = machine.and_then(|path| Machine::read(Path::new(path)));
    let usage = usage::read(Path::new(pwd));
    let bottleneck = usage::classify(usage.as_ref(), machine.as_ref(), success_rate);
    bottleneck.print();

    let stats = Stats {
        mem_max: max_mem,
        cpu_max: max_cpu,
        med: http_req_duration.get(&"med").unwrap().as_f64().unwrap(),
        max: http_req_duration.get(&"max").unwrap().as_f64().unwrap(),
        p90: http_req_duration.get(&"p(90)").unwrap().as_f64().unwrap(),
        p95: http_req_duration.get(&"p(95)").unwrap().as_f64().unwrap(),
        p99_9: http_req_duration.get(&"p(99.9)").unwrap().as_f64().unwrap(),
        avg: http_req_duration.get(&"avg").unwrap().as_f64().unwrap(),
        min: http_req_duration.get(&"min").unwrap().as_f64().unwrap(),
        count: http_reqs.get(&"count").unwrap().as_i64().unwrap(),
        rps: http_reqs.get(&"rate").unwrap().as_f64().unwrap(),
        success_rate,
        usage,
        bottleneck: Some(bottleneck),
    };

    std::fs::write(
        format!("{}/stats.json", pwd),
        sonic_rs::to_string_pretty(&stats).unwrap(),
    )
    .expect("Unable to write stats.json")
}

/// Which supergraph the planning benchmark ran against. Each scenario keeps
/// its results in its own files so they can sit side by side.
#[derive(Clone, Copy, PartialEq)]
enum PlanningScenario {
    /// The 4 subgraph supergraph shared with the throughput benchmarks.
    Default,
    /// The generated ecommerce supergraph (~80 subgraphs).
    Large,
}

impl PlanningScenario {
    fn from_arg(arg: Option<&String>) -> Self {
        match arg.map(|s| s.as_str()) {
            Some("large") => PlanningScenario::Large,
            _ => PlanningScenario::Default,
        }
    }

    fn summary_file(self) -> &'static str {
        match self {
            PlanningScenario::Default => "k6_planning_summary.json",
            PlanningScenario::Large => "k6_planning_large_summary.json",
        }
    }

    fn stats_file(self) -> &'static str {
        match self {
            PlanningScenario::Default => "planning_stats.json",
            PlanningScenario::Large => "planning_large_stats.json",
        }
    }

    fn title(self) -> &'static str {
        match self {
            PlanningScenario::Default => "Query planning",
            PlanningScenario::Large => "Query planning (large supergraph)",
        }
    }
}

fn planning_report(pwd: &str, scenario: PlanningScenario) {
    let raw = read_file(&format!("{}/{}", pwd, scenario.summary_file()));
    let summary: sonic_rs::Value = sonic_rs::from_str(&raw)
        .unwrap_or_else(|_| panic!("Unable to parse {}", scenario.summary_file()));
    let summary = summary.as_object().unwrap();
    let metrics = summary.get(&"metrics").unwrap().as_object().unwrap();

    let metric = |name: &str, stat: &str| -> f64 {
        metrics
            .get(&name)
            .and_then(|m| m.as_object())
            .and_then(|m| m.get(&"values"))
            .and_then(|v| v.as_object())
            .and_then(|v| v.get(&stat))
            .and_then(|v| v.as_f64())
            .unwrap_or(f64::NAN)
    };
    let percentiles = |name: &str| Percentiles {
        avg: metric(name, "avg"),
        min: metric(name, "min"),
        p50: metric(name, "med"),
        p75: metric(name, "p(75)"),
        p90: metric(name, "p(90)"),
        p95: metric(name, "p(95)"),
        p99: metric(name, "p(99)"),
        p99_9: metric(name, "p(99.9)"),
        max: metric(name, "max"),
    };

    let plan = |tier: &str| -> Option<PlanShape> {
        let plan = summary.get(&"plans")?.as_object()?.get(&tier)?.as_object()?;
        Some(PlanShape {
            fetches: plan.get(&"fetches")?.as_u64()?,
            subgraphs: plan.get(&"subgraphs")?.as_u64()?,
            depth: plan.get(&"depth")?.as_u64()?,
        })
    };

    let tiers = summary
        .get(&"tiers")
        .unwrap()
        .as_array()
        .unwrap()
        .iter()
        .map(|t| {
            let tier = t.as_str().unwrap().to_string();
            PlanningTierStats {
                plan: plan(&tier),
                overhead: percentiles(&format!("planning_{}_overhead", tier)),
                cold: percentiles(&format!("planning_{}_cold", tier)),
                warm: percentiles(&format!("planning_{}_warm", tier)),
                tier,
            }
        })
        .collect();

    let stats = PlanningStats {
        success_rate: metric("success_rate", "rate"),
        tiers,
    };

    std::fs::write(
        format!("{}/{}", pwd, scenario.stats_file()),
        sonic_rs::to_string_pretty(&stats).unwrap(),
    )
    .unwrap_or_else(|_| panic!("Unable to write {}", scenario.stats_file()));

    let name = std::path::Path::new(pwd)
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    let version = read_version(std::path::Path::new(pwd));
    print_planning_tables(vec![(name, version, stats)], scenario);
}

/// Collects `<dir>/*/planning_stats.json` (or `planning_large_stats.json`) and
/// prints one table per query tier.
/// When `SCENARIO_ARTIFACTS_PREFIX` is set (CI artifacts), it is stripped from
/// the directory names.
fn planning_summary(dir: &str, scenario: PlanningScenario) {
    let prefix = env::var("SCENARIO_ARTIFACTS_PREFIX").unwrap_or_default();
    let mut reports: Vec<(String, Option<String>, PlanningStats)> = Vec::new();
    let mut machines: BTreeMap<String, Vec<String>> = BTreeMap::new();

    for entry in std::fs::read_dir(dir).unwrap().flatten() {
        if !entry.metadata().unwrap().is_dir() {
            continue;
        }
        let Ok(raw) =
            std::fs::read_to_string(entry.path().join(scenario.stats_file()))
        else {
            continue;
        };
        let stats: PlanningStats = sonic_rs::from_str(&raw).unwrap();
        let name = entry.file_name().to_string_lossy().into_owned();
        let name = name.strip_prefix(&prefix).unwrap_or(&name).to_string();
        if let Some(machine) = Machine::read(&entry.path().join("machine.json")) {
            machines
                .entry(machine.description())
                .or_default()
                .push(name.clone());
        }
        reports.push((name, read_version(&entry.path()), stats));
    }

    // CI can give every gateway another machine.
    if machines.len() > 1 {
        println!("⚠️ These gateways ran on different CPUs, so part of the difference between them comes from the machine:");
        println!();
        for (machine, gateways) in &machines {
            println!("- {}: {}", machine, gateways.join(", "));
        }
        println!();
    } else if let Some(machine) = machines.keys().next() {
        println!("All gateways ran on: {machine}.");
        println!();
    }

    print_planning_tables(reports, scenario);
}

fn print_planning_tables(
    reports: Vec<(String, Option<String>, PlanningStats)>,
    scenario: PlanningScenario,
) {
    let Some((_, _, first)) = reports.first() else {
        eprintln!("No {} found", scenario.stats_file());
        return;
    };
    let tiers: Vec<String> = first.tiers.iter().map(|t| t.tier.clone()).collect();

    for tier in tiers {
        let mut rows: Vec<(&str, &str, &PlanningTierStats, f64)> = reports
            .iter()
            .filter_map(|(name, version, stats)| {
                let version = version.as_deref().unwrap_or("-");
                stats
                    .tiers
                    .iter()
                    .find(|t| t.tier == tier)
                    .map(|t| (name.as_str(), version, t, stats.success_rate))
            })
            .collect();
        rows.sort_by(|a, b| a.2.overhead.p50.total_cmp(&b.2.overhead.p50));

        println!("### {}: `{}` query", scenario.title(), tier);
        println!();
        println!("Planning overhead (cold - warm), in ms:");
        println!();
        println!("| Gateway | Version | p50 | p75 | p90 | p95 | p99 | p99.9 | max | Cold p50 | Cold p99 | Warm p50 | Warm p99 | Success Rate (%) |");
        println!("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
        for (name, version, t, success_rate) in rows {
            let o = &t.overhead;
            println!(
                "| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {:.2} |",
                name,
                version,
                ms(o.p50),
                ms(o.p75),
                ms(o.p90),
                ms(o.p95),
                ms(o.p99),
                ms(o.p99_9),
                ms(o.max),
                ms(t.cold.p50),
                ms(t.cold.p99),
                ms(t.warm.p50),
                ms(t.warm.p99),
                success_rate * 100.0
            );
        }
        println!();

        let mut plans: Vec<(&str, PlanShape, f64)> = reports
            .iter()
            .filter_map(|(name, _, stats)| {
                let t = stats.tiers.iter().find(|t| t.tier == tier)?;
                Some((name.as_str(), t.plan?, t.overhead.p50))
            })
            .collect();
        if plans.is_empty() {
            continue;
        }
        // Fewest sequential steps first (they set the latency a client sees),
        // then fewest fetches.
        plans.sort_by(|a, b| {
            (a.1.depth, a.1.fetches)
                .cmp(&(b.1.depth, b.1.fetches))
                .then(a.2.total_cmp(&b.2))
        });

        println!("Plan quality (what the subgraphs saw for one execution):");
        println!();
        println!("| Gateway | Sequential steps | Subgraph fetches | Subgraphs | Planning overhead p50 (ms) |");
        println!("| --- | --- | --- | --- | --- |");
        for (name, plan, overhead) in plans {
            println!(
                "| {} | {} | {} | {} | {} |",
                name,
                plan.depth,
                plan.fetches,
                plan.subgraphs,
                ms(overhead)
            );
        }
        println!();
    }
}

fn read_file(filepath: &str) -> String {
    std::fs::read_to_string(filepath).unwrap_or_else(|_| panic!("Unable to read {}", filepath))
}
