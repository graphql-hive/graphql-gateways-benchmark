//! `toolkit website`: writes results.json, where every number on the website
//! comes from.
//!
//! It replaces the scenarios that are in the results directory and keeps the
//! others, because the load tests and query planning are published separately.

use std::path::Path;

use serde::{Deserialize, Serialize};
use sonic_rs::JsonValueTrait;

use crate::machine::Machine;
use crate::{gateway_dirs, load_results, read_json, read_version, LoadResult, Percentiles};
use crate::{PlanShape, PlanningScenario, PlanningStats, LOAD_MODES, PLANNING_MODES};

#[derive(Serialize, Deserialize, Default)]
struct Website {
    scenarios: Vec<sonic_rs::Value>,
}

#[derive(Serialize)]
struct Scenario<Settings, Gateway> {
    mode: String,
    title: String,
    /// When the first gateway of the scenario started, in UTC.
    date: String,
    /// The machine of all gateways.
    machine: Machine,
    settings: Settings,
    /// Best first.
    gateways: Vec<Gateway>,
    /// Oldest first, with this run at the end.
    history: Vec<PastRun>,
}

/// The same for every gateway of a scenario.
#[derive(Serialize, PartialEq)]
struct LoadSettings {
    warmup_seconds: Option<u64>,
    runs: usize,
    seconds: u64,
    users: u64,
    /// Requests per second, if k6 didn't send as many as possible.
    rate: Option<f64>,
    subgraph_delay_ms: u64,
}

/// gateways/<id>/gateway.json. The name is the one in the federation audit.
#[derive(Serialize, Deserialize)]
struct GatewayInfo {
    name: String,
    repository: Option<String>,
}

#[derive(Serialize)]
struct LoadGateway {
    id: String,
    #[serde(flatten)]
    info: GatewayInfo,
    version: Option<String>,
    rps: f64,
    p50: f64,
    p95: f64,
    p99: f64,
    /// Lowest and highest result of all runs, and the standard deviation: of the
    /// p95 at a fixed rate, of the RPS otherwise.
    lowest: f64,
    highest: f64,
    cv_pct: Option<f64>,
    cpu_ms_per_request: Option<f64>,
    /// Requests per second for every logical CPU that the gateway kept busy.
    rps_per_cpu: Option<f64>,
    memory_mb: i64,
    success_rate: f64,
    ranked: bool,
    limited_by: String,
    /// Why it is not ranked.
    reason: Option<String>,
    warnings: Vec<String>,
    /// How busy the CPUs of each role were, 0 to 100. Linux only.
    gateway_busy: Option<f64>,
    subgraphs_busy: Option<f64>,
    k6_busy: Option<f64>,
    samples: Samples,
}

/// The median run, second by second.
#[derive(Serialize, Default, Debug, PartialEq)]
struct Samples {
    seconds: Vec<f64>,
    users: Vec<f64>,
    rps: Vec<f64>,
    avg_ms: Vec<Option<f64>>,
    cpu_pct: Vec<f64>,
    memory_mb: Vec<f64>,
}

#[derive(Serialize)]
struct PlanningGateway {
    id: String,
    #[serde(flatten)]
    info: GatewayInfo,
    version: Option<String>,
    success_rate: f64,
    /// Planning each query once: the sum of the queries' median overheads.
    overhead_ms: Option<f64>,
    queries: Vec<PlannedQuery>,
}

#[derive(Serialize)]
struct PlannedQuery {
    name: String,
    overhead: Latency,
    cold: Latency,
    warm: Latency,
    plan: Option<PlanShape>,
}

#[derive(Serialize)]
struct Latency {
    p50: Option<f64>,
    p95: Option<f64>,
    p99: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone)]
struct PastRun {
    date: String,
    commit: Option<String>,
    run_url: Option<String>,
    machine: String,
    gateways: Vec<PastResult>,
}

#[derive(Serialize, Deserialize, Clone)]
struct PastResult {
    id: String,
    version: Option<String>,
    /// What the scenario is sorted by: RPS, p95 or planning overhead.
    value: Option<f64>,
    ranked: bool,
}

