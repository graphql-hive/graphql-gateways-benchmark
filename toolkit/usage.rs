//! Averages resources.csv over the measured part of a run, and decides what
//! limited the throughput: the gateway, the subgraphs or k6.

use std::path::Path;

use serde::{Deserialize, Serialize};

use crate::machine::{Machine, ROLE_NAMES};
use crate::monitor::ROLES;

/// A role is at its limit when its CPUs are at least this busy.
const SATURATED_PCT: f64 = 95.0;
/// A run is only ranked when the subgraphs and k6 stay at or below this.
/// Above it, requests start to queue in front of them, which slows down every
/// gateway in a different way.
const OTHERS_BUSY_PCT: f64 = 75.0;
/// When something else took this much of the gateway's CPUs, the gateway was
/// not measured with the CPUs it was supposed to have.
const INTERFERENCE_PCT: f64 = 5.0;
const LOW_MEMORY_MB: f64 = 512.0;
/// Below this, the subgraphs executed so many requests that they were slower
/// than for the other gateways.
const CACHE_HITS_PCT: f64 = 99.0;

/// Averages over the measured part of a run, unless the name says otherwise.
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct RoleUsage {
    /// 100 is one logical CPU.
    pub cpu_pct: f64,
    pub cpu_max_pct: f64,
    pub rss_max_mb: f64,
    /// How busy the role's pinned CPUs were, 0 to 100. Linux only, like all of
    /// the following.
    pub busy_pct: Option<f64>,
    /// Share of the role's CPUs used by processes outside the role.
    pub other_pct: Option<f64>,
    /// Share of the role's CPUs that the hypervisor gave to someone else.
    pub steal_pct: Option<f64>,
    /// Threads that were ready to run but waiting for a CPU.
    pub waiting_threads: Option<f64>,
    pub voluntary_switches_s: Option<f64>,
    pub involuntary_switches_s: Option<f64>,
}

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Usage {
    pub gateway: RoleUsage,
    pub subgraphs: RoleUsage,
    pub k6: RoleUsage,
    pub cpu_pressure_pct: Option<f64>,
    pub throttled_pct: Option<f64>,
    pub loopback_mb_s: Option<f64>,
    pub new_connections_s: Option<f64>,
    pub open_connections: Option<f64>,
    /// Totals over the measured part of the run.
    pub retransmits: Option<f64>,
    pub listen_drops: Option<f64>,
    pub mem_available_min_mb: Option<f64>,
    /// None when the subgraphs executed every request.
    pub subgraph_cache: Option<SubgraphCache>,
}

/// What subgraphs/cache.rs counted during the run, with k6's setup.
#[derive(Serialize, Deserialize, Clone, Default)]
pub struct SubgraphCache {
    pub requests: u64,
    pub hits: u64,
    /// Requests that got another response than the same request before.
    pub mismatches: u64,
}

impl SubgraphCache {
    fn hits_pct(&self) -> f64 {
        self.hits as f64 / self.requests.max(1) as f64 * 100.0
    }
}

#[derive(Serialize, Deserialize, Clone, Copy, PartialEq, Debug)]
#[serde(rename_all = "lowercase")]
pub enum LimitedBy {
    Gateway,
    Subgraphs,
    K6,
    Unknown,
}

impl LimitedBy {
    pub fn name(self) -> &'static str {
        match self {
            LimitedBy::Gateway => "gateway",
            LimitedBy::Subgraphs => "subgraphs",
            LimitedBy::K6 => "k6",
            LimitedBy::Unknown => "unknown",
        }
    }
}

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct Bottleneck {
    pub limited_by: LimitedBy,
    /// The throughput is a property of the gateway and can be compared.
    pub ranked: bool,
    /// Why the run is not ranked.
    pub reason: Option<String>,
    /// Things that make the numbers less reliable but don't disqualify them.
    pub warnings: Vec<String>,
}

struct Table {
    names: Vec<String>,
    rows: Vec<Vec<Option<f64>>>,
    /// Seconds that each row covers.
    weights: Vec<f64>,
}

