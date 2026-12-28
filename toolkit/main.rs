mod machine;
mod monitor;
mod usage;
mod website;

use std::collections::{BTreeMap, HashMap};
use std::env;
use std::path::Path;

use serde::{Deserialize, Serialize};
use sonic_rs::{JsonContainerTrait, JsonValueTrait};

use machine::Machine;
use usage::{Bottleneck, Load, Usage};

#[derive(Serialize, Deserialize)]
struct Stats {
    mem_max: i64,
    cpu_max: f64,
    p99_9: f64,
    p99: f64,
    p95: f64,
    p90: f64,
    min: f64,
    max: f64,
    avg: f64,
    med: f64,
    count: i64,
    rps: f64,
    success_rate: f64,
    /// CPU time that the gateway needed for a request.
    cpu_ms_per_request: Option<f64>,
    load: Load,
    usage: Option<Usage>,
    bottleneck: Bottleneck,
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
    /// Missing in results from before it was recorded per query.
    #[serde(default)]
    success_rate: Option<f64>,
}

/// A failed response, logged by k6-planning.js.
#[derive(Deserialize)]
struct FailedRequest {
    query: String,
    status: i64,
    error: String,
    body: String,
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
        aggregate(&args[2], args.get(3).and_then(|s| s.parse().ok()));
    } else if &args[1] == "summary" {
        summary(
            args.get(2).map(|s| s.as_str()).unwrap_or("results"),
            args.get(3..).unwrap_or_default(),
        );
    } else if &args[1] == "website" {
        exit_on_error(website::run(Path::new(&args[2]), Path::new(&args[3])));
    } else if &args[1] == "smoke" {
        smoke(&args[2], &args[3..]);
    } else if &args[1] == "planning-report" {
        planning_report(&args[2], PlanningScenario::from_arg(args.get(3)));
    } else if &args[1] == "planning-summary" {
        planning_summary(
            Path::new(
                args.get(2)
                    .map(|s| s.as_str())
                    .unwrap_or("results/planning"),
            ),
            PlanningScenario::from_arg(args.get(3)),
        );
    } else {
        eprintln!("Usage: cargo run -p toolkit monitor --gateway-pgid <pgid> --subgraphs-pid <pid> --k6-pid <pid> --dir <run-dir> [--k6-api <host:port>] [--gateway-cpus <list>] [--subgraphs-cpus <list>] [--k6-cpus <list>]");
        eprintln!("Usage: cargo run -p toolkit machine <machine.json> [--gateway-cpus <list>] [--subgraphs-cpus <list>] [--k6-cpus <list>]");
        eprintln!("Usage: cargo run -p toolkit usage <run-dir> [machine.json]");
        eprintln!("Usage: cargo run -p toolkit report <run-dir> [machine.json]");
        eprintln!("Usage: cargo run -p toolkit aggregate <result-dir> [warmup-seconds]");
        eprintln!("Usage: cargo run -p toolkit summary [results-dir] [mode]...");
        eprintln!("Usage: cargo run -p toolkit website <results-dir> <results.json>");
        eprintln!("Usage: cargo run -p toolkit smoke <results-dir> <gateway>...");
        eprintln!("Usage: cargo run -p toolkit planning-report <result-dir> [default|large]");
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
    let cpus = |name: &str| {
        flags
            .get(name)
            .map_or(Ok(Vec::new()), |v| parse_cpu_list(v))
    };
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

/// Files of the median run that are copied to the result directory.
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
    med: f64,
    p95: f64,
    p99: f64,
    p99_9: f64,
    cpu_max: f64,
    mem_max: i64,
    success_rate: f64,
    cpu_ms_per_request: Option<f64>,
    load: Load,
    usage: Option<Usage>,
    bottleneck: Bottleneck,
}

