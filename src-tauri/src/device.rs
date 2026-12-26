use std::sync::OnceLock;

#[derive(Debug, Clone)]
pub struct DeviceIdentity {
    pub id: String,
    pub name: String,
    pub os: String,
    pub version: String,
}

static IDENTITY: OnceLock<DeviceIdentity> = OnceLock::new();

fn fnv1a_64(input: &[u8], seed: u64) -> u64 {
    let mut hash: u64 = seed;
    for &b in input {
        hash ^= b as u64;
        hash = hash.wrapping_mul(0x100000001b3);
    }
    hash
}

fn fingerprint_id(raw: &str) -> String {
    let salted = format!("mazzi-device-v1:{}", raw.trim().to_lowercase());
    let h1 = fnv1a_64(salted.as_bytes(), 0xcbf29ce484222325);
    let h2 = fnv1a_64(salted.as_bytes(), 0x84222325cbf29ce4);
    format!("dev_{h1:016x}{h2:08x}")
}

#[cfg(target_os = "windows")]
fn read_hardware_id() -> Option<String> {
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x08000000;
    let out = std::process::Command::new("reg")
        .args([
            "query",
            r"HKLM\SOFTWARE\Microsoft\Cryptography",
            "/v",
            "MachineGuid",
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if line.contains("MachineGuid") {
            if let Some(val) = line.split_whitespace().last() {
                if val.len() >= 8 {
                    return Some(val.to_string());
                }
            }
        }
    }
    None
}

#[cfg(target_os = "linux")]
fn read_hardware_id() -> Option<String> {
    for path in ["/etc/machine-id", "/var/lib/dbus/machine-id"] {
        if let Ok(raw) = std::fs::read_to_string(path) {
            let s = raw.trim();
            if s.len() >= 8 {
                return Some(s.to_string());
            }
        }
    }
    None
}

#[cfg(target_os = "macos")]
fn read_hardware_id() -> Option<String> {
    let out = std::process::Command::new("ioreg")
        .args(["-rd1", "-c", "IOPlatformExpertDevice"])
        .output()
        .ok()?;
    if !out.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&out.stdout);
    for line in text.lines() {
        if line.contains("IOPlatformUUID") {
            if let Some(val) = line.split('"').nth(3) {
                if val.len() >= 8 {
                    return Some(val.to_string());
                }
            }
        }
    }
    None
}

#[cfg(not(any(target_os = "windows", target_os = "linux", target_os = "macos")))]
fn read_hardware_id() -> Option<String> {
    None
}

fn detect_device_name() -> String {
    for key in ["COMPUTERNAME", "HOSTNAME", "USER"] {
        if let Ok(v) = std::env::var(key) {
            let t = v.trim();
            if !t.is_empty() {
                return t.chars().take(60).collect();
            }
        }
    }
    "Mazzi Desktop".to_string()
}

fn detect_os_label() -> String {
    #[cfg(target_os = "windows")]
    {
        "Windows".to_string()
    }
    #[cfg(target_os = "macos")]
    {
        "macOS".to_string()
    }
    #[cfg(target_os = "linux")]
    {
        "Linux".to_string()
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        std::env::consts::OS.to_string()
    }
}

pub fn get_identity() -> &'static DeviceIdentity {
    IDENTITY.get_or_init(|| {
        let name = detect_device_name();
        let raw_hw = read_hardware_id().unwrap_or_else(|| {
            format!(
                "fallback:{}:{}",
                name,
                std::env::var("USERNAME")
                    .or_else(|_| std::env::var("USER"))
                    .unwrap_or_default()
            )
        });
        DeviceIdentity {
            id: fingerprint_id(&raw_hw),
            name,
            os: detect_os_label(),
            version: env!("CARGO_PKG_VERSION").to_string(),
        }
    })
}
