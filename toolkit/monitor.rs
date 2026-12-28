//! `toolkit monitor`: samples the gateway, the subgraphs, k6 and the machine
//! once per second until it is stopped or the gateway exits.
//!
//! Every value comes from a cumulative counter, so a sample covers the whole
//! second before it. On Linux everything is read from /proc and /sys. On macOS
//! only CPU time and memory are available, from `ps`.

use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::hash::Hash;
use std::io::{Read, Write};
use std::net::TcpStream;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{Duration, Instant};

use sonic_rs::{JsonContainerTrait, JsonValueTrait};

pub const ROLES: [&str; 3] = ["Gateway", "Subgraphs", "K6"];

/// Columns of resources.csv that exist once per role, prefixed with its name.
const ROLE_COLUMNS: [&str; 8] = [
    // CPU time of the role's processes; 100 is one logical CPU.
    "CPU",
    "RSS_KB",
    // Share of the role's pinned CPUs that was not idle, 0 to 100.
    "Busy",
    // Share of the role's pinned CPUs used by processes outside the role.
    "Other",
    // Share of the role's pinned CPUs that the hypervisor gave to someone else.
    "Steal",
    // Threads that were ready to run but waiting for a CPU, on average.
    "Waiting",
    "Voluntary_Switches_s",
    "Involuntary_Switches_s",
];

const MACHINE_COLUMNS: [&str; 8] = [
    // Share of the time in which at least one thread on the machine waited for a CPU.
    "Pressure",
    // Share of the time in which a cgroup CPU quota stopped us.
    "Throttled",
    "Loopback_MB_s",
    "New_Connections_s",
    "Open_Connections",
    "Retransmits",
    "Listen_Drops",
    "Mem_Available_MB",
];

enum Gateway {
    Group(u32),
    Tree(u32),
}

struct Options {
    gateway: Gateway,
    subgraphs: u32,
    k6: u32,
    /// Pinned logical CPUs per role; empty when the role isn't pinned.
    cpus: [Vec<u32>; 3],
    k6_api: Option<String>,
    dir: PathBuf,
}

impl Options {
    fn parse(args: &[String]) -> Result<Self, String> {
        let flags = crate::parse_flags(args)?;
        let pid = |name: &str| -> Result<Option<u32>, String> {
            flags
                .get(name)
                .map(|v| v.parse().map_err(|_| format!("--{name}: not a pid: {v}")))
                .transpose()
        };
        let gateway = match (pid("gateway-pgid")?, pid("gateway-pid")?) {
            (Some(pgid), _) => Gateway::Group(pgid),
            (None, Some(pid)) => Gateway::Tree(pid),
            _ => return Err("--gateway-pgid or --gateway-pid is required".into()),
        };
        Ok(Options {
            gateway,
            subgraphs: pid("subgraphs-pid")?.ok_or("--subgraphs-pid is required")?,
            k6: pid("k6-pid")?.ok_or("--k6-pid is required")?,
            cpus: crate::role_cpus(&flags)?,
            k6_api: flags.get("k6-api").cloned(),
            dir: PathBuf::from(flags.get("dir").ok_or("--dir is required")?),
        })
    }
}

#[derive(Debug, PartialEq)]
struct Process {
    pid: u32,
    ppid: u32,
    pgid: u32,
    cpu_seconds: f64,
    rss_kb: u64,
}

/// Counters of one thread: voluntary switches, involuntary switches and
/// nanoseconds spent waiting for a CPU.
type ThreadCounters = [u64; 3];

#[derive(Default)]
struct RoleSample {
    /// CPU seconds per pid.
    cpu: HashMap<u32, f64>,
    rss_kb: u64,
    threads: Option<HashMap<u32, ThreadCounters>>,
}

/// Jiffies of one logical CPU, from /proc/stat: user, nice, system, idle,
/// iowait, irq, softirq, steal.
type CpuTicks = [u64; 8];

#[derive(Default)]
struct MachineSample {
    cpus: HashMap<u32, CpuTicks>,
    pressure_us: Option<u64>,
    /// Throttled time per cgroup level, from our own cgroup up to the root.
    throttled_us: Vec<u64>,
    loopback_bytes: Option<u64>,
    new_connections: Option<u64>,
    open_connections: Option<u64>,
    retransmits: Option<u64>,
    listen_drops: Option<u64>,
    mem_available_kb: Option<u64>,
}