pub fn run(results_dir: &Path, output: &Path) -> Result<(), String> {
    let published: Website = if output.exists() {
        read_json(output).ok_or_else(|| format!("{} is not valid", output.display()))?
    } else {
        Website::default()
    };

    let mut website = Website::default();
    let mut updated = Vec::new();
    let modes = (LOAD_MODES.iter().map(|(mode, _)| *mode))
        .chain(PLANNING_MODES.iter().map(|(mode, _)| *mode));
    for mode in modes {
        let before = published
            .scenarios
            .iter()
            .find(|scenario| scenario["mode"].as_str() == Some(mode));
        let history = match before.map(|scenario| &scenario["history"]) {
            Some(history) => sonic_rs::from_value(history)
                .map_err(|e| format!("{mode}: can't read the history: {e}"))?,
            None => Vec::new(),
        };
        let dir = results_dir.join(mode);
        let scenario = match PLANNING_MODES.iter().find(|(name, _)| *name == mode) {
            Some((_, scenario)) => planning_scenario(mode, *scenario, &dir, history),
            None => load_scenario(mode, &dir, history),
        }
        .map_err(|e| format!("{mode}: {e}"))?;
        if scenario.is_some() {
            updated.push(mode);
        }
        website.scenarios.extend(scenario.or(before.cloned()));
    }
    if updated.is_empty() {
        println!("{}: nothing to update", output.display());
        return Ok(());
    }

    let json = sonic_rs::to_string(&website).map_err(|e| e.to_string())?;
    std::fs::write(output, json + "\n")
        .map_err(|e| format!("Unable to write {}: {e}", output.display()))?;
    println!("{}: updated {}", output.display(), updated.join(", "));
    Ok(())
}

fn load_scenario(
    mode: &str,
    dir: &Path,
    history: Vec<PastRun>,
) -> Result<Option<sonic_rs::Value>, String> {
    let results = load_results(dir);
    if results.is_empty() {
        return Ok(None);
    }
    let (date, machine) = common_machine(results.iter().map(|r| (&*r.gateway, &r.machine)))?;
    let settings = common(
        "other settings",
        results.iter().map(|r| (&*r.gateway, settings(r))),
    )?;
    let fixed_rate = settings.rate.is_some();

    let gateways: Vec<LoadGateway> = results
        .into_iter()
        .map(|result| load_gateway(result, dir, fixed_rate))
        .collect();
    let past = gateways
        .iter()
        .map(|g| PastResult {
            id: g.id.clone(),
            version: g.version.clone(),
            value: Some(if fixed_rate { g.p95 } else { g.rps }),
            ranked: g.ranked,
        })
        .collect();
    let title = LOAD_MODES
        .iter()
        .find(|(name, _)| *name == mode)
        .map_or(mode, |(_, title)| title);
    to_value(Scenario {
        mode: mode.to_string(),
        title: title.to_string(),
        history: add_to_history(history, &date, &machine, past),
        date,
        machine,
        settings,
        gateways,
    })
}

fn settings(result: &LoadResult) -> LoadSettings {
    let load = &result.stats.load;
    LoadSettings {
        warmup_seconds: result.runs.warmup_seconds,
        runs: result.runs.measured_runs,
        seconds: load.seconds,
        users: load.vus,
        rate: load.rate,
        subgraph_delay_ms: load.subgraph_delay_ms,
    }
}

