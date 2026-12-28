//! `toolkit machine`: records what the benchmark ran on, and which CPUs each
//! role got, in machine.json.

use std::collections::BTreeSet;
use std::path::Path;
use std::process::Command;

use serde::{Deserialize, Serialize};

/// Order: gateway, subgraphs, k6.
pub const ROLE_NAMES: [&str; 3] = ["gateway", "subgraphs", "k6"];

#[derive(Serialize, Deserialize, Clone, Default)]
pub struct Machine {
    /// When the test started, in UTC.
    pub date: Option<String>,
    /// The GitHub Actions run.
    pub run_url: Option<String>,
    pub os: Option<String>,
    pub kernel: Option<String>,
    pub arch: String,
    pub cpu_model: Option<String>,
    pub logical_cpus: Option<usize>,
    pub physical_cores: Option<usize>,
    /// The CPU reports that it runs under a hypervisor.
    pub virtual_machine: Option<bool>,
    /// The CPU may run faster than its base clock while it is cool enough.
    /// Unknown in virtual machines and on macOS.
    pub cpu_boost: Option<bool>,
    pub memory_mb: Option<u64>,
    /// "github-hosted" or "self-hosted" in GitHub Actions.
    pub runner: Option<String>,
    pub k6: Option<String>,
    pub node: Option<String>,
    /// Commit of this repository.
    pub commit: Option<String>,
    /// The file in profiles/ that the CPUs per role come from.
    pub profile: Option<String>,
    /// Pinned logical CPUs. Empty when the role isn't pinned.
    pub gateway_cpus: Vec<u32>,
    pub subgraphs_cpus: Vec<u32>,
    pub k6_cpus: Vec<u32>,
    /// Roles on another logical CPU of a physical core that the gateway uses.
    pub gateway_shares_core_with: Vec<String>,
}

impl Machine {
    pub fn cpus(&self) -> [&[u32]; 3] {
        [&self.gateway_cpus, &self.subgraphs_cpus, &self.k6_cpus]
    }

    pub fn pinned(&self) -> bool {
        self.cpus().iter().all(|cpus| !cpus.is_empty())
    }

    /// Why the roles are not pinned. Such results can't be compared.
    pub fn not_pinned_reason(&self) -> &'static str {
        if self.os.as_deref().is_some_and(|os| os.starts_with("macOS")) {
            "macOS can't give each role its own CPUs"
        } else {
            "the roles are not pinned to their own CPUs"
        }
    }

    /// Roles that are pinned to a logical CPU the gateway is pinned to.
    pub fn gateway_shares_cpus_with(&self) -> Vec<&'static str> {
        (1..3)
            .filter(|&role| {
                self.cpus()[role]
                    .iter()
                    .any(|cpu| self.gateway_cpus.contains(cpu))
            })
            .map(|role| ROLE_NAMES[role])
            .collect()
    }

    pub fn read(path: &Path) -> Option<Machine> {
        sonic_rs::from_str(&std::fs::read_to_string(path).ok()?).ok()
    }

    /// "<model>, 2 cores / 4 threads". Two machines with the same description
    /// can be compared.
    pub fn description(&self) -> String {
        let count = |n: Option<usize>| n.map_or("?".to_string(), |n| n.to_string());
        format!(
            "{}, {} cores / {} threads",
            self.cpu_model.as_deref().unwrap_or("unknown CPU"),
            count(self.physical_cores),
            count(self.logical_cpus)
        )
    }
}

fn output(program: &str, args: &[&str]) -> Option<String> {
    let output = Command::new(program).args(args).output().ok()?;
    let text = String::from_utf8_lossy(&output.stdout)
        .lines()
        .next()?
        .trim()
        .to_string();
    (output.status.success() && !text.is_empty()).then_some(text)
}

/// Value of a "<name><spaces>: <value>" line, as in /proc/cpuinfo and lscpu.
fn colon_value(raw: &str, name: &str) -> Option<String> {
    raw.lines()
        .filter_map(|line| line.split_once(':'))
        .find(|(key, _)| key.trim() == name)
        .map(|(_, value)| value.trim().to_string())
}