struct Sample {
    at: Instant,
    roles: [RoleSample; 3],
    machine: MachineSample,
}

enum Source {
    Linux(Linux),
    Ps,
}

impl Source {
    fn detect() -> Self {
        if cfg!(target_os = "linux") {
            Source::Linux(Linux::new())
        } else {
            Source::Ps
        }
    }

    fn sample(&self, options: &Options) -> Sample {
        let at = Instant::now();
        let machine = match self {
            Source::Linux(linux) => linux.machine(),
            Source::Ps => MachineSample::default(),
        };
        let processes = match self {
            Source::Linux(linux) => linux.processes(),
            Source::Ps => ps_processes(),
        };
        let role = |pids: HashSet<u32>| {
            let mut sample = RoleSample::default();
            for process in processes.iter().filter(|p| pids.contains(&p.pid)) {
                sample.cpu.insert(process.pid, process.cpu_seconds);
                sample.rss_kb += process.rss_kb;
            }
            if let Source::Linux(linux) = self {
                sample.threads = Some(linux.threads(sample.cpu.keys()));
            }
            sample
        };
        let gateway = match options.gateway {
            Gateway::Group(pgid) => processes
                .iter()
                .filter(|p| p.pgid == pgid)
                .map(|p| p.pid)
                .collect(),
            Gateway::Tree(pid) => tree(&processes, pid),
        };
        Sample {
            at,
            roles: [
                role(gateway),
                role(HashSet::from([options.subgraphs])),
                role(HashSet::from([options.k6])),
            ],
            machine,
        }
    }
}

/// The process and all of its descendants.
fn tree(processes: &[Process], root: u32) -> HashSet<u32> {
    let mut found = HashSet::new();
    let mut queue = vec![root];
    while let Some(pid) = queue.pop() {
        if processes.iter().any(|p| p.pid == pid) && found.insert(pid) {
            queue.extend(processes.iter().filter(|p| p.ppid == pid).map(|p| p.pid));
        }
    }
    found
}

fn ps_processes() -> Vec<Process> {
    let output = Command::new("ps")
        .args(["-A", "-o", "pid=,ppid=,pgid=,rss=,time="])
        .output();
    output
        .map(|o| parse_ps(&String::from_utf8_lossy(&o.stdout)))
        .unwrap_or_default()
}

fn parse_ps(raw: &str) -> Vec<Process> {
    raw.lines()
        .filter_map(|line| {
            let fields: Vec<&str> = line.split_whitespace().collect();
            let [pid, ppid, pgid, rss, time] = fields[..] else {
                return None;
            };
            // [hours:]minutes:seconds.hundredths
            let mut cpu_seconds = 0.0;
            for part in time.split(':') {
                cpu_seconds = cpu_seconds * 60.0 + part.parse::<f64>().ok()?;
            }
            Some(Process {
                pid: pid.parse().ok()?,
                ppid: ppid.parse().ok()?,
                pgid: pgid.parse().ok()?,
                cpu_seconds,
                rss_kb: rss.parse().ok()?,
            })
        })
        .collect()
}

struct Linux {
    proc: PathBuf,
    cgroup: PathBuf,
    ticks_per_second: f64,
    page_kb: u64,
}

impl Linux {
    fn new() -> Self {
        let getconf = |name: &str| -> Option<u64> {
            let output = Command::new("getconf").arg(name).output().ok()?;
            String::from_utf8_lossy(&output.stdout).trim().parse().ok()
        };
        Linux {
            proc: "/proc".into(),
            cgroup: "/sys/fs/cgroup".into(),
            ticks_per_second: getconf("CLK_TCK").unwrap_or(100) as f64,
            page_kb: getconf("PAGESIZE").unwrap_or(4096) / 1024,
        }
    }

    fn read(&self, path: &str) -> Option<String> {
        std::fs::read_to_string(self.proc.join(path)).ok()
    }