fn load_gateway(result: LoadResult, dir: &Path, fixed_rate: bool) -> LoadGateway {
    let LoadResult {
        gateway: id,
        stats,
        runs,
        ..
    } = result;
    let values = || {
        runs.runs
            .iter()
            .map(|run| if fixed_rate { run.p95 } else { run.rps })
    };
    let busy = |role: fn(&crate::Usage) -> Option<f64>| {
        stats.usage.as_ref().and_then(role).map(|v| round(v, 1))
    };
    LoadGateway {
        info: gateway_info(&id),
        version: runs.version.clone(),
        rps: round(stats.rps, 1),
        p50: round(stats.med, 3),
        p95: round(stats.p95, 3),
        p99: round(stats.p99, 3),
        lowest: round(values().fold(f64::INFINITY, f64::min), 3),
        highest: round(values().fold(0.0, f64::max), 3),
        cv_pct: (runs.measured_runs > 1).then_some(round(runs.cv_pct, 2)),
        cpu_ms_per_request: stats.cpu_ms_per_request.map(|v| round(v, 4)),
        rps_per_cpu: stats
            .cpu_ms_per_request
            .filter(|ms| *ms > 0.0)
            .map(|ms| round(1000.0 / ms, 1)),
        memory_mb: stats.mem_max,
        success_rate: stats.success_rate,
        ranked: stats.bottleneck.ranked,
        limited_by: stats.bottleneck.limited_by.name().to_string(),
        gateway_busy: busy(|usage| usage.gateway.busy_pct),
        subgraphs_busy: busy(|usage| usage.subgraphs.busy_pct),
        k6_busy: busy(|usage| usage.k6.busy_pct),
        reason: stats.bottleneck.reason,
        warnings: stats.bottleneck.warnings,
        samples: std::fs::read_to_string(dir.join(&id).join("data.csv"))
            .map(|csv| samples(&csv))
            .unwrap_or_default(),
        id,
    }
}

/// Reads data.csv.
fn samples(csv: &str) -> Samples {
    let mut lines = csv.lines();
    let names: Vec<&str> = lines.next().unwrap_or_default().split(',').collect();
    let mut samples = Samples::default();
    for line in lines {
        let values: Vec<&str> = line.split(',').collect();
        let value = |name: &str| -> Option<f64> {
            let column = names.iter().position(|n| *n == name)?;
            values.get(column)?.parse().ok()
        };
        let number = |name: &str, digits| round(value(name).unwrap_or(0.0), digits);
        samples.seconds.push(number("Seconds", 0));
        samples.users.push(number("VUs", 0));
        samples.rps.push(number("RPS", 1));
        samples.avg_ms.push(value("Avg_ms").map(|ms| round(ms, 2)));
        samples.cpu_pct.push(number("Total_CPU", 0));
        samples
            .memory_mb
            .push(round(value("Total_RSS_KB").unwrap_or(0.0) / 1024.0, 0));
    }
    samples
}

fn planning_scenario(
    mode: &str,
    scenario: PlanningScenario,
    dir: &Path,
    history: Vec<PastRun>,
) -> Result<Option<sonic_rs::Value>, String> {
    let results: Vec<(String, PlanningStats, Option<Machine>, Option<String>)> = gateway_dirs(dir)
        .into_iter()
        .filter_map(|(gateway, dir)| {
            Some((
                gateway,
                read_json(&dir.join(scenario.stats_file()))?,
                Machine::read(&dir.join("machine.json")),
                read_version(&dir),
            ))
        })
        .collect();
    if results.is_empty() {
        return Ok(None);
    }
    let (date, machine) = common_machine(results.iter().map(|r| (&*r.0, &r.2)))?;

    let mut gateways: Vec<PlanningGateway> = results
        .into_iter()
        .map(|(id, stats, _, version)| planning_gateway(id, stats, version))
        .collect();
    // Gateways that couldn't answer all queries go last, like in the load tests.
    gateways.sort_by(|a, b| {
        let key = |g: &PlanningGateway| (g.success_rate < 1.0, g.overhead_ms.is_none());
        (key(a).cmp(&key(b)))
            .then((a.overhead_ms.unwrap_or(0.0)).total_cmp(&b.overhead_ms.unwrap_or(0.0)))
    });
    let past = gateways
        .iter()
        .map(|g| PastResult {
            id: g.id.clone(),
            version: g.version.clone(),
            value: g.overhead_ms,
            ranked: g.success_rate == 1.0,
        })
        .collect();
    to_value(Scenario {
        mode: mode.to_string(),
        title: scenario.title().to_string(),
        history: add_to_history(history, &date, &machine, past),
        date,
        machine,
        settings: (),
        gateways,
    })
}