impl Table {
    /// Keeps the rows between the first and the last sample with active VUs.
    /// That leaves out k6's setup, which sends requests one by one, and its
    /// shutdown. Without VUs (planning modes), keeps everything.
    fn parse(raw: &str) -> Option<Table> {
        let mut lines = raw.lines();
        let names: Vec<String> = lines.next()?.split(',').map(String::from).collect();
        let rows: Vec<Vec<Option<f64>>> = lines
            .map(|line| line.split(',').map(|v| v.parse().ok()).collect())
            .filter(|row: &Vec<_>| row.len() == names.len() && row[0].is_some())
            .collect();
        let column = |name: &str| names.iter().position(|n| n == name);
        let (seconds, vus) = (column("Seconds")?, column("VUs")?);

        let active = |row: &Vec<Option<f64>>| row[vus].is_some_and(|vus| vus > 0.0);
        let (first, last) = if rows.iter().any(|row| row[vus].is_some()) {
            // A row covers the second before it, so the first row with active
            // VUs also covers the end of the setup.
            (
                rows.iter().position(active)? + 1,
                rows.iter().rposition(active)?,
            )
        } else {
            (0, rows.len().checked_sub(1)?)
        };
        if first > last {
            return None;
        }
        let start = |i: usize| {
            if i == 0 {
                Some(0.0)
            } else {
                rows[i - 1][seconds]
            }
        };
        let weights = (first..=last)
            .map(|i| rows[i][seconds].unwrap() - start(i).unwrap())
            .collect();
        Some(Table {
            rows: rows[first..=last].to_vec(),
            weights,
            names,
        })
    }

    fn values(&self, name: &str) -> Vec<(f64, f64)> {
        let Some(column) = self.names.iter().position(|n| n == name) else {
            return Vec::new();
        };
        self.rows
            .iter()
            .zip(&self.weights)
            .filter_map(|(row, weight)| Some((row[column]?, *weight)))
            .collect()
    }

    fn mean(&self, name: &str) -> Option<f64> {
        let values = self.values(name);
        let total: f64 = values.iter().map(|(_, weight)| weight).sum();
        (total > 0.0).then(|| values.iter().map(|(v, w)| v * w).sum::<f64>() / total)
    }

    fn sum(&self, name: &str) -> Option<f64> {
        let values = self.values(name);
        (!values.is_empty()).then(|| values.iter().map(|(v, _)| v).sum())
    }

    fn max(&self, name: &str) -> Option<f64> {
        self.values(name).iter().map(|(v, _)| *v).reduce(f64::max)
    }

    fn min(&self, name: &str) -> Option<f64> {
        self.values(name).iter().map(|(v, _)| *v).reduce(f64::min)
    }
}

pub fn read(dir: &Path) -> Option<Usage> {
    let mut usage = parse(&std::fs::read_to_string(dir.join("resources.csv")).ok()?)?;
    usage.subgraph_cache = std::fs::read_to_string(dir.join("subgraph_cache.json"))
        .ok()
        .and_then(|raw| sonic_rs::from_str(&raw).ok());
    Some(usage)
}

fn parse(raw: &str) -> Option<Usage> {
    let table = Table::parse(raw)?;
    let role = |role: usize| -> Option<RoleUsage> {
        let column = |name: &str| format!("{}_{name}", ROLES[role]);
        Some(RoleUsage {
            cpu_pct: table.mean(&column("CPU"))?,
            cpu_max_pct: table.max(&column("CPU"))?,
            rss_max_mb: table.max(&column("RSS_KB"))? / 1024.0,
            busy_pct: table.mean(&column("Busy")),
            other_pct: table.mean(&column("Other")),
            steal_pct: table.mean(&column("Steal")),
            waiting_threads: table.mean(&column("Waiting")),
            voluntary_switches_s: table.mean(&column("Voluntary_Switches_s")),
            involuntary_switches_s: table.mean(&column("Involuntary_Switches_s")),
        })
    };
    Some(Usage {
        gateway: role(0)?,
        subgraphs: role(1)?,
        k6: role(2)?,
        cpu_pressure_pct: table.mean("Pressure"),
        throttled_pct: table.mean("Throttled"),
        loopback_mb_s: table.mean("Loopback_MB_s"),
        new_connections_s: table.mean("New_Connections_s"),
        open_connections: table.max("Open_Connections"),
        retransmits: table.sum("Retransmits"),
        listen_drops: table.sum("Listen_Drops"),
        mem_available_min_mb: table.min("Mem_Available_MB"),
        subgraph_cache: None,
    })
}

