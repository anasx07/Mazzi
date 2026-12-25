use reqwest::Client;
use std::fs::{self, File};
use std::io::Write;
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager};

use crate::models::{CacheStats, LibraryState, SpotifyConfig};

fn atomic_write(path: &Path, data: &[u8]) -> Result<(), String> {
    let parent = path
        .parent()
        .ok_or_else(|| format!("Invalid target path: {}", path.display()))?;
    fs::create_dir_all(parent).map_err(|e| format!("Failed to create parent dir: {e}"))?;

    let tmp_name = format!(
        ".{}.tmp",
        path.file_name()
            .and_then(|n| n.to_str())
            .unwrap_or("data")
    );
    let tmp_path = parent.join(tmp_name);

    {
        let mut file = File::create(&tmp_path)
            .map_err(|e| format!("Failed to create temp file {}: {e}", tmp_path.display()))?;
        file.write_all(data)
            .map_err(|e| format!("Failed to write temp file {}: {e}", tmp_path.display()))?;
        file.sync_all()
            .map_err(|e| format!("Failed to sync temp file {}: {e}", tmp_path.display()))?;
    }

    fs::rename(&tmp_path, path).map_err(|e| {
        let _ = fs::remove_file(&tmp_path);
        format!("Failed to atomically replace {}: {e}", path.display())
    })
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

pub fn load_config(app: &AppHandle) -> Result<SpotifyConfig, String> {
    let path = app_dir(app)?.join("settings.json");
    if !path.exists() {
        return Ok(SpotifyConfig::default());
    }
    let raw = fs::read_to_string(&path).map_err(|e| format!("Failed to read settings: {e}"))?;
    serde_json::from_str(&raw).map_err(|e| format!("Failed to parse settings: {e}"))
}

pub fn save_config(app: &AppHandle, config: &SpotifyConfig) -> Result<(), String> {
    let path = app_dir(app)?.join("settings.json");
    let raw =
        serde_json::to_string_pretty(config).map_err(|e| format!("Failed to serialize: {e}"))?;
    atomic_write(&path, raw.as_bytes())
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
    let dest = covers_dir(app)?.join(format!("{safe_id}.jpg"));
    if dest.exists() {
        return Ok(dest.to_string_lossy().to_string());
    }

    let resp = http
        .get(url)
        .send()
        .await
        .map_err(|e| format!("Failed to download cover art: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Cover download failed ({})", resp.status()));
    }
    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed to read cover bytes: {e}"))?;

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