fn planning_gateway(id: String, stats: PlanningStats, version: Option<String>) -> PlanningGateway {
    let latency = |p: &Percentiles| {
        let ms = |value: f64| (!value.is_nan()).then_some(round(value, 3));
        Latency {
            p50: ms(p.p50),
            p95: ms(p.p95),
            p99: ms(p.p99),
        }
    };
    let queries: Vec<PlannedQuery> = stats
        .tiers
        .iter()
        .map(|tier| PlannedQuery {
            name: tier.tier.clone(),
            overhead: latency(&tier.overhead),
            cold: latency(&tier.cold),
            warm: latency(&tier.warm),
            plan: tier.plan,
        })
        .collect();
    PlanningGateway {
        info: gateway_info(&id),
        id,
        version,
        success_rate: stats.success_rate,
        // None if a query has no overhead.
        overhead_ms: queries
            .iter()
            .map(|query| query.overhead.p50)
            .sum::<Option<f64>>()
            .map(|ms| round(ms, 3)),
        queries,
    }
}

fn gateway_info(id: &str) -> GatewayInfo {
    read_json(&Path::new("gateways").join(id).join("gateway.json")).unwrap_or(GatewayInfo {
        name: id.to_string(),
        repository: None,
    })
}

/// The start of the first test, and the machine if it is the same for all.
/// The website compares the gateways, so nothing else may differ.
fn common_machine<'a>(
    machines: impl Iterator<Item = (&'a str, &'a Option<Machine>)>,
) -> Result<(String, Machine), String> {
    let machines: Vec<(&str, &Machine)> = machines
        .map(|(gateway, machine)| {
            let machine = machine.as_ref();
            Ok((
                gateway,
                machine.ok_or(format!("{gateway} has no machine.json"))?,
            ))
        })
        .collect::<Result<_, String>>()?;
    let each = || {
        machines
            .iter()
            .map(|(gateway, machine)| (*gateway, *machine))
    };

    common("another machine", each().map(|(g, m)| (g, m.description())))?;
    common("other CPUs", each().map(|(g, m)| (g, m.cpus())))?;
    common("another commit", each().map(|(g, m)| (g, &m.commit)))?;
    let (_, first) = machines
        .iter()
        .min_by_key(|(_, machine)| &machine.date)
        .ok_or("no gateways")?;
    let date = first.date.clone().ok_or("machine.json has no date")?;
    Ok((date, (*first).clone()))
}

/// The value that all gateways have.
fn common<'a, T: PartialEq>(
    difference: &str,
    mut values: impl Iterator<Item = (&'a str, T)>,
) -> Result<T, String> {
    let (first, value) = values.next().ok_or("no gateways")?;
    match values.find(|(_, other)| *other != value) {
        Some((gateway, _)) => Err(format!(
            "{gateway} ran with {difference} than {first}. Run them again together."
        )),
        None => Ok(value),
    }
}

fn add_to_history(
    mut history: Vec<PastRun>,
    date: &str,
    machine: &Machine,
    gateways: Vec<PastResult>,
) -> Vec<PastRun> {
    // The same results can be written more than once.
    history.retain(|run| run.date != date);
    history.push(PastRun {
        date: date.to_string(),
        commit: machine.commit.clone(),
        run_url: machine.run_url.clone(),
        machine: machine.description(),
        gateways,
    });
    history.sort_by(|a, b| a.date.cmp(&b.date));
    history
}

fn to_value(scenario: impl Serialize) -> Result<Option<sonic_rs::Value>, String> {
    sonic_rs::to_value(&scenario)
        .map(Some)
        .map_err(|e| e.to_string())
}