/// All measured runs of one gateway (runs.json).
#[derive(Serialize, Deserialize)]
struct RunsReport {
    warmup_seconds: Option<u64>,
    measured_runs: usize,
    /// "rps", or "p95" at a fixed rate, where the RPS is always the same.
    median_by: String,
    median_run: u32,
    median_rps: f64,
    best_rps: f64,
    worst_rps: f64,
    /// Sample standard deviation of `median_by` across the runs, as a percentage of the median.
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

/// Reads runs/<n>/stats.json, picks the median run and copies its files to the
/// result directory, so everything that reads data.csv, k6_summary.*
/// or stats.json from there sees one real run. Writes the spread across all
/// runs to runs.json.
fn aggregate(result_dir: &str, warmup_seconds: Option<u64>) {
    let result_dir = std::path::Path::new(result_dir);
    let runs_dir = result_dir.join("runs");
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
            med: stats.med,
            p95: stats.p95,
            p99: stats.p99,
            p99_9: stats.p99_9,
            cpu_max: stats.cpu_max,
            mem_max: stats.mem_max,
            success_rate: stats.success_rate,
            cpu_ms_per_request: stats.cpu_ms_per_request,
            load: stats.load,
            usage: stats.usage,
            bottleneck: stats.bottleneck,
        });
    }
    if runs.is_empty() {
        eprintln!("No measured runs found in {}", runs_dir.display());
        std::process::exit(1);
    }
    runs.sort_by_key(|r| r.run);

    let fixed_rate = runs[0].load.rate.is_some();
    let metric = |r: &RunSummary| if fixed_rate { r.p95 } else { r.rps };

    // With an even number of runs there is no middle one; take the upper of the
    // two so the reported numbers still come from a run that happened.
    let mut sorted: Vec<&RunSummary> = runs.iter().collect();
    sorted.sort_by(|a, b| metric(a).total_cmp(&metric(b)));
    let median = sorted[sorted.len() / 2].clone();
    let rps = || runs.iter().map(|r| r.rps);
    let worst_rps = rps().fold(f64::INFINITY, f64::min);
    let best_rps = rps().fold(0.0, f64::max);

    let cv_pct = if runs.len() > 1 && metric(&median) > 0.0 {
        let n = runs.len() as f64;
        let mean = runs.iter().map(metric).sum::<f64>() / n;
        let variance = runs.iter().map(|r| (metric(r) - mean).powi(2)).sum::<f64>() / (n - 1.0);
        variance.sqrt() / metric(&median) * 100.0
    } else {
        0.0
    };

    let version = read_version(result_dir);

    for file in RUN_FILES {
        let from = runs_dir.join(median.run.to_string()).join(file);
        let to = result_dir.join(file);
        if from.exists() {
            std::fs::copy(&from, &to).unwrap_or_else(|_| {
                panic!("Unable to copy {} to {}", from.display(), to.display())
            });
        }
    }

    println!("| Run | RPS | p50 (ms) | p95 (ms) | p99.9 (ms) | CPU per request (ms) | Memory (max MB) | Success (%) | Limited by |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    for r in &runs {
        println!(
            "| {} | {:.2} | {:.2} | {:.2} | {:.2} | {} | {} | {:.2} | {} |",
            r.run,
            r.rps,
            r.med,
            r.p95,
            r.p99_9,
            optional(r.cpu_ms_per_request, 3),
            r.mem_max,
            r.success_rate * 100.0,
            r.bottleneck.limited_by.name()
        );
    }
    println!();
    println!(
        "Median run: {} ({:.2} RPS, p95 {:.2} ms). CV of the {} {:.1}%. Version: {}",
        median.run,
        median.rps,
        median.p95,
        if fixed_rate { "p95" } else { "RPS" },
        cv_pct,
        version.as_deref().unwrap_or("unknown")
    );
    median.bottleneck.print();

    let report = RunsReport {
        warmup_seconds,
        measured_runs: runs.len(),
        median_by: if fixed_rate { "p95" } else { "rps" }.to_string(),
        median_run: median.run,
        median_rps: median.rps,
        best_rps,
        worst_rps,
        cv_pct,
        version,
        runs,
    };
    std::fs::write(
        result_dir.join("runs.json"),
        sonic_rs::to_string_pretty(&report).unwrap(),
    )
    .expect("Unable to write runs.json");
}

fn optional(value: Option<f64>, digits: usize) -> String {
    value.map_or("-".to_string(), |v| format!("{v:.digits$}"))
}

/// The modes of test.sh, and what they are called in the summary. Their results
/// are in `<results-dir>/<mode>/<gateway>/`.
const LOAD_MODES: [(&str, &str); 4] = [
    ("constant", "Maximum throughput"),
    ("rate", "Fixed request rate"),
    ("delay", "Slow subgraphs"),
    ("stress", "Stress"),
];
const PLANNING_MODES: [(&str, PlanningScenario); 2] = [
    ("planning", PlanningScenario::Default),
    ("planning-large", PlanningScenario::Large),
];