fn os_release(raw: &str) -> Option<String> {
    let name = raw
        .lines()
        .find_map(|line| line.strip_prefix("PRETTY_NAME="))?;
    Some(name.trim_matches('"').to_string())
}

/// The physical core of a logical CPU: package and core id.
fn physical_core(sys_cpu: &Path, cpu: u32) -> Option<(u32, u32)> {
    let read = |file: &str| {
        std::fs::read_to_string(sys_cpu.join(format!("cpu{cpu}/topology/{file}")))
            .ok()?
            .trim()
            .parse()
            .ok()
    };
    Some((read("physical_package_id")?, read("core_id")?))
}

fn cpu_boost(sys_cpu: &Path) -> Option<bool> {
    let read = |file: &str| std::fs::read_to_string(sys_cpu.join(file)).ok();
    // Intel's driver has the opposite setting.
    if let Some(no_turbo) = read("intel_pstate/no_turbo") {
        return Some(no_turbo.trim() == "0");
    }
    Some(read("cpufreq/boost")?.trim() == "1")
}

fn shares_core_with(cpus: [&[u32]; 3], core: impl Fn(u32) -> Option<(u32, u32)>) -> Vec<String> {
    let cores = |role: usize| -> BTreeSet<(u32, u32)> {
        cpus[role].iter().filter_map(|cpu| core(*cpu)).collect()
    };
    let gateway = cores(0);
    (1..3)
        .filter(|&role| !gateway.is_disjoint(&cores(role)))
        .map(|role| ROLE_NAMES[role].to_string())
        .collect()
}

pub fn run(args: &[String]) -> Result<(), String> {
    let (path, flags) = args.split_first().ok_or("machine.json path is required")?;
    let [gateway_cpus, subgraphs_cpus, k6_cpus] = crate::role_cpus(&crate::parse_flags(flags)?)?;

    let env = |name: &str| std::env::var(name).ok().filter(|value| !value.is_empty());
    let run_url = || {
        Some(format!(
            "{}/{}/actions/runs/{}",
            env("GITHUB_SERVER_URL")?,
            env("GITHUB_REPOSITORY")?,
            env("GITHUB_RUN_ID")?
        ))
    };
    let mut machine = Machine {
        date: output("date", &["-u", "+%Y-%m-%dT%H:%M:%SZ"]),
        run_url: run_url(),
        kernel: output("uname", &["-r"]),
        arch: std::env::consts::ARCH.to_string(),
        runner: env("RUNNER_ENVIRONMENT"),
        k6: output("k6", &["version"]),
        node: output("node", &["--version"]),
        commit: output("git", &["rev-parse", "--short", "HEAD"]),
        profile: env("BENCH_PROFILE"),
        gateway_cpus,
        subgraphs_cpus,
        k6_cpus,
        ..Default::default()
    };
    if cfg!(target_os = "linux") {
        add_linux(&mut machine);
    } else {
        let sysctl = |name: &str| output("sysctl", &["-n", name]);
        machine.os = output("sw_vers", &["-productVersion"]).map(|v| format!("macOS {v}"));
        machine.cpu_model = sysctl("machdep.cpu.brand_string");
        machine.logical_cpus = sysctl("hw.logicalcpu").and_then(|v| v.parse().ok());
        machine.physical_cores = sysctl("hw.physicalcpu").and_then(|v| v.parse().ok());
        machine.memory_mb = sysctl("hw.memsize")
            .and_then(|v| v.parse::<u64>().ok())
            .map(|bytes| bytes / 1024 / 1024);
    }

    std::fs::write(path, sonic_rs::to_string_pretty(&machine).unwrap())
        .map_err(|e| format!("Unable to write {path}: {e}"))?;
    println!("Machine: {}", machine.description());
    if !machine.gateway_shares_core_with.is_empty() {
        println!(
            "WARN: the gateway shares a physical core with: {}",
            machine.gateway_shares_core_with.join(", ")
        );
    }
    if machine.cpu_boost == Some(true) {
        println!("WARN: CPU boost is on, so the speed depends on how hot and how busy the CPU is");
    }
    Ok(())
}