    fn processes(&self) -> Vec<Process> {
        numeric_entries(&self.proc)
            .filter_map(|pid| {
                parse_process(
                    pid,
                    &self.read(&format!("{pid}/stat"))?,
                    self.ticks_per_second,
                    self.page_kb,
                )
            })
            .collect()
    }

    fn threads<'a>(&self, pids: impl Iterator<Item = &'a u32>) -> HashMap<u32, ThreadCounters> {
        let mut threads = HashMap::new();
        for pid in pids {
            let tasks = format!("{pid}/task");
            for tid in numeric_entries(&self.proc.join(&tasks)) {
                // The thread can exit between listing and reading it.
                let Some(status) = self.read(&format!("{tasks}/{tid}/status")) else {
                    continue;
                };
                let switches = |name| labelled(&status, name).unwrap_or(0);
                // "<ns on a CPU> <ns waiting for a CPU> <timeslices>"
                let waiting = self
                    .read(&format!("{tasks}/{tid}/schedstat"))
                    .and_then(|raw| raw.split_whitespace().nth(1)?.parse().ok())
                    .unwrap_or(0);
                threads.insert(
                    tid,
                    [
                        switches("voluntary_ctxt_switches"),
                        switches("nonvoluntary_ctxt_switches"),
                        waiting,
                    ],
                );
            }
        }
        threads
    }

    fn machine(&self) -> MachineSample {
        let snmp = self.read("net/snmp").unwrap_or_default();
        let netstat = self.read("net/netstat").unwrap_or_default();
        MachineSample {
            cpus: parse_cpu_ticks(&self.read("stat").unwrap_or_default()),
            pressure_us: self
                .read("pressure/cpu")
                .and_then(|raw| parse_pressure(&raw)),
            throttled_us: self.throttled(),
            loopback_bytes: self
                .read("net/dev")
                .and_then(|raw| parse_loopback_bytes(&raw)),
            new_connections: net_counter(&snmp, "Tcp", "ActiveOpens"),
            open_connections: net_counter(&snmp, "Tcp", "CurrEstab"),
            retransmits: net_counter(&snmp, "Tcp", "RetransSegs"),
            listen_drops: net_counter(&netstat, "TcpExt", "ListenDrops"),
            mem_available_kb: self
                .read("meminfo")
                .and_then(|raw| labelled(&raw, "MemAvailable")),
        }
    }

    /// A quota can sit on any level above us, so read all of them (cgroup v2).
    fn throttled(&self) -> Vec<u64> {
        let Some(own) = self.read("self/cgroup") else {
            return Vec::new();
        };
        let Some(path) = own.lines().find_map(|l| l.strip_prefix("0::/")) else {
            return Vec::new();
        };
        let own = self.cgroup.join(path);
        own.ancestors()
            .take_while(|level| level.starts_with(&self.cgroup))
            .filter_map(|level| {
                let raw = std::fs::read_to_string(level.join("cpu.stat")).ok()?;
                raw.lines()
                    .find_map(|l| l.strip_prefix("throttled_usec "))?
                    .trim()
                    .parse()
                    .ok()
            })
            .collect()
    }
}

/// Entries of a directory that are named with a number: pids and thread ids.
fn numeric_entries(dir: &Path) -> impl Iterator<Item = u32> {
    std::fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|entry| entry.file_name().to_str()?.parse().ok())
}

/// Parses /proc/<pid>/stat.
fn parse_process(pid: u32, raw: &str, ticks_per_second: f64, page_kb: u64) -> Option<Process> {
    // The command name can contain spaces and parentheses; skip past it.
    let fields: Vec<&str> = raw[raw.rfind(')')? + 1..].split_whitespace().collect();
    let field = |i: usize| fields.get(i)?.parse::<u64>().ok();
    Some(Process {
        pid,
        ppid: field(1)? as u32,
        pgid: field(2)? as u32,
        cpu_seconds: (field(11)? + field(12)?) as f64 / ticks_per_second,
        rss_kb: field(21)? * page_kb,
    })
}