/// The gateway directories in `<results-dir>/<mode>/`, sorted by name.
fn gateway_dirs(dir: &Path) -> Vec<(String, std::path::PathBuf)> {
    let mut dirs: Vec<_> = std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|entry| entry.path().is_dir())
        .map(|entry| {
            (
                entry.file_name().to_string_lossy().into_owned(),
                entry.path(),
            )
        })
        .collect();
    dirs.sort();
    dirs
}

fn read_json<T: serde::de::DeserializeOwned>(path: &Path) -> Option<T> {
    sonic_rs::from_str(&std::fs::read_to_string(path).ok()?).ok()
}

struct LoadResult {
    gateway: String,
    stats: Stats,
    runs: RunsReport,
    machine: Option<Machine>,
}

/// The results of `<results-dir>/<mode>/`. Best first: by p95 at a fixed rate, by
/// RPS otherwise. Gateways with failed requests go last, because failing is fast.
fn load_results(dir: &Path) -> Vec<LoadResult> {
    let mut results: Vec<LoadResult> = gateway_dirs(dir)
        .into_iter()
        .filter_map(|(gateway, dir)| {
            Some(LoadResult {
                gateway,
                stats: read_json(&dir.join("stats.json"))?,
                runs: read_json(&dir.join("runs.json"))?,
                machine: Machine::read(&dir.join("machine.json")),
            })
        })
        .collect();
    results.sort_by(|a, b| {
        (a.stats.success_rate < 1.0)
            .cmp(&(b.stats.success_rate < 1.0))
            .then(if a.stats.load.rate.is_some() {
                a.stats.p95.total_cmp(&b.stats.p95)
            } else {
                b.stats.rps.total_cmp(&a.stats.rps)
            })
    });
    results
}

/// Prints the results of some modes, or of all of them.
fn summary(results_dir: &str, modes: &[String]) {
    let results_dir = Path::new(results_dir);
    let wanted = |mode: &str| modes.is_empty() || modes.iter().any(|m| m == mode);
    let mut found = false;
    for (mode, title) in LOAD_MODES.into_iter().filter(|(mode, _)| wanted(mode)) {
        let results = load_results(&results_dir.join(mode));
        if !results.is_empty() {
            found = true;
            println!("## {title} (mode={mode})\n");
            print_load_table(results);
            println!();
        }
    }
    for (mode, scenario) in PLANNING_MODES.into_iter().filter(|(mode, _)| wanted(mode)) {
        let dir = results_dir.join(mode);
        if gateway_dirs(&dir)
            .iter()
            .any(|(_, dir)| dir.join(scenario.stats_file()).exists())
        {
            found = true;
            println!("## {} (mode={mode})\n", scenario.title());
            planning_summary(&dir, scenario);
        }
    }
    if !found {
        eprintln!("No results in {}", results_dir.display());
        std::process::exit(1);
    }
}