fn round(value: f64, digits: i32) -> f64 {
    let factor = 10f64.powi(digits);
    (value * factor).round() / factor
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_samples_by_column_name() {
        let csv = "Seconds,VUs,RPS,Avg_ms,Req_success_rate,Total_CPU,Total_RSS_KB\n\
                   2,50,1200.04,3.456,1,99.60,2048\n\
                   3,50,0.00,,1,1.20,4096\n";
        assert_eq!(
            samples(csv),
            Samples {
                seconds: vec![2.0, 3.0],
                users: vec![50.0, 50.0],
                rps: vec![1200.0, 0.0],
                avg_ms: vec![Some(3.46), None],
                cpu_pct: vec![100.0, 1.0],
                memory_mb: vec![2.0, 4.0],
            }
        );
    }

    #[test]
    fn refuses_to_compare_different_runs() {
        let machine = |cpu: &str, commit: &str, date: &str| {
            Some(Machine {
                cpu_model: Some(cpu.to_string()),
                commit: Some(commit.to_string()),
                date: Some(date.to_string()),
                ..Default::default()
            })
        };
        let date = |a: &Option<Machine>, b: &Option<Machine>| {
            common_machine([("a", a), ("b", b)].into_iter()).map(|(date, _)| date)
        };
        let first = machine("X", "1", "2026-01-02");
        assert_eq!(
            date(&first, &machine("X", "1", "2026-01-01")).unwrap(),
            "2026-01-01"
        );
        for other in [
            machine("Y", "1", "2026-01-02"),
            machine("X", "2", "2026-01-02"),
            None,
        ] {
            assert!(date(&first, &other).unwrap_err().starts_with("b "));
        }
    }

    #[test]
    fn keeps_the_history_and_the_other_scenarios() {
        let root = std::env::temp_dir().join(format!("toolkit-website-{}", std::process::id()));
        let output = root.join("results.json");
        let write = |mode: &str, date: &str, overhead: &str| {
            let dir = root.join("results").join(mode).join("a");
            std::fs::create_dir_all(&dir).unwrap();
            let ms = format!(
                r#"{{"avg":1,"min":1,"p50":{overhead},"p75":1,"p90":1,"p95":1,"p99":1,"p99_9":1,"max":1}}"#
            );
            std::fs::write(
                dir.join("planning_stats.json"),
                format!(
                    r#"{{"success_rate":1.0,"tiers":[{{"tier":"simple","overhead":{ms},"cold":{ms},"warm":{ms},"plan":null}}]}}"#
                ),
            )
            .unwrap();
            let machine = Machine {
                date: Some(date.to_string()),
                ..Default::default()
            };
            std::fs::write(
                dir.join("machine.json"),
                sonic_rs::to_string(&machine).unwrap(),
            )
            .unwrap();
        };
        let history = || -> Vec<(String, Option<f64>)> {
            let website: Website = read_json(&output).unwrap();
            let runs: Vec<PastRun> =
                sonic_rs::from_value(&website.scenarios[0]["history"]).unwrap();
            runs.into_iter()
                .map(|run| (run.date, run.gateways[0].value))
                .collect()
        };

        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(
            &output,
            r#"{"scenarios":[{"mode":"planning-large","history":[]}]}"#,
        )
        .unwrap();
        write("planning", "2026-01-01", "1.5");
        run(&root.join("results"), &output).unwrap();
        // The same run again.
        run(&root.join("results"), &output).unwrap();
        assert_eq!(history(), [("2026-01-01".to_string(), Some(1.5))]);

        // `null`: no answer to this query was correct.
        write("planning", "2026-01-02", "null");
        run(&root.join("results"), &output).unwrap();
        assert_eq!(
            history(),
            [
                ("2026-01-01".to_string(), Some(1.5)),
                ("2026-01-02".to_string(), None)
            ]
        );
        let website: Website = read_json(&output).unwrap();
        let modes: Vec<_> = (website.scenarios.iter())
            .map(|scenario| scenario["mode"].as_str().unwrap())
            .collect();
        assert_eq!(modes, ["planning", "planning-large"]);

        let before = std::fs::read(&output).unwrap();
        run(&root.join("nothing"), &output).unwrap();
        assert_eq!(std::fs::read(&output).unwrap(), before);

        // A broken file must not cost the history.
        std::fs::write(&output, "{").unwrap();
        assert!(run(&root.join("results"), &output).is_err());
        std::fs::remove_dir_all(&root).unwrap();
    }
}