/// Decides what limited a max-throughput run. `success_rate` is 0 to 1.
pub fn classify(usage: Option<&Usage>, machine: Option<&Machine>, success_rate: f64) -> Bottleneck {
    let (limited_by, mut reason) = limit(usage, machine);
    if reason.is_none() {
        reason = usage.and_then(interference);
    }
    // Wrong or failed responses are often cheaper than correct ones, so the
    // throughput means nothing.
    if success_rate < 1.0 {
        reason = Some("some requests failed".to_string());
    }
    Bottleneck {
        limited_by,
        ranked: reason.is_none(),
        reason,
        warnings: usage.map(warnings).unwrap_or_default(),
    }
}

/// What limited the run, and why it can't be ranked if it can't.
fn limit(usage: Option<&Usage>, machine: Option<&Machine>) -> (LimitedBy, Option<String>) {
    let unknown = |reason: String| (LimitedBy::Unknown, Some(reason));
    let (Some(usage), Some(machine)) = (usage, machine) else {
        return unknown("there are no resource samples".into());
    };
    if !machine.pinned() {
        return unknown("the roles are not pinned to their own CPUs".into());
    }
    let shared = machine.gateway_shares_cpus_with();
    if !shared.is_empty() {
        return unknown(format!(
            "the gateway shares CPUs with {}",
            shared.join(" and ")
        ));
    }
    let (Some(gateway), Some(subgraphs), Some(k6)) = (
        usage.gateway.busy_pct,
        usage.subgraphs.busy_pct,
        usage.k6.busy_pct,
    ) else {
        return unknown("CPU usage per core is not available".into());
    };

    let (busiest, limited_by, busy) = if subgraphs > k6 {
        (ROLE_NAMES[1], LimitedBy::Subgraphs, subgraphs)
    } else {
        (ROLE_NAMES[2], LimitedBy::K6, k6)
    };
    let gateway_saturated = gateway >= SATURATED_PCT;
    if busy >= SATURATED_PCT || (busy > OTHERS_BUSY_PCT && !gateway_saturated) {
        // Also when both are at their limit: a faster gateway would not get
        // more out of it.
        let reason = format!("{busiest} CPUs were {busy:.0}% busy, the gateway's {gateway:.0}%");
        (limited_by, Some(reason))
    } else if !gateway_saturated {
        unknown(format!(
            "nothing was at its limit, the gateway's CPUs were {gateway:.0}% busy"
        ))
    } else if busy > OTHERS_BUSY_PCT {
        let reason = format!("{busiest} CPUs were {busy:.0}% busy too");
        (LimitedBy::Gateway, Some(reason))
    } else {
        (LimitedBy::Gateway, None)
    }
}

/// `Busy` counts everything that ran on the gateway's CPUs, so they can be at
/// their limit without the gateway getting all of them.
fn interference(usage: &Usage) -> Option<String> {
    let above = |value: Option<f64>| value.filter(|pct| *pct >= INTERFERENCE_PCT);
    if let Some(pct) = above(usage.gateway.other_pct) {
        return Some(format!(
            "other processes used {pct:.0}% of the gateway's CPUs"
        ));
    }
    above(usage.gateway.steal_pct)
        .map(|pct| format!("the hypervisor took {pct:.0}% of the gateway's CPUs away"))
}

fn warnings(usage: &Usage) -> Vec<String> {
    let mut warnings = Vec::new();
    let above = |value: Option<f64>, limit: f64| value.filter(|v| *v >= limit);
    if let Some(pct) = above(usage.throttled_pct, 1.0) {
        warnings.push(format!("a CPU quota was in effect {pct:.0}% of the time"));
    }
    if let Some(drops) = above(usage.listen_drops, 1.0) {
        warnings.push(format!("{drops:.0} incoming connections were dropped"));
    }
    if let Some(mb) = usage.mem_available_min_mb.filter(|mb| *mb < LOW_MEMORY_MB) {
        warnings.push(format!("only {mb:.0} MB of memory was left"));
    }
    if let Some(cache) = usage.subgraph_cache.as_ref().filter(|c| c.requests > 0) {
        let hits_pct = cache.hits_pct();
        if hits_pct < CACHE_HITS_PCT {
            warnings.push(format!(
                "the subgraphs answered only {hits_pct:.0}% of the requests from memory"
            ));
        }
        if cache.mismatches > 0 {
            warnings.push(format!(
                "{} subgraph responses changed between identical requests",
                cache.mismatches
            ));
        }
    }
    warnings
}