fn add_linux(machine: &mut Machine) {
    let read = |path: &str| std::fs::read_to_string(path).unwrap_or_default();
    let cpuinfo = read("/proc/cpuinfo");
    let sys_cpu = Path::new("/sys/devices/system/cpu");
    let logical_cpus: Vec<u32> = cpuinfo
        .lines()
        .filter_map(|line| line.split_once(':'))
        .filter(|(key, _)| key.trim() == "processor")
        .filter_map(|(_, id)| id.trim().parse().ok())
        .collect();
    let cores: BTreeSet<(u32, u32)> = logical_cpus
        .iter()
        .filter_map(|cpu| physical_core(sys_cpu, *cpu))
        .collect();

    machine.os = os_release(&read("/etc/os-release"));
    // Arm kernels don't put the model in cpuinfo; lscpu knows it.
    machine.cpu_model = colon_value(&cpuinfo, "model name").or_else(|| {
        let lscpu = Command::new("lscpu").output().ok()?;
        colon_value(&String::from_utf8_lossy(&lscpu.stdout), "Model name")
    });
    machine.logical_cpus = (!logical_cpus.is_empty()).then_some(logical_cpus.len());
    machine.physical_cores = (!cores.is_empty()).then_some(cores.len());
    // x86 only: Arm has no such flag, so leave it out there.
    machine.virtual_machine = colon_value(&cpuinfo, "flags")
        .map(|flags| flags.split_whitespace().any(|flag| flag == "hypervisor"));
    machine.memory_mb = colon_value(&read("/proc/meminfo"), "MemTotal")
        .and_then(|v| v.split_whitespace().next()?.parse::<u64>().ok())
        .map(|kb| kb / 1024);
    machine.cpu_boost = cpu_boost(sys_cpu);
    machine.gateway_shares_core_with =
        shares_core_with(machine.cpus(), |cpu| physical_core(sys_cpu, cpu));
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn finds_roles_on_the_gateways_physical_cores() {
        // Four logical CPUs on two cores: 0 and 1, 2 and 3.
        let two_cores = |cpu: u32| Some((0, cpu / 2));
        assert_eq!(
            shares_core_with([&[3], &[1, 2], &[0]], two_cores),
            ["subgraphs"]
        );
        let one_thread_per_core = |cpu: u32| Some((0, cpu));
        assert!(shares_core_with([&[3], &[1, 2], &[0]], one_thread_per_core).is_empty());
        assert!(shares_core_with([&[3], &[1, 2], &[0]], |_| None).is_empty());
    }

    #[test]
    fn knows_whether_boost_is_on() {
        let sys_cpu = std::env::temp_dir().join(format!("toolkit-boost-{}", std::process::id()));
        let boost_with = |file: &str, content: &str| {
            let path = sys_cpu.join(file);
            std::fs::create_dir_all(path.parent().unwrap()).unwrap();
            std::fs::write(&path, content).unwrap();
            let boost = cpu_boost(&sys_cpu);
            std::fs::remove_file(path).unwrap();
            boost
        };
        assert_eq!(boost_with("cpufreq/boost", "1\n"), Some(true));
        assert_eq!(boost_with("cpufreq/boost", "0\n"), Some(false));
        assert_eq!(boost_with("intel_pstate/no_turbo", "0\n"), Some(true));
        assert_eq!(boost_with("intel_pstate/no_turbo", "1\n"), Some(false));
        assert_eq!(cpu_boost(&sys_cpu), None);
        std::fs::remove_dir_all(sys_cpu).unwrap();
    }

    #[test]
    fn reads_cpuinfo_and_os_release() {
        let cpuinfo = "processor\t: 0\nmodel name\t: AMD EPYC 7763 64-Core Processor\n";
        assert_eq!(
            colon_value(cpuinfo, "model name").unwrap(),
            "AMD EPYC 7763 64-Core Processor"
        );
        assert_eq!(
            os_release("NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 24.04.3 LTS\"\n").unwrap(),
            "Ubuntu 24.04.3 LTS"
        );
    }

    #[test]
    fn parses_cpu_lists() {
        assert_eq!(crate::parse_cpu_list("0,2-4").unwrap(), [0, 2, 3, 4]);
        assert!(crate::parse_cpu_list("").unwrap().is_empty());
        assert!(crate::parse_cpu_list("a").is_err());
    }
}