fn print_load_table(results: Vec<LoadResult>) {
    let settings = results[0].stats.load.settings();
    println!("{settings}.\n");
    if let Some(machine) = results
        .iter()
        .filter_map(|r| r.machine.as_ref())
        .find(|machine| !machine.pinned())
    {
        println!(
            "⚠️ NOT COMPARABLE: {}. Use these numbers only to check that things work.\n",
            machine.not_pinned_reason()
        );
    }

    println!("| Gateway | Version | RPS | p50 (ms) | p95 (ms) | p99 (ms) | CPU per request (ms) | Memory (max MB) | Success (%) | Ranked | Limited by | Runs | CV (%) |");
    println!("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    let mut notes = Vec::new();
    for result in &results {
        // Results stay until the same test runs again.
        let other = result.stats.load.settings();
        if other != settings {
            notes.push(format!(
                "- {} ran with other settings: {other}",
                result.gateway
            ));
        }
    }
    for LoadResult {
        gateway,
        stats,
        runs,
        ..
    } in &results
    {
        println!(
            "| {} | {} | {:.0} | {:.2} | {:.2} | {:.2} | {} | {} | {:.2} | {} | {} | {} | {} |",
            gateway,
            runs.version.as_deref().unwrap_or("-"),
            stats.rps,
            stats.med,
            stats.p95,
            stats.p99,
            optional(stats.cpu_ms_per_request, 3),
            stats.mem_max,
            stats.success_rate * 100.0,
            if stats.bottleneck.ranked { "yes" } else { "no" },
            stats.bottleneck.limited_by.name(),
            runs.measured_runs,
            optional((runs.measured_runs > 1).then_some(runs.cv_pct), 1)
        );
        if let Some(reason) = &stats.bottleneck.reason {
            notes.push(format!("- {gateway} is not ranked: {reason}"));
        }
        for warning in &stats.bottleneck.warnings {
            notes.push(format!("- {gateway}: {warning}"));
        }
    }
    if !notes.is_empty() {
        println!("\n{}", notes.join("\n"));
    }
}

/// Did every mode work with every gateway? Prints a table without any numbers,
/// because short runs have none that mean something. Exits with 1 if not.
fn smoke(results_dir: &str, gateways: &[String]) {
    let results_dir = Path::new(results_dir);
    let mut failed = false;
    let mut cell = |result: Result<String, String>| {
        failed |= result.is_err();
        result.unwrap_or_else(|problem| format!("❌ {problem}"))
    };
    let modes: Vec<&str> = (LOAD_MODES.iter().map(|(mode, _)| *mode))
        .chain(PLANNING_MODES.iter().map(|(mode, _)| *mode))
        .filter(|mode| results_dir.join(mode).is_dir())
        .collect();

    println!("| Gateway | {} |", modes.join(" | "));
    println!("| --- |{}", " --- |".repeat(modes.len()));
    for gateway in gateways {
        let cells: Vec<String> = modes
            .iter()
            .map(|mode| cell(check(&results_dir.join(mode).join(gateway), mode)))
            .collect();
        println!("| {gateway} | {} |", cells.join(" | "));
    }
    if failed || modes.is_empty() {
        std::process::exit(1);
    }
}

fn check(dir: &Path, mode: &str) -> Result<String, String> {
    // See test.sh.
    if mode == "planning-large" && dir.ends_with("hotchocolate") {
        return Ok("not supported".to_string());
    }
    if let Some((_, scenario)) = PLANNING_MODES.iter().find(|(name, _)| *name == mode) {
        let stats: PlanningStats =
            read_json(&dir.join(scenario.stats_file())).ok_or("no result")?;
        // Some gateways can't answer every query of the large supergraph. That
        // is a result, not a problem with the benchmark.
        return match stats.success_rate {
            rate if rate >= 1.0 => Ok("✅".to_string()),
            rate if rate > 0.0 => Ok(format!("⚠️ {:.0}% correct", rate * 100.0)),
            _ => Err("no correct response".to_string()),
        };
    }
    let stats: Stats = read_json(&dir.join("stats.json")).ok_or("no result")?;
    if stats.success_rate < 1.0 {
        return Err(format!("{:.2}% correct", stats.success_rate * 100.0));
    }
    let usage = stats.usage.ok_or("no resource samples")?;
    if usage
        .subgraph_cache
        .is_some_and(|cache| cache.mismatches > 0)
    {
        return Err("the subgraphs' answers changed".to_string());
    }
    Ok("✅".to_string())
}

fn report(pwd: &str, machine: Option<&str>) {
    let mem_cpu_raw = read_file(&format!("{}/data.csv", pwd));
    let lines = mem_cpu_raw.split('\n').collect::<Vec<&str>>();

    let mut max_mem: i64 = 0;
    let mut max_cpu: f64 = 0.0;

    for line in lines {
        let line = line.trim();

        if line.is_empty() {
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

    max_mem /= 1024;

    let k6_stats_raw = read_file(&format!("{}/k6_summary.json", pwd));
    let k6_stats: sonic_rs::Value =
        sonic_rs::from_str(&k6_stats_raw).expect("Unable to parse k6_summary.json");
    let metric = |name: &str, stat: &str| -> Option<f64> {
        k6_stats
            .get("metrics")?
            .get(name)?
            .get("values")?
            .get(stat)?
            .as_f64()
    };
    let required = |name: &str, stat: &str| {
        metric(name, stat).unwrap_or_else(|| panic!("No {name} {stat} in k6_summary.json"))
    };
    let duration = |stat: &str| required("http_req_duration", stat);
    // k6 leaves out counters that never counted anything.
    let count = |name: &str| metric(name, "count").unwrap_or(0.0) as u64;
    let setting = |name: &str| k6_stats.get(name).and_then(|v| v.as_u64()).unwrap_or(0);

    let load = Load {
        mode: k6_stats
            .get("mode")
            .and_then(|v| v.as_str())
            .unwrap_or_default()
            .to_string(),
        seconds: setting("seconds"),
        vus: setting("vus"),
        rate: k6_stats.get("rate").and_then(|v| v.as_f64()),
        subgraph_delay_ms: setting("subgraph_delay_ms"),
        requests: count("http_reqs"),
        dropped: count("dropped_iterations"),
        users_started: count("users_started"),
        users_answered: count("users_answered"),
    };
    let success_rate = required("success_rate", "rate");
    let rps = required("http_reqs", "rate");
    let machine = machine.and_then(|path| Machine::read(Path::new(path)));
    let usage = usage::read(Path::new(pwd));
    let bottleneck = usage::classify(usage.as_ref(), machine.as_ref(), &load, success_rate);
    bottleneck.print();

    let stats = Stats {
        mem_max: max_mem,
        cpu_max: max_cpu,
        med: duration("med"),
        max: duration("max"),
        p90: duration("p(90)"),
        p95: duration("p(95)"),
        p99: duration("p(99)"),
        p99_9: duration("p(99.9)"),
        avg: duration("avg"),
        min: duration("min"),
        count: load.requests as i64,
        rps,
        success_rate,
        // 100% is one CPU, so 1% is 10 ms per second.
        cpu_ms_per_request: usage.as_ref().map(|u| u.gateway.cpu_pct * 10.0 / rps),
        load,
        usage,
        bottleneck,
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
        let plan = summary
            .get(&"plans")?
            .as_object()?
            .get(&tier)?
            .as_object()?;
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
                success_rate: Some(metric(&format!("planning_{}_success", tier), "rate"))
                    .filter(|rate| !rate.is_nan()),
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
fn planning_summary(dir: &Path, scenario: PlanningScenario) {
    let mut reports: Vec<(String, Option<String>, PlanningStats)> = Vec::new();
    let mut machines: BTreeMap<String, Vec<String>> = BTreeMap::new();

    for (name, dir) in gateway_dirs(dir) {
        let Some(stats) = read_json(&dir.join(scenario.stats_file())) else {
            continue;
        };
        if let Some(machine) = Machine::read(&dir.join("machine.json")) {
            machines
                .entry(machine.description())
                .or_default()
                .push(name.clone());
        }
        reports.push((name, read_version(&dir), stats));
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
    print_failed_requests(dir);
}

/// The first failed response to every query, for the gateways that have any.
fn print_failed_requests(dir: &Path) {
    let mut lines = Vec::new();
    for (name, dir) in gateway_dirs(dir) {
        let samples = std::fs::read_to_string(dir.join("error_responses.jsonl"));
        let mut queries = Vec::new();
        for line in samples.unwrap_or_default().lines() {
            let Ok(sample) = sonic_rs::from_str::<FailedRequest>(line) else {
                continue;
            };
            if queries.contains(&sample.query) {
                continue;
            }
            let reason: String = [sample.error, sample.body]
                .join(" ")
                .replace('`', "'")
                .split_whitespace()
                .collect::<Vec<_>>()
                .join(" ")
                .chars()
                .take(300)
                .collect();
            lines.push(format!(
                "- {name}, `{}`: status {}, `{reason}`",
                sample.query, sample.status
            ));
            queries.push(sample.query);
        }
    }
    if !lines.is_empty() {
        println!("### Failed requests");
        println!();
        println!("{}", lines.join("\n"));
        println!();
    }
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
        let mut rows: Vec<(&str, &str, &PlanningTierStats)> = reports
            .iter()
            .filter_map(|(name, version, stats)| {
                let version = version.as_deref().unwrap_or("-");
                stats
                    .tiers
                    .iter()
                    .find(|t| t.tier == tier)
                    .map(|t| (name.as_str(), version, t))
            })
            .collect();
        rows.sort_by(|a, b| a.2.overhead.p50.total_cmp(&b.2.overhead.p50));

        println!("### {}: `{}` query", scenario.title(), tier);
        println!();
        println!("Planning overhead (cold - warm), in ms:");
        println!();
        println!("| Gateway | Version | p50 | p75 | p90 | p95 | p99 | p99.9 | max | Cold p50 | Cold p99 | Warm p50 | Warm p99 | Success Rate (%) |");
        println!(
            "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |"
        );
        for (name, version, t) in rows {
            let o = &t.overhead;
            println!(
                "| {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} | {} |",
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
                t.success_rate
                    .map_or("n/a".to_string(), |rate| format!("{:.2}", rate * 100.0))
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