/// Prints the usage of a finished run to the terminal.
pub fn print(usage: Option<&Usage>, machine: Option<&Machine>) {
    let Some(usage) = usage else {
        println!("Resource usage: unavailable (no resource samples)");
        return;
    };
    println!("| Role | CPU (avg %) | CPU (max %) | CPUs busy (%) | Memory (max MB) | Waiting threads | Context switches/s |");
    println!("| --- | --- | --- | --- | --- | --- | --- |");
    let number = |value: Option<f64>, digits: usize| {
        value.map_or("-".to_string(), |v| format!("{v:.digits$}"))
    };
    for (i, role) in [&usage.gateway, &usage.subgraphs, &usage.k6]
        .iter()
        .enumerate()
    {
        let cpus = machine.map_or(0, |m| m.cpus()[i].len());
        let busy = match role.busy_pct {
            Some(busy) => format!("{busy:.0} of {cpus} CPU(s)"),
            None => "-".to_string(),
        };
        let switches = role
            .voluntary_switches_s
            .zip(role.involuntary_switches_s)
            .map(|(voluntary, involuntary)| voluntary + involuntary);
        println!(
            "| {} | {:.0} | {:.0} | {} | {:.0} | {} | {} |",
            ROLE_NAMES[i],
            role.cpu_pct,
            role.cpu_max_pct,
            busy,
            role.rss_max_mb,
            number(role.waiting_threads, 1),
            number(switches, 0)
        );
    }
    if usage.loopback_mb_s.is_some() {
        println!(
            "Network (loopback): {} MB/s, {} new connections/s, {} open, {} retransmits, {} dropped",
            number(usage.loopback_mb_s, 0),
            number(usage.new_connections_s, 1),
            number(usage.open_connections, 0),
            number(usage.retransmits, 0),
            number(usage.listen_drops, 0)
        );
    }
    if let Some(cache) = &usage.subgraph_cache {
        println!(
            "Subgraph requests: {}, {:.1}% answered from memory",
            cache.requests,
            cache.hits_pct()
        );
    }
}