/// Reads "<name>:  <number> [unit]" lines, as in status and meminfo.
fn labelled(raw: &str, name: &str) -> Option<u64> {
    raw.lines()
        .find_map(|line| line.strip_prefix(name)?.strip_prefix(':'))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

fn parse_cpu_ticks(raw: &str) -> HashMap<u32, CpuTicks> {
    raw.lines()
        .filter_map(|line| {
            let mut fields = line.strip_prefix("cpu")?.split_whitespace();
            // The first line, "cpu  ...", is the total. It has no number and
            // would be read as a CPU id, so require the id to follow directly.
            if line.as_bytes().get(3)?.is_ascii_whitespace() {
                return None;
            }
            let cpu = fields.next()?.parse().ok()?;
            let mut ticks = CpuTicks::default();
            for tick in ticks.iter_mut() {
                *tick = fields.next()?.parse().ok()?;
            }
            Some((cpu, ticks))
        })
        .collect()
}

/// "some avg10=0.00 avg60=0.00 avg300=0.00 total=<microseconds>"
fn parse_pressure(raw: &str) -> Option<u64> {
    raw.lines()
        .find(|line| line.starts_with("some "))?
        .split("total=")
        .nth(1)?
        .trim()
        .parse()
        .ok()
}

fn parse_loopback_bytes(raw: &str) -> Option<u64> {
    raw.lines()
        .find_map(|line| line.trim_start().strip_prefix("lo:"))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

/// /proc/net/{snmp,netstat} have a line with names and one with values per
/// group. Which columns there are depends on the kernel, so look them up.
fn net_counter(raw: &str, group: &str, name: &str) -> Option<u64> {
    let mut lines = raw
        .lines()
        .filter_map(|line| line.strip_prefix(group)?.strip_prefix(':'));
    let column = lines.next()?.split_whitespace().position(|n| n == name)?;
    lines.next()?.split_whitespace().nth(column)?.parse().ok()
}

/// How much per-process or per-thread counters grew. Something that appeared
/// since the last sample counts in full; something that exited doesn't count.
fn growth<K: Hash + Eq, V: Copy>(
    before: &HashMap<K, V>,
    after: &HashMap<K, V>,
    value: impl Fn(V) -> f64,
) -> f64 {
    after
        .iter()
        .map(|(key, now)| value(*now) - before.get(key).map_or(0.0, |v| value(*v)))
        .sum::<f64>()
        .max(0.0)
}

fn counter_growth(before: Option<u64>, after: Option<u64>) -> Option<f64> {
    Some(after?.saturating_sub(before?) as f64)
}

/// Shares of the given CPUs' time, in percent: busy, used by processes that
/// don't belong to the role, stolen by the hypervisor.
fn cpu_shares(
    cpus: &[u32],
    before: &HashMap<u32, CpuTicks>,
    after: &HashMap<u32, CpuTicks>,
    role_cpu_pct: f64,
) -> Option<[f64; 3]> {
    if cpus.is_empty() {
        return None;
    }
    let mut ticks = [0.0; 8];
    for cpu in cpus {
        let (before, after) = (before.get(cpu)?, after.get(cpu)?);
        for i in 0..8 {
            ticks[i] += after[i].saturating_sub(before[i]) as f64;
        }
    }
    let [user, nice, system, idle, iowait, _irq, _softirq, steal] = ticks;
    let total: f64 = ticks.iter().sum();
    if total == 0.0 {
        return None;
    }
    let share = |ticks: f64| ticks / total * 100.0;
    let role = role_cpu_pct / cpus.len() as f64;
    Some([
        100.0 - share(idle + iowait),
        (share(user + nice + system) - role).max(0.0),
        share(steal),
    ])
}

/// One row of resources.csv, without the time and the VUs.
fn row(options: &Options, before: &Sample, after: &Sample) -> Vec<Option<f64>> {
    let seconds = (after.at - before.at).as_secs_f64();
    let mut row = Vec::new();
    for role in 0..ROLES.len() {
        let (was, is) = (&before.roles[role], &after.roles[role]);
        let cpu = growth(&was.cpu, &is.cpu, |v| v) / seconds * 100.0;
        let shares = cpu_shares(
            &options.cpus[role],
            &before.machine.cpus,
            &after.machine.cpus,
            cpu,
        );
        let thread = |counter: usize| {
            let (was, is) = (was.threads.as_ref()?, is.threads.as_ref()?);
            Some(growth(was, is, |v| v[counter] as f64) / seconds)
        };
        row.extend([
            Some(cpu),
            Some(is.rss_kb as f64),
            shares.map(|s| s[0]),
            shares.map(|s| s[1]),
            shares.map(|s| s[2]),
            thread(2).map(|ns| ns / 1e9),
            thread(0),
            thread(1),
        ]);
    }

    let (was, is) = (&before.machine, &after.machine);
    let throttled_us = was
        .throttled_us
        .iter()
        .zip(&is.throttled_us)
        .map(|(was, is)| is.saturating_sub(*was))
        .max();
    let share_of_time = |us: f64| (us / 1e6 / seconds * 100.0).min(100.0);
    row.extend([
        counter_growth(was.pressure_us, is.pressure_us).map(share_of_time),
        throttled_us.map(|us| us as f64).map(share_of_time),
        counter_growth(was.loopback_bytes, is.loopback_bytes).map(|b| b / 1e6 / seconds),
        counter_growth(was.new_connections, is.new_connections).map(|n| n / seconds),
        is.open_connections.map(|n| n as f64),
        counter_growth(was.retransmits, is.retransmits),
        counter_growth(was.listen_drops, is.listen_drops),
        is.mem_available_kb.map(|kb| kb as f64 / 1024.0),
    ]);
    row
}

struct K6Metrics {
    vus: f64,
    requests: f64,
    /// Average since the start of the run.
    rps: f64,
    /// How long all requests took together.
    total_ms: f64,
    success_rate: f64,
}

/// Reads k6's REST API. None while k6 is starting or after it exited.
fn k6_metrics(address: &str) -> Option<K6Metrics> {
    let timeout = Duration::from_millis(800);
    let mut stream = TcpStream::connect_timeout(&address.parse().ok()?, timeout).ok()?;
    stream.set_read_timeout(Some(timeout)).ok()?;
    // With HTTP/1.0 the body is not chunked and ends with the connection.
    write!(
        stream,
        "GET /v1/metrics HTTP/1.0\r\nHost: {address}\r\n\r\n"
    )
    .ok()?;
    let mut response = String::new();
    stream.read_to_string(&mut response).ok()?;
    let (head, body) = response.split_once("\r\n\r\n")?;
    if head.split_whitespace().nth(1) != Some("200") {
        return None;
    }
    parse_k6_metrics(body)
}

fn parse_k6_metrics(body: &str) -> Option<K6Metrics> {
    let body: sonic_rs::Value = sonic_rs::from_str(body).ok()?;
    let metrics = body.get("data")?.as_array()?;
    let value = |id: &str, stat: &str| {
        metrics
            .iter()
            .find(|m| m.get("id").and_then(|v| v.as_str()) == Some(id))?
            .get("attributes")?
            .get("sample")?
            .get(stat)?
            .as_f64()
    };
    let requests = value("http_reqs", "count").unwrap_or(0.0);
    Some(K6Metrics {
        vus: value("vus", "value").unwrap_or(0.0),
        requests,
        rps: value("http_reqs", "rate").unwrap_or(0.0),
        total_ms: value("http_req_duration", "avg").unwrap_or(0.0) * requests,
        success_rate: value("success_rate", "rate").unwrap_or(1.0),
    })
}

/// Virtual users that were active during the last `seconds`.
///
/// At a fixed rate, a user is only active for the few milliseconds of its
/// request, so k6 reports 0 for most samples. If the requests kept coming, there
/// was at least one. Clearly fewer than usual means that k6 stopped in between.
fn active_vus(k6: &K6Metrics, requests_before: f64, seconds: f64) -> f64 {
    let expected = k6.rps * seconds;
    if k6.vus == 0.0 && expected > 0.0 && k6.requests - requests_before >= expected * 0.8 {
        return 1.0;
    }
    k6.vus
}

/// k6 only reports totals since the start of the run. This remembers them from
/// the last time it answered, which can be more than one sample ago.
#[derive(Default)]
struct K6Totals(Option<(Instant, f64, f64)>);

impl K6Totals {
    /// Requests per second since the last answer, and their average duration in
    /// ms. None for the first one. Corrects the number of active users.
    fn since(&mut self, k6: &mut K6Metrics, at: Instant) -> Option<(f64, Option<f64>)> {
        let (before, requests_before, ms_before) =
            self.0.replace((at, k6.requests, k6.total_ms))?;
        let seconds = (at - before).as_secs_f64();
        k6.vus = active_vus(k6, requests_before, seconds);
        let requests = k6.requests - requests_before;
        let avg_ms = (requests > 0.0).then(|| (k6.total_ms - ms_before) / requests);
        Some((requests / seconds, avg_ms))
    }
}

pub fn header() -> String {
    let mut columns = vec!["Seconds".to_string(), "VUs".to_string()];
    for role in ROLES {
        columns.extend(ROLE_COLUMNS.iter().map(|c| format!("{role}_{c}")));
    }
    columns.extend(MACHINE_COLUMNS.iter().map(|c| c.to_string()));
    columns.join(",")
}

pub fn run(args: &[String]) -> Result<(), String> {
    let options = Options::parse(args)?;
    let source = Source::detect();
    let interval = Duration::from_secs(1);

    let create = |name: &str, header: &str| -> Result<File, String> {
        let path = options.dir.join(name);
        let mut file =
            File::create(&path).map_err(|e| format!("Unable to write {}: {e}", path.display()))?;
        writeln!(file, "{header}").map_err(|e| e.to_string())?;
        Ok(file)
    };
    // The last two columns have to stay the last: `toolkit report` reads them.
    let mut data = create(
        "data.csv",
        "Seconds,VUs,RPS,Avg_ms,Req_success_rate,Total_CPU,Total_RSS_KB",
    )?;
    let mut resources = create("resources.csv", &header())?;

    let mut before = source.sample(&options);
    let start = before.at;
    let mut tick = 0;
    let mut k6_totals = K6Totals::default();
    loop {
        // Skip the seconds we missed instead of sampling twice in a row.
        tick = (start.elapsed().as_secs() as u32).max(tick) + 1;
        std::thread::sleep((start + interval * tick).saturating_duration_since(Instant::now()));

        let after = source.sample(&options);
        if after.roles[0].cpu.is_empty() {
            println!("The gateway has exited. Stopping the monitor.");
            return Ok(());
        }
        let mut k6 = options.k6_api.as_deref().and_then(k6_metrics);
        let latest = k6.as_mut().and_then(|k6| k6_totals.since(k6, after.at));
        let row = row(&options, &before, &after);

        let mut line = format!("{:.3},", (after.at - start).as_secs_f64());
        if let Some(k6) = &k6 {
            line.push_str(&k6.vus.to_string());
        }
        for value in &row {
            line.push(',');
            if let Some(value) = value {
                line.push_str(&format!("{value:.2}"));
            }
        }
        // One write per row, so stopping the monitor never leaves half a row.
        line.push('\n');
        resources
            .write_all(line.as_bytes())
            .map_err(|e| e.to_string())?;

        if let Some((k6, (rps, avg_ms))) = k6.filter(|k6| k6.vus > 0.0).zip(latest) {
            let line = format!(
                "{tick},{},{rps:.2},{},{},{:.2},{}\n",
                k6.vus,
                avg_ms.map_or(String::new(), |ms| format!("{ms:.3}")),
                k6.success_rate,
                row[0].unwrap_or(0.0),
                after.roles[0].rss_kb
            );
            data.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
        }
        before = after;
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const STAT: &str =
        "4242 (a (b) c) S 1 4200 4200 0 -1 4194304 100 0 0 0 250 50 0 0 20 0 8 0 1000 \
                        123456789 2560 18446744073709551615 1 1 0 0 0 0 0 0 0 0 0 0 17 3 0 0 0 0 0";

    #[test]
    fn reads_a_process_with_parentheses_in_its_name() {
        assert_eq!(
            parse_process(4242, STAT, 100.0, 4),
            Some(Process {
                pid: 4242,
                ppid: 1,
                pgid: 4200,
                cpu_seconds: 3.0,
                rss_kb: 10240,
            })
        );
    }

    #[test]
    fn reads_ps_output() {
        let processes = parse_ps("  1     0     1  1024   1:02.50\n 77 1 77 2048 1:00:00.25\n");
        assert_eq!(processes[0].cpu_seconds, 62.5);
        assert_eq!(processes[1].cpu_seconds, 3600.25);
        assert_eq!(processes[1].rss_kb, 2048);
    }

    #[test]
    fn finds_grandchildren() {
        let raw = "10 1 10 1 0:00.00\n11 10 10 1 0:00.00\n12 11 10 1 0:00.00\n13 1 13 1 0:00.00";
        assert_eq!(tree(&parse_ps(raw), 10), HashSet::from([10, 11, 12]));
    }

    #[test]
    fn reads_counters_by_name() {
        let snmp = "Ip: Forwarding\nIp: 1\n\
                    Tcp: ActiveOpens CurrEstab RetransSegs\nTcp: 10 -1 30\n\
                    TcpExt: ListenDrops\nTcpExt: 7";
        assert_eq!(net_counter(snmp, "Tcp", "RetransSegs"), Some(30));
        assert_eq!(net_counter(snmp, "TcpExt", "ListenDrops"), Some(7));
        assert_eq!(net_counter(snmp, "Tcp", "Missing"), None);
        assert_eq!(
            parse_pressure("some avg10=1.00 avg60=0.00 avg300=0.00 total=1234\nfull total=9"),
            Some(1234)
        );
        assert_eq!(
            parse_loopback_bytes("Inter-|\n face |bytes\n  eth0: 5 1\n    lo: 987 6 0"),
            Some(987)
        );
    }

    #[test]
    fn splits_the_time_of_pinned_cpus() {
        let before = parse_cpu_ticks("cpu  9 9 9 9 9 9 9 9 0 0\ncpu2 0 0 0 0 0 0 0 0 0 0\n");
        assert_eq!(before.len(), 1);
        // 60 user, 20 system, 5 idle, 5 softirq, 10 steal
        let after = parse_cpu_ticks("cpu2 60 0 20 5 0 0 5 10 0 0\nintr 1");
        let [busy, other, steal] = cpu_shares(&[2], &before, &after, 70.0).unwrap();
        assert_eq!((busy, other, steal), (95.0, 10.0, 10.0));
        assert!(cpu_shares(&[], &before, &after, 70.0).is_none());
        assert!(cpu_shares(&[3], &before, &after, 70.0).is_none());
    }

    #[test]
    fn counts_only_growth() {
        let before = HashMap::from([(1, 100), (2, 50)]);
        // 1 grew by 10, 2 exited, 3 is new.
        let after = HashMap::from([(1, 110), (3, 5)]);
        assert_eq!(growth(&before, &after, |v| v as f64), 15.0);
    }

    #[test]
    fn reads_the_k6_api() {
        let body = r#"{"data":[
            {"type":"metrics","id":"vus","attributes":{"sample":{"value":50}}},
            {"type":"metrics","id":"http_reqs","attributes":{"sample":{"count":10,"rate":12.5}}},
            {"type":"metrics","id":"http_req_duration","attributes":{"sample":{"avg":3.5}}}
        ]}"#;
        let metrics = parse_k6_metrics(body).unwrap();
        assert_eq!((metrics.vus, metrics.rps), (50.0, 12.5));
        assert_eq!((metrics.requests, metrics.success_rate), (10.0, 1.0));
        assert_eq!(metrics.total_ms, 35.0);
    }

    #[test]
    fn turns_totals_into_rates() {
        let metrics = |requests, total_ms| K6Metrics {
            vus: 50.0,
            requests,
            rps: 10.0,
            total_ms,
            success_rate: 1.0,
        };
        let start = Instant::now();
        let at = |seconds| start + Duration::from_secs(seconds);
        let mut totals = K6Totals::default();
        assert_eq!(totals.since(&mut metrics(4.0, 10.0), at(1)), None);
        assert_eq!(
            totals.since(&mut metrics(10.0, 40.0), at(2)),
            Some((6.0, Some(5.0)))
        );
        // k6 didn't answer at second 3.
        assert_eq!(
            totals.since(&mut metrics(22.0, 88.0), at(4)),
            Some((6.0, Some(4.0)))
        );
        assert_eq!(
            totals.since(&mut metrics(22.0, 88.0), at(5)),
            Some((0.0, None))
        );
    }

    #[test]
    fn notices_requests_at_a_fixed_rate() {
        let active = |vus, requests, before| {
            let k6 = K6Metrics {
                vus,
                requests,
                rps: 50.0,
                total_ms: requests,
                success_rate: 1.0,
            };
            active_vus(&k6, before, 1.0)
        };
        assert_eq!(active(50.0, 500.0, 450.0), 50.0);
        assert_eq!(active(0.0, 500.0, 451.0), 1.0);
        // The last second, in which k6 stopped, and the one after it.
        assert_eq!(active(0.0, 520.0, 500.0), 0.0);
        assert_eq!(active(0.0, 520.0, 520.0), 0.0);
    }

    #[test]
    fn reads_proc_and_cgroup_files() {
        let root = std::env::temp_dir().join(format!("toolkit-proc-{}", std::process::id()));
        let write = |path: &str, content: &str| {
            let path = root.join(path);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(path, content).unwrap();
        };
        write("proc/4242/stat", STAT);
        for (tid, switches) in [("4242", "5"), ("4243", "7")] {
            write(
                &format!("proc/4242/task/{tid}/status"),
                &format!("Name:\tx\nvoluntary_ctxt_switches:\t{switches}\nnonvoluntary_ctxt_switches:\t1\n"),
            );
            write(&format!("proc/4242/task/{tid}/schedstat"), "10 2000 3\n");
        }
        write("proc/meminfo", "MemTotal: 9 kB\nMemAvailable:    2048 kB\n");
        write("proc/self/cgroup", "0::/a/b\n");
        write("cgroup/cpu.stat", "usage_usec 5\n");
        write("cgroup/a/cpu.stat", "usage_usec 5\nthrottled_usec 40\n");
        write("cgroup/a/b/cpu.stat", "usage_usec 5\nthrottled_usec 0\n");

        let linux = Linux {
            proc: root.join("proc"),
            cgroup: root.join("cgroup"),
            ticks_per_second: 100.0,
            page_kb: 4,
        };
        let processes = linux.processes();
        let threads = linux.threads([4242].iter());
        let machine = linux.machine();
        std::fs::remove_dir_all(&root).unwrap();

        assert_eq!(processes.len(), 1);
        assert_eq!(processes[0].pgid, 4200);
        assert_eq!(threads[&4243], [7, 1, 2000]);
        assert_eq!(machine.throttled_us, [0, 40]);
        assert_eq!(machine.mem_available_kb, Some(2048));
        assert_eq!(machine.pressure_us, None);
    }

    /// The other tests use made-up files. This one reads the real ones, on Linux.
    #[test]
    #[cfg(target_os = "linux")]
    fn samples_a_real_linux_machine() {
        let linux = Linux::new();
        let own = std::process::id();
        let options = Options {
            gateway: Gateway::Tree(own),
            subgraphs: own,
            k6: own,
            cpus: [vec![0], vec![0], vec![0]],
            k6_api: None,
            dir: ".".into(),
        };
        let source = Source::Linux(linux);
        let before = source.sample(&options);
        let until = Instant::now() + Duration::from_millis(500);
        while Instant::now() < until {}
        let after = source.sample(&options);

        let row = row(&options, &before, &after);
        let columns = header();
        let columns: Vec<&str> = columns.split(',').skip(2).collect();
        assert_eq!(columns.len(), row.len());
        let value = |name: &str| row[columns.iter().position(|c| *c == name).unwrap()];
        println!("{:?}", columns.iter().zip(&row).collect::<Vec<_>>());

        // Every benchmark waits for this test, so don't expect much of the
        // CPU time we get on a shared runner.
        assert!(value("Gateway_CPU").unwrap() > 0.0);
        assert!(value("Gateway_RSS_KB").unwrap() > 0.0);
        for name in [
            "Gateway_Busy",
            "Gateway_Steal",
            "Gateway_Voluntary_Switches_s",
            "Loopback_MB_s",
            "New_Connections_s",
            "Open_Connections",
            "Retransmits",
            "Listen_Drops",
            "Mem_Available_MB",
        ] {
            assert!(value(name).is_some(), "{name} is missing");
        }
    }
}
