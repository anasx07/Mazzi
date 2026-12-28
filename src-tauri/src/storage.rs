use reqwest::Client;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

use crate::models::{CacheStats, LibraryState, SpotifyConfig};

static CONFIG_CACHE: OnceLock<RwLock<Option<SpotifyConfig>>> = OnceLock::new();
static WRITE_LOCK: OnceLock<Mutex<()>> = OnceLock::new();

fn config_cache() -> &'static RwLock<Option<SpotifyConfig>> {
    CONFIG_CACHE.get_or_init(|| RwLock::new(None))
}

fn write_lock() -> &'static Mutex<()> {
    WRITE_LOCK.get_or_init(|| Mutex::new(()))
}

struct TempCleanup(Option<PathBuf>);
impl Drop for TempCleanup {
    fn drop(&mut self) {
        if let Some(ref p) = self.0 {
            let _ = fs::remove_file(p);
        }
    }
}

fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> {
    let _guard = write_lock()
        .lock()
        .map_err(|_| "Storage write lock poisoned".to_string())?;
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid target path: {}", path.display()))?;
    fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;

    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let tmp_name = format!(
        ".{}.{}.{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("data"),
        std::process::id(),
        nanos
    );
    let tmp_path = parent.join(tmp_name);
    let mut cleanup = TempCleanup(Some(tmp_path.clone()));

    {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp file {}: {e}", tmp_path.display()))?;
        file.write_all(data)
            .map_err(|e| format!("Failed to write temp file {}: {e}", tmp_path.display()))?;
        file.sync_all()
            .map_err(|e| format!("Failed to sync temp file {}: {e}", tmp_path.display()))?;
    }

    fs::rename(&tmp_path, path)
        .map_err(|e| format!("Failed to atomically replace {}: {e}", path.display()))?;
    cleanup.0 = None;
    Ok(())
}

fn app_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|e| format!("Failed to resolve app data dir: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create app data dir: {e}"))?;
    Ok(dir)
}

fn covers_dir(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app_dir(app)?.join("covers");
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create covers dir: {e}"))?;
    Ok(dir)
}

const KEYRING_SERVICE: &str = "com.mazzi.desktop";
const KEYRING_SPOTIFY_SECRET: &str = "spotify_client_secret";
const KEYRING_SERVER_API_KEY: &str = "mazzi_server_api_key";

fn keychain_get(account: &str) -> Option<String> {
    let entry = keyring::Entry::new(KEYRING_SERVICE, account).ok()?;
    entry.get_password().ok().filter(|s| !s.is_empty())
}

fn keychain_set(account: &str, value: &str) -> bool {
    let Ok(entry) = keyring::Entry::new(KEYRING_SERVICE, account) else {
        return false;
    };
    if value.trim().is_empty() {
        let _ = entry.delete_credential();
        return true;
    }
    entry.set_password(value).is_ok()
}

pub fn load_config(app: &AppHandle) -> Result<SpotifyConfig, String> {
    if let Ok(guard) = config_cache().read() {
        if let Some(ref cached) = *guard {
            return Ok(cached.clone());
        }
    }
    let path = app_dir(app)?.join("settings.json");
    let mut cfg = if !path.exists() {
        SpotifyConfig::default()
    } else {
        let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read settings: {e}"))?;
        serde_json::from_str(&raw).map_err(|e| format!("Failed to parse settings: {e}"))?
    };

    // Hydrate secrets from OS Keychain; auto-migrate legacy plaintext values out of settings.json.
    let mut needs_rewrite = false;
    if let Some(secret) = keychain_get(KEYRING_SPOTIFY_SECRET) {
        if !cfg.client_secret.is_empty() {
            needs_rewrite = true;
        }
        cfg.client_secret = secret;
    } else if !cfg.client_secret.is_empty() && keychain_set(KEYRING_SPOTIFY_SECRET, &cfg.client_secret) {
        needs_rewrite = true;
    }

    if let Some(api_key) = keychain_get(KEYRING_SERVER_API_KEY) {
        if !cfg.server_api_key.is_empty() {
            needs_rewrite = true;
        }
        cfg.server_api_key = api_key;
    } else if !cfg.server_api_key.is_empty() && keychain_set(KEYRING_SERVER_API_KEY, &cfg.server_api_key) {
        needs_rewrite = true;
    }

    if needs_rewrite && path.exists() {
        let mut disk_cfg = cfg.clone();
        disk_cfg.client_secret = String::new();
        disk_cfg.server_api_key = String::new();
        if let Ok(raw) = serde_json::to_string_pretty(&disk_cfg) {
            let _ = atomic_write(&path, raw.as_bytes());
        }
    }

    if let Ok(mut guard) = config_cache().write() {
        *guard = Some(cfg.clone());
    }
    Ok(cfg)
}