impl Bottleneck {
    pub fn print(&self) {
        match &self.reason {
            None => println!("Limited by: {}", self.limited_by.name()),
            Some(reason) => println!(
                "Limited by: {}. Not ranked: {reason}",
                self.limited_by.name()
            ),
        }
        for warning in &self.warnings {
            println!("WARN: {warning}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn machine() -> Machine {
        Machine {
            gateway_cpus: vec![3],
            subgraphs_cpus: vec![1, 2],
            k6_cpus: vec![0],
            ..Default::default()
        }
    }

    fn usage(gateway: f64, subgraphs: f64, k6: f64) -> Usage {
        let role = |busy| RoleUsage {
            busy_pct: Some(busy),
            ..Default::default()
        };
        Usage {
            gateway: role(gateway),
            subgraphs: role(subgraphs),
            k6: role(k6),
            ..Default::default()
        }
    }

    fn label(gateway: f64, subgraphs: f64, k6: f64) -> (LimitedBy, bool) {
        let b = classify(Some(&usage(gateway, subgraphs, k6)), Some(&machine()), 1.0);
        assert_eq!(b.ranked, b.reason.is_none());
        (b.limited_by, b.ranked)
    }

    #[test]
    fn labels_what_was_at_its_limit() {
        assert_eq!(label(99.0, 60.0, 50.0), (LimitedBy::Gateway, true));
        assert_eq!(label(95.0, 75.0, 75.0), (LimitedBy::Gateway, true));
        assert_eq!(label(99.0, 60.0, 80.0), (LimitedBy::Gateway, false));
        assert_eq!(label(80.0, 97.0, 90.0), (LimitedBy::Subgraphs, false));
        // Both at their limit, as in the first CI run of Hive Router.
        assert_eq!(label(96.0, 100.0, 65.0), (LimitedBy::Subgraphs, false));
        assert_eq!(label(99.0, 94.9, 65.0), (LimitedBy::Gateway, false));
        assert_eq!(label(80.0, 60.0, 96.0), (LimitedBy::K6, false));
        // A gateway that can't use all of its CPUs, for example.
        assert_eq!(label(50.0, 40.0, 30.0), (LimitedBy::Unknown, false));
    }

    #[test]
    fn does_not_rank_runs_it_cannot_judge() {
        let good = usage(99.0, 50.0, 50.0);
        let ranked = |usage: Option<&Usage>, machine: Option<&Machine>, success: f64| {
            classify(usage, machine, success).ranked
        };
        assert!(ranked(Some(&good), Some(&machine()), 1.0));
        assert!(!ranked(Some(&good), Some(&machine()), 0.9999));
        assert!(!ranked(None, Some(&machine()), 1.0));
        assert!(!ranked(Some(&good), None, 1.0));

        let not_pinned = Machine::default();
        assert!(!ranked(Some(&good), Some(&not_pinned), 1.0));

        let mut disturbed = good.clone();
        disturbed.gateway.steal_pct = Some(4.9);
        assert!(ranked(Some(&disturbed), Some(&machine()), 1.0));
        disturbed.gateway.steal_pct = Some(5.0);
        assert!(!ranked(Some(&disturbed), Some(&machine()), 1.0));
        disturbed.gateway.steal_pct = None;
        disturbed.gateway.other_pct = Some(8.0);
        assert!(!ranked(Some(&disturbed), Some(&machine()), 1.0));

        let mut shared = machine();
        shared.k6_cpus = vec![3];
        let b = classify(Some(&good), Some(&shared), 1.0);
        assert_eq!(b.reason.unwrap(), "the gateway shares CPUs with k6");
    }

    #[test]
    fn warns_when_the_subgraphs_did_not_answer_from_memory() {
        let warnings = |hits, mismatches| {
            let mut usage = usage(99.0, 50.0, 50.0);
            usage.subgraph_cache = Some(SubgraphCache {
                requests: 1000,
                hits,
                mismatches,
            });
            classify(Some(&usage), Some(&machine()), 1.0).warnings
        };
        assert!(warnings(990, 0).is_empty());
        assert_eq!(
            warnings(250, 3),
            [
                "the subgraphs answered only 25% of the requests from memory",
                "3 subgraph responses changed between identical requests",
            ]
        );
    }

    #[test]
    fn averages_only_the_measured_part() {
        let mut raw = crate::monitor::header();
        let columns = raw.split(',').count();
        // Seconds, VUs and the gateway's CPU; the rest is 1.
        for (seconds, vus, cpu) in [
            ("1", "", "500"),
            ("2", "0", "500"),
            ("3", "50", "500"), // also covers the end of the setup
            ("4", "50", "90"),
            ("6", "", "99"), // took two seconds, and k6's API didn't answer
            ("7", "50", "90"),
            ("8", "0", "500"),
        ] {
            raw.push_str(&format!("\n{seconds},{vus},{cpu}"));
            raw.push_str(&",1".repeat(columns - 3));
        }
        // Half a row, from a killed monitor.
        raw.push_str("\n9,50,5");

        let usage = parse(&raw).unwrap();
        assert_eq!(usage.gateway.cpu_pct, (90.0 + 2.0 * 99.0 + 90.0) / 4.0);
        assert_eq!(usage.gateway.cpu_max_pct, 99.0);
        assert_eq!(usage.retransmits, Some(3.0));
    }

    #[test]
    fn copes_with_missing_values() {
        // macOS: only CPU and memory. Planning: no VUs either.
        let columns = crate::monitor::header();
        let row: Vec<&str> = columns
            .split(',')
            .map(|c| match c {
                "Seconds" => "1",
                c if c.ends_with("_CPU") || c.ends_with("_RSS_KB") => "1024",
                _ => "",
            })
            .collect();
        let usage = parse(&format!("{columns}\n{}\n", row.join(","))).unwrap();
        assert_eq!(usage.gateway.rss_max_mb, 1.0);
        assert_eq!(usage.gateway.busy_pct, None);
        assert_eq!(usage.retransmits, None);

        assert!(parse(&columns).is_none());
        assert!(parse("").is_none());
        // k6 never started its VUs.
        assert!(parse(&format!("Seconds,VUs\n1,0\n2,0")).is_none());
    }
}