pub fn save_config(app: &AppHandle, config: &SpotifyConfig) -> Result<(), String> {
    let path = app_dir(app)?.join("settings.json");
    let mut disk_cfg = config.clone();

    // Persist secrets in the OS Keychain and strip them from settings.json whenever available.
    if keychain_set(KEYRING_SPOTIFY_SECRET, &config.client_secret) {
        disk_cfg.client_secret = String::new();
    }
    if keychain_set(KEYRING_SERVER_API_KEY, &config.server_api_key) {
        disk_cfg.server_api_key = String::new();
    }

    let raw =
        serde_json::to_string_pretty(&disk_cfg).map_err(|e| format!("Failed to serialize: {e}"))?;
    atomic_write(&path, raw.as_bytes())?;
    if let Ok(mut guard) = config_cache().write() {
        *guard = Some(config.clone());
    }
    Ok(())
}

pub fn load_library(app: &AppHandle) -> Result<LibraryState, String> {
    let path = app_dir(app)?.join("library.json");
    if !path.exists() {
        return Ok(LibraryState::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read library: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse library: {e}"))
}

pub fn save_library(app: &AppHandle, library: &LibraryState) -> Result<(), String> {
    let path = app_dir(app)?.join("library.json");
    let raw =
        serde_json::to_string_pretty(library).map_err(|e| format!("Failed to serialize: {e}"))?;
    atomic_write(&path, raw.as_bytes())
}

pub async fn download_cover(
    app: &AppHandle,
    http: &Client,
    id: &str,
    url: &str,
) -> Result<String, String> {
    let safe_id: String = id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if safe_id.is_empty() {
        return Err("Invalid cover ID".to_string());
    }

    let parsed = reqwest::Url::parse(url).map_err(|_| "Invalid cover URL".to_string())?;
    if parsed.scheme() != "https" {
        return Err("Cover URL must use HTTPS".to_string());
    }
    let host = parsed.host_str().unwrap_or("");
    if host.is_empty()
        || host.eq_ignore_ascii_case("localhost")
        || parsed
            .host_str()
            .and_then(|h| h.parse::<std::net::IpAddr>().ok())
            .map(|ip| ip.is_loopback() || ip.is_unspecified())
            .unwrap_or(false)
    {
        return Err("Cover URL host is not allowed".to_string());
    }

    let dest = covers_dir(app)?.join(format!("{safe_id}.jpg"));
    if dest.exists() {
        return Ok(dest.to_string_lossy().to_string());
    }

    let mut resp = http
        .get(parsed)
        .send()
        .await
        .map_err(|e| format!("Failed to download cover art: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Cover download failed ({})", resp.status()));
    }

    const MAX_COVER_BYTES: usize = 5 * 1024 * 1024;
    if resp.content_length().unwrap_or(0) > MAX_COVER_BYTES as u64 {
        return Err("Cover image exceeds 5 MB limit".to_string());
    }
    let mut bytes = Vec::new();
    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Failed to read cover bytes: {e}"))?
    {
        if bytes.len() + chunk.len() > MAX_COVER_BYTES {
            return Err("Cover image exceeds 5 MB limit".to_string());
        }
        bytes.extend_from_slice(&chunk);
    }

    atomic_write(&dest, &bytes)?;

    Ok(dest.to_string_lossy().to_string())
}

/// Copies a user-selected cover image (max 5 MB) into `$APPDATA/covers/` so it is
/// always readable under the narrowed `assetProtocol` scope.
pub fn import_playlist_cover(
    app: &AppHandle,
    playlist_id: &str,
    source_path: &str,
) -> Result<String, String> {
    let safe_id: String = playlist_id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if safe_id.is_empty() {
        return Err("Invalid playlist ID".to_string());
    }
    let src = Path::new(source_path);
    let ext = src
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp") {
        return Err("Cover image must be PNG, JPG, or WebP".to_string());
    }
    let meta = fs::metadata(src).map_err(|e| format!("Failed to inspect cover file: {e}"))?;
    if !meta.is_file() || meta.len() > 5 * 1024 * 1024 {
        return Err("Cover image must be a file under 5 MB".to_string());
    }
    let bytes = fs::read(src).map_err(|e| format!("Failed to read cover image: {e}"))?;
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let dest = covers_dir(app)?.join(format!("pl_{safe_id}_{nanos}.{ext}"));
    atomic_write(&dest, &bytes)?;
    Ok(dest.to_string_lossy().to_string())
}

pub fn get_cache_stats(app: &AppHandle) -> Result<CacheStats, String> {
    let dir = covers_dir(app)?;
    let mut cover_count = 0u64;
    let mut total_bytes = 0u64;

    if let Ok(entries) = fs::read_dir(&dir) {
        for entry in entries.flatten() {
            if let Ok(meta) = entry.metadata() {
                if meta.is_file() {
                    cover_count += 1;
                    total_bytes += meta.len();
                }
            }
        }
    }

    Ok(CacheStats {
        cover_count,
        total_bytes,
    })
}

pub fn clear_cover_cache(app: &AppHandle) -> Result<(), String> {
    let dir = covers_dir(app)?;
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("Failed to clear cover cache: {e}"))?;
        fs::create_dir_all(&dir).map_err(|e| format!("Failed to recreate covers dir: {e}"))?;
    }
    Ok(())
}
