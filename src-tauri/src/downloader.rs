use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::{Mutex as StdMutex, OnceLock};
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
use tokio::process::Command;
use tokio::sync::Semaphore;

const MAX_CONCURRENT_DOWNLOADS: usize = 3;
static DOWNLOAD_SEMAPHORE: OnceLock<Semaphore> = OnceLock::new();
static ENGINE_RWLOCK: OnceLock<tokio::sync::RwLock<()>> = OnceLock::new();
static ACTIVE_PIDS: OnceLock<StdMutex<HashSet<u32>>> = OnceLock::new();

fn download_semaphore() -> &'static Semaphore {
    DOWNLOAD_SEMAPHORE.get_or_init(|| Semaphore::new(MAX_CONCURRENT_DOWNLOADS))
}

/// Shared read lock held by downloads; exclusive write lock held by engine updates
/// so `yt-dlp -U` and `ffmpeg.exe` replacement can never collide with a new download.
fn engine_rwlock() -> &'static tokio::sync::RwLock<()> {
    ENGINE_RWLOCK.get_or_init(|| tokio::sync::RwLock::new(()))
}

fn active_pids() -> &'static StdMutex<HashSet<u32>> {
    ACTIVE_PIDS.get_or_init(|| StdMutex::new(HashSet::new()))
}

struct PidGuard(Option<u32>);

impl PidGuard {
    fn track(pid: Option<u32>) -> Self {
        if let Some(id) = pid {
            if let Ok(mut set) = active_pids().lock() {
                set.insert(id);
            }
        }
        Self(pid)
    }
}

impl Drop for PidGuard {
    fn drop(&mut self) {
        if let Some(id) = self.0.take() {
            if let Ok(mut set) = active_pids().lock() {
                set.remove(&id);
            }
        }
    }
}

/// Check whether any yt-dlp/ffmpeg child process is currently running.
pub fn has_active_processes() -> bool {
    active_pids()
        .lock()
        .map(|set| !set.is_empty())
        .unwrap_or(false)
}

/// Kill any active yt-dlp/ffmpeg child processes when the app exits.
pub fn kill_active_processes() {
    let pids: Vec<u32> = active_pids()
        .lock()
        .map(|mut set| set.drain().collect())
        .unwrap_or_default();
    for pid in pids {
        #[cfg(target_os = "windows")]
        {
            use std::os::windows::process::CommandExt;
            let _ = std::process::Command::new("taskkill")
                .args(["/F", "/T", "/PID", &pid.to_string()])
                .creation_flags(CREATE_NO_WINDOW)
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = std::process::Command::new("kill")
                .args(["-TERM", &pid.to_string()])
                .stdout(Stdio::null())
                .stderr(Stdio::null())
                .status();
        }
    }
}

use crate::models::{DownloadProgress, DownloaderStatus, SpotifyConfig, TrackMetadata};

#[derive(Debug, Clone, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineInstallProgress {
    pub engine: String, // "yt-dlp" | "ffmpeg"
    pub status: String, // "downloading" | "extracting" | "done" | "error"
    pub percent: f32,
    pub downloaded_bytes: u64,
    pub total_bytes: u64,
    pub message: String,
}

pub fn managed_bin_dir(app: &AppHandle) -> PathBuf {
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("bin")
}

pub fn managed_ytdlp_path(app: &AppHandle) -> PathBuf {
    let name = if cfg!(target_os = "windows") {
        "yt-dlp.exe"
    } else {
        "yt-dlp"
    };
    managed_bin_dir(app).join(name)
}

pub fn managed_ffmpeg_path(app: &AppHandle) -> PathBuf {
    let name = if cfg!(target_os = "windows") {
        "ffmpeg.exe"
    } else {
        "ffmpeg"
    };
    managed_bin_dir(app).join(name)
}

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

pub(crate) fn apply_no_window_pub(cmd: &mut Command) {
    apply_no_window(cmd);
}

fn apply_no_window(cmd: &mut Command) {
    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(CREATE_NO_WINDOW);
    }
}

pub fn default_download_dir(app: &AppHandle) -> PathBuf {
    if let Ok(audio) = app.path().audio_dir() {
        return audio.join("Mazzi");
    }
    if let Ok(home) = app.path().home_dir() {
        return home.join("Music").join("Mazzi");
    }
    app.path()
        .app_data_dir()
        .unwrap_or_else(|_| PathBuf::from("."))
        .join("downloads")
}

pub fn resolve_download_dir(app: &AppHandle, cfg: &SpotifyConfig) -> PathBuf {
    let trimmed = cfg.download_dir.trim();
    if trimmed.is_empty() {
        default_download_dir(app)
    } else {
        PathBuf::from(trimmed)
    }
}

async fn probe_command(program: &str, args: &[&str]) -> Option<String> {
    let mut cmd = Command::new(program);
    cmd.args(args)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_no_window(&mut cmd);

    let output = cmd.output().await.ok()?;
    if !output.status.success() {
        return None;
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let first_line = text.lines().next().unwrap_or("").trim().to_string();
    if first_line.is_empty() {
        let err_text = String::from_utf8_lossy(&output.stderr);
        let err_line = err_text.lines().next().unwrap_or("").trim().to_string();
        if err_line.is_empty() {
            Some("installed".to_string())
        } else {
            Some(err_line)
        }
    } else {
        Some(first_line)
    }
}

/// Returns (program, prefix_args, display_label, version)
pub(crate) async fn detect_yt_dlp(app: &AppHandle) -> Option<(String, Vec<String>, String, String)> {
    // Use ONLY the managed self-contained binary in app_data_dir/bin/ (no system/Python fallback).
    let managed = managed_ytdlp_path(app);
    if managed.exists() {
        let managed_str = managed.to_string_lossy().to_string();
        if let Some(version) = probe_command(&managed_str, &["--version"]).await {
            return Some((
                managed_str,
                vec![],
                "Managed yt-dlp (built-in)".to_string(),
                version,
            ));
        }
    }
    None
}

async fn detect_ffmpeg(app: &AppHandle) -> Option<(String, String)> {
    // Priority 1: Managed self-contained binary in app_data_dir/bin/
    let managed = managed_ffmpeg_path(app);
    if managed.exists() {
        let managed_str = managed.to_string_lossy().to_string();
        if let Some(ver) = probe_command(&managed_str, &["-version"]).await {
            let short = ver.split_whitespace().nth(2).unwrap_or(&ver).to_string();
            return Some((managed_str, format!("{short} (built-in)")));
        }
    }

    // Priority 2: System FFmpeg on PATH
    let ver = probe_command("ffmpeg", &["-version"]).await?;
    let short = ver.split_whitespace().nth(2).unwrap_or(&ver).to_string();
    Some(("ffmpeg".to_string(), short))
}

pub async fn check_status(app: &AppHandle, cfg: &SpotifyConfig) -> DownloaderStatus {
    let yt = detect_yt_dlp(app).await;
    let ff = detect_ffmpeg(app).await;
    let def_dir = default_download_dir(app);
    let active_dir = resolve_download_dir(app, cfg);

    DownloaderStatus {
        yt_dlp_available: yt.is_some(),
        yt_dlp_command: yt.as_ref().map(|(_, _, label, _)| label.clone()),
        yt_dlp_version: yt.as_ref().map(|(_, _, _, ver)| ver.clone()),
        ffmpeg_available: ff.is_some(),
        ffmpeg_version: ff.map(|(_, ver)| ver),
        default_download_dir: def_dir.to_string_lossy().to_string(),
        active_download_dir: active_dir.to_string_lossy().to_string(),
    }
}

fn emit_engine_progress(app: &AppHandle, payload: EngineInstallProgress) {
    let _ = app.emit("engine-install-progress", payload);
}

async fn download_url_to_file(
    app: &AppHandle,
    http: &reqwest::Client,
    engine: &str,
    url: &str,
    dest: &Path,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed to create bin dir: {e}"))?;
    }

    emit_engine_progress(
        app,
        EngineInstallProgress {
            engine: engine.to_string(),
            status: "downloading".to_string(),
            percent: 0.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: format!("Connecting to download {engine}..."),
        },
    );

    let mut resp = http
        .get(url)
        .header("User-Agent", "Mazzi-Desktop")
        .send()
        .await
        .map_err(|e| format!("Failed to download {engine}: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Download failed for {engine} (HTTP {})", resp.status()));
    }

    let total = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(dest)
        .await
        .map_err(|e| format!("Failed to create temp file: {e}"))?;
    let mut downloaded: u64 = 0;
    let mut last_pct: i32 = -1;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("Download interrupted for {engine}: {e}"))?
    {
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Write error for {engine}: {e}"))?;
        downloaded += chunk.len() as u64;
        if total > 0 {
            let pct = ((downloaded as f64 / total as f64) * 100.0).clamp(0.0, 100.0) as f32;
            let pct_i = pct as i32;
            if pct_i != last_pct {
                last_pct = pct_i;
                emit_engine_progress(
                    app,
                    EngineInstallProgress {
                        engine: engine.to_string(),
                        status: "downloading".to_string(),
                        percent: pct,
                        downloaded_bytes: downloaded,
                        total_bytes: total,
                        message: format!("Downloading {engine}..."),
                    },
                );
            }
        }
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to flush {engine}: {e}"))?;
    drop(file);
    Ok(())
}

async fn verify_sha256_from_sums_url(
    http: &reqwest::Client,
    sums_url: &str,
    asset_name: &str,
    file_path: &Path,
) -> Result<(), String> {
    use sha2::{Digest, Sha256};

    let resp = http
        .get(sums_url)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch SHA-256 checksums: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Checksum download failed ({})", resp.status()));
    }
    let body = resp
        .text()
        .await
        .map_err(|e| format!("Failed to read SHA-256 checksums: {e}"))?;

    let expected = body
        .lines()
        .find_map(|line| {
            let mut parts = line.split_whitespace();
            let hash = parts.next()?;
            let name = parts.next()?.trim_start_matches('*');
            if name == asset_name || name.ends_with(&format!("/{asset_name}")) {
                Some(hash.to_lowercase())
            } else {
                None
            }
        })
        .ok_or_else(|| format!("Checksum entry for {asset_name} not found"))?;

    let path = file_path.to_path_buf();
    let actual = tokio::task::spawn_blocking(move || -> Result<String, String> {
        let mut f = std::fs::File::open(&path)
            .map_err(|e| format!("Failed to open file for checksum: {e}"))?;
        let mut hasher = Sha256::new();
        std::io::copy(&mut f, &mut hasher)
            .map_err(|e| format!("Failed to hash downloaded file: {e}"))?;
        Ok(hex::encode(hasher.finalize()))
    })
    .await
    .map_err(|e| format!("Checksum task failed: {e}"))??;

    if actual != expected {
        return Err(format!(
            "SHA-256 mismatch for {asset_name} (expected {expected}, got {actual})"
        ));
    }
    Ok(())
}

pub async fn install_ytdlp(app: &AppHandle, http: &reqwest::Client) -> Result<(), String> {
    let Ok(_engine_write_guard) = engine_rwlock().try_write() else {
        return Err("A download or engine update is currently in progress. Wait for it to finish before installing yt-dlp.".to_string());
    };
    if has_active_processes() {
        return Err("A download is currently in progress. Wait for it to finish before installing yt-dlp.".to_string());
    }
    let asset_name = if cfg!(target_os = "windows") {
        "yt-dlp.exe"
    } else if cfg!(target_os = "macos") {
        "yt-dlp_macos"
    } else {
        "yt-dlp"
    };
    let url = format!("https://github.com/yt-dlp/yt-dlp/releases/latest/download/{asset_name}");
    let sums_url = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS";
    let final_path = managed_ytdlp_path(app);
    let tmp_path = managed_bin_dir(app).join(".yt-dlp.tmp");

    if let Err(e) = download_url_to_file(app, http, "yt-dlp", &url, &tmp_path).await {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        emit_engine_progress(
            app,
            EngineInstallProgress {
                engine: "yt-dlp".to_string(),
                status: "error".to_string(),
                percent: 0.0,
                downloaded_bytes: 0,
                total_bytes: 0,
                message: e.clone(),
            },
        );
        return Err(e);
    }

    if let Err(e) = verify_sha256_from_sums_url(http, sums_url, asset_name, &tmp_path).await {
        let _ = tokio::fs::remove_file(&tmp_path).await;
        emit_engine_progress(
            app,
            EngineInstallProgress {
                engine: "yt-dlp".to_string(),
                status: "error".to_string(),
                percent: 0.0,
                downloaded_bytes: 0,
                total_bytes: 0,
                message: e.clone(),
            },
        );
        return Err(e);
    }

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        if let Ok(meta) = std::fs::metadata(&tmp_path) {
            let mut perms = meta.permissions();
            perms.set_mode(0o755);
            let _ = std::fs::set_permissions(&tmp_path, perms);
        }
    }

    tokio::fs::rename(&tmp_path, &final_path).await.map_err(|e| {
        let _ = std::fs::remove_file(&tmp_path);
        format!("Failed to finalize yt-dlp binary: {e}")
    })?;

    emit_engine_progress(
        app,
        EngineInstallProgress {
            engine: "yt-dlp".to_string(),
            status: "done".to_string(),
            percent: 100.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: "Ready".to_string(),
        },
    );
    Ok(())
}

pub async fn install_ffmpeg(app: &AppHandle, http: &reqwest::Client) -> Result<(), String> {
    if !cfg!(target_os = "windows") {
        return Err("Automatic FFmpeg installer is currently supported on Windows only.".to_string());
    }
    let Ok(_engine_write_guard) = engine_rwlock().try_write() else {
        return Err("A download or engine update is currently in progress. Wait for it to finish before updating FFmpeg.".to_string());
    };
    if has_active_processes() {
        return Err("A download is currently in progress. Wait for it to finish before updating FFmpeg.".to_string());
    }

    let asset_name = "ffmpeg-master-latest-win64-gpl.zip";
    let url = format!("https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/{asset_name}");
    let sums_url = "https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/checksums.sha256";
    let bin_dir = managed_bin_dir(app);
    let zip_path = bin_dir.join(".ffmpeg.tmp.zip");
    let final_path = managed_ffmpeg_path(app);

    if let Err(e) = download_url_to_file(app, http, "ffmpeg", &url, &zip_path).await {
        let _ = tokio::fs::remove_file(&zip_path).await;
        emit_engine_progress(
            app,
            EngineInstallProgress {
                engine: "ffmpeg".to_string(),
                status: "error".to_string(),
                percent: 0.0,
                downloaded_bytes: 0,
                total_bytes: 0,
                message: e.clone(),
            },
        );
        return Err(e);
    }

    if let Err(e) = verify_sha256_from_sums_url(http, sums_url, asset_name, &zip_path).await {
        let _ = tokio::fs::remove_file(&zip_path).await;
        emit_engine_progress(
            app,
            EngineInstallProgress {
                engine: "ffmpeg".to_string(),
                status: "error".to_string(),
                percent: 0.0,
                downloaded_bytes: 0,
                total_bytes: 0,
                message: e.clone(),
            },
        );
        return Err(e);
    }

    emit_engine_progress(
        app,
        EngineInstallProgress {
            engine: "ffmpeg".to_string(),
            status: "extracting".to_string(),
            percent: 99.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: "Extracting ffmpeg.exe...".to_string(),
        },
    );

    let zip_path_clone = zip_path.clone();
    let final_path_clone = final_path.clone();
    let extract_res = tokio::task::spawn_blocking(move || -> Result<(), String> {
        let file = std::fs::File::open(&zip_path_clone)
            .map_err(|e| format!("Failed to open FFmpeg archive: {e}"))?;
        let mut archive = zip::ZipArchive::new(file)
            .map_err(|e| format!("Invalid FFmpeg zip archive: {e}"))?;
        for i in 0..archive.len() {
            let mut entry = archive
                .by_index(i)
                .map_err(|e| format!("Failed to read zip entry: {e}"))?;
            let normalized = entry.name().replace('\\', "/");
            if normalized.ends_with("/bin/ffmpeg.exe") {
                let mut out = std::fs::File::create(&final_path_clone)
                    .map_err(|e| format!("Failed to create ffmpeg.exe: {e}"))?;
                std::io::copy(&mut entry, &mut out)
                    .map_err(|e| format!("Failed to extract ffmpeg.exe: {e}"))?;
                return Ok(());
            }
        }
        Err("ffmpeg.exe not found in archive".to_string())
    })
    .await
    .map_err(|e| format!("Extraction task failed: {e}"))?;
    let _ = tokio::fs::remove_file(&zip_path).await;

    if let Err(msg) = extract_res {
        emit_engine_progress(
            app,
            EngineInstallProgress {
                engine: "ffmpeg".to_string(),
                status: "error".to_string(),
                percent: 0.0,
                downloaded_bytes: 0,
                total_bytes: 0,
                message: msg.clone(),
            },
        );
        return Err(msg);
    }

    emit_engine_progress(
        app,
        EngineInstallProgress {
            engine: "ffmpeg".to_string(),
            status: "done".to_string(),
            percent: 100.0,
            downloaded_bytes: 0,
            total_bytes: 0,
            message: "Ready".to_string(),
        },
    );
    Ok(())
}

pub async fn update_ytdlp(app: &AppHandle) -> Result<String, String> {
    let managed = managed_ytdlp_path(app);
    if !managed.exists() {
        return Err("Managed yt-dlp binary not installed yet.".to_string());
    }
    let Ok(_engine_write_guard) = engine_rwlock().try_write() else {
        return Err("A download or engine update is currently in progress. Wait for it to finish before updating yt-dlp.".to_string());
    };
    if has_active_processes() {
        return Err("A download is currently in progress. Wait for it to finish before updating yt-dlp.".to_string());
    }
    let mut cmd = Command::new(managed);
    cmd.env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .arg("-U")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    apply_no_window(&mut cmd);

    let output = cmd
        .output()
        .await
        .map_err(|e| format!("Failed to run yt-dlp -U: {e}"))?;
    let stdout = String::from_utf8_lossy(&output.stdout).trim().to_string();
    let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
    if !output.status.success() {
        return Err(if !stderr.is_empty() { stderr } else { stdout });
    }
    let stamp = managed_bin_dir(app).join(".ytdlp-last-update");
    if let Ok(secs) = std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH) {
        let _ = tokio::fs::write(&stamp, secs.as_secs().to_string()).await;
    }
    Ok(if !stdout.is_empty() {
        stdout
    } else {
        "yt-dlp is up to date".to_string()
    })
}

/// Silently auto-update managed `yt-dlp` at most once every 24 hours in the background.
pub async fn maybe_auto_update_ytdlp(app: &AppHandle) {
    const INTERVAL_SECS: u64 = 24 * 60 * 60;
    if !managed_ytdlp_path(app).exists() {
        return;
    }
    let stamp = managed_bin_dir(app).join(".ytdlp-last-update");
    let now = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    if let Ok(raw) = tokio::fs::read_to_string(&stamp).await {
        if let Ok(last) = raw.trim().parse::<u64>() {
            if now.saturating_sub(last) < INTERVAL_SECS {
                return;
            }
        }
    }
    // Wait briefly so app launch stays instant.
    tokio::time::sleep(std::time::Duration::from_secs(10)).await;
    if !managed_ytdlp_path(app).exists() || has_active_processes() {
        return;
    }
    // update_ytdlp writes .ytdlp-last-update on success only, so failed/skipped runs retry next launch.
    let _ = update_ytdlp(app).await;
}

fn sanitize_filename(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' | '%' => out.push(' '),
            c if c.is_control() => {}
            _ => out.push(c),
        }
    }
    let collapsed = out.split_whitespace().collect::<Vec<_>>().join(" ");
    let trimmed = collapsed.trim_matches(|c: char| c == '.' || c == ' ');
    if trimmed.is_empty() {
        "track".to_string()
    } else if trimmed.chars().count() > 140 {
        trimmed.chars().take(140).collect()
    } else {
        trimmed.to_string()
    }
}

const ALLOWED_AUDIO_EXTS: &[&str] = &["m4a", "mp3", "opus", "flac", "aac", "ogg", "wav", "webm"];

pub fn is_allowed_audio_ext(ext: &str) -> bool {
    ALLOWED_AUDIO_EXTS.contains(&ext.trim().trim_start_matches('.').to_lowercase().as_str())
}

/// Canonicalize `raw_path` and ensure it is an allowed audio file inside the active download dir.
pub fn validate_confined_audio_path(
    app: &AppHandle,
    cfg: &SpotifyConfig,
    raw_path: &str,
) -> Result<PathBuf, String> {
    let target = Path::new(raw_path);
    let ext = target
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("");
    if !is_allowed_audio_ext(ext) {
        return Err("Unsupported audio file extension".to_string());
    }
    let canon_dir = resolve_download_dir(app, cfg)
        .canonicalize()
        .map_err(|e| format!("Failed to resolve download directory: {e}"))?;
    let canon_target = target
        .canonicalize()
        .map_err(|e| format!("Failed to resolve audio file path: {e}"))?;
    if !canon_target.starts_with(&canon_dir) || !canon_target.is_file() {
        return Err("Access denied: file is outside the configured download directory".to_string());
    }
    Ok(canon_target)
}

fn sanitize_id(id: &str) -> String {
    let s: String = id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    if s.is_empty() {
        "audio".to_string()
    } else {
        s
    }
}

fn parse_percent(line: &str) -> Option<f32> {
    // Example: "[download]  45.2% of    3.45MiB at  1.23MiB/s ETA 00:02"
    let idx = line.find("[download]")?;
    let rest = &line[idx + "[download]".len()..];
    let pct_idx = rest.find('%')?;
    let num_str = rest[..pct_idx].trim();
    num_str.parse::<f32>().ok().map(|v| v.clamp(0.0, 100.0))
}

fn emit_progress(app: &AppHandle, payload: DownloadProgress) {
    let _ = app.emit("download-progress", payload);
}

/// Maps a preset name ("low" | "medium" | "high" | "max") to (id, format, bitrate_kbps, label).
/// Defaults to "high" -> M4A (AAC 160 kbps).
pub fn resolve_preset(raw: &str) -> (&'static str, &'static str, u32, &'static str) {
    match raw.trim().to_lowercase().as_str() {
        "low" => ("low", "m4a", 96, "M4A (AAC 96 kbps)"),
        "medium" | "med" => ("medium", "m4a", 128, "M4A (AAC 128 kbps)"),
        "max" => ("max", "mp3", 320, "MP3 (320 kbps)"),
        _ => ("high", "m4a", 160, "M4A (AAC 160 kbps)"),
    }
}

pub async fn download_track(
    app: &AppHandle,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    quality: &str,
) -> Result<String, String> {
    download_track_with_override(app, cfg, track, quality, None, false).await
}

pub async fn download_track_with_override(
    app: &AppHandle,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    quality: &str,
    override_url: Option<&str>,
    overwrite: bool,
) -> Result<String, String> {
    let (_preset_id, format, bitrate_kbps, label) = resolve_preset(quality);

    let (program, prefix_args, _label, _ver) = detect_yt_dlp(app).await.ok_or_else(|| {
        "yt-dlp is not installed yet. Open Settings -> Downloader to install it automatically."
            .to_string()
    })?;

    let (ffmpeg_path, _ff_ver) = detect_ffmpeg(app).await.ok_or_else(|| {
        "FFmpeg is not installed yet. Open Settings -> Downloader to install it automatically."
            .to_string()
    })?;
    let managed_ffmpeg_location = if Path::new(&ffmpeg_path).is_absolute() {
        Path::new(&ffmpeg_path)
            .parent()
            .map(|p| p.to_string_lossy().to_string())
    } else {
        None
    };

    let out_dir = resolve_download_dir(app, cfg);
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Failed to create download folder {}: {e}", out_dir.display()))?;

    let safe_base = sanitize_filename(&format!("{} - {}", track.artist, track.title));
    let safe_id = sanitize_id(&track.id);
    let stem = format!("{safe_base} [{safe_id}]");
    let final_path = out_dir.join(format!("{stem}.{format}"));

    let validated_override = match override_url {
        Some(u) if !u.trim().is_empty() => Some(crate::ytmatch::validate_youtube_url(u)?),
        _ => None,
    };

    if !overwrite && final_path.exists() {
        let path_str = final_path.to_string_lossy().to_string();
        emit_progress(
            app,
            DownloadProgress {
                track_id: track.id.clone(),
                status: "done".to_string(),
                percent: 100.0,
                message: "Already downloaded".to_string(),
                file_path: Some(path_str.clone()),
            },
        );
        return Ok(path_str);
    }

    emit_progress(
        app,
        DownloadProgress {
            track_id: track.id.clone(),
            status: "searching".to_string(),
            percent: 0.0,
            message: format!("Searching YouTube for {} - {}", track.artist, track.title),
            file_path: None,
        },
    );

    // Stage yt-dlp inside a unique hidden temp dir on the same filesystem so
    // .part/.ytdl/thumbnail leftovers are always cleaned up on failure or exit.
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_nanos())
        .unwrap_or(0);
    let staging_dir = out_dir.join(format!(".mazzi-tmp-{safe_id}-{nanos}"));
    tokio::fs::create_dir_all(&staging_dir)
        .await
        .map_err(|e| format!("Failed to create staging folder: {e}"))?;
    struct StagingDirGuard(PathBuf);
    impl Drop for StagingDirGuard {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.0);
        }
    }
    let _staging_guard = StagingDirGuard(staging_dir.clone());
    let staged_path = staging_dir.join(format!("{stem}.{format}"));

    let escaped_dir = staging_dir.to_string_lossy().replace('%', "%%");
    let escaped_stem = stem.replace('%', "%%");
    let output_template = PathBuf::from(escaped_dir)
        .join(format!("{escaped_stem}.%(ext)s"))
        .to_string_lossy()
        .to_string();
    let audio_quality_arg = if format == "mp3" && bitrate_kbps >= 320 {
        "0".to_string()
    } else {
        format!("{bitrate_kbps}K")
    };

    // Build 2-stage smart search (ranked candidates with bidirectional variant + junk filtering)
    // and lock the winning YouTube video URL so client retries never fall back to a wrong video.
    let target_sec = track.duration_ms / 1000;
    let locked_url: Option<String> = if let Some(ref ov) = validated_override {
        Some(ov.clone())
    } else {
        match crate::ytmatch::search_candidates(app, &track.artist, &track.title, target_sec, None, 8).await {
            Ok(candidates) => candidates.into_iter().next().map(|c| c.url),
            Err(_) => None,
        }
    };

    let smart_query = locked_url.clone().unwrap_or_else(|| {
        format!(
            "ytsearch5:{} - {}",
            track.artist.trim(),
            track.title.trim()
        )
    });
    let fallback_query = locked_url.clone().unwrap_or_else(|| {
        format!(
            "ytsearch1:{} - {}",
            track.artist.trim(),
            track.title.trim()
        )
    });

    let duration_filter = if locked_url.is_none() && target_sec > 20 {
        let min_sec = target_sec.saturating_sub(25);
        let max_sec = target_sec + 35;
        Some(format!("duration>={min_sec} & duration<={max_sec}"))
    } else {
        None
    };

    let run_ytdlp = |query: String,
                     filter: Option<String>,
                     extractor_args: Option<&'static str>| {
        let program = program.clone();
        let prefix_args = prefix_args.clone();
        let format = format.to_string();
        let audio_quality_arg = audio_quality_arg.clone();
        let output_template = output_template.clone();
        let managed_ffmpeg_location = managed_ffmpeg_location.clone();
        let app = app.clone();
        let track_id = track.id.clone();
        let converting_msg = format!("Converting to {label}...");

        async move {
            let mut cmd = Command::new(&program);
            for arg in &prefix_args {
                cmd.arg(arg);
            }
            cmd.arg(&query);
            if let Some(ref ff_dir) = managed_ffmpeg_location {
                cmd.args(["--ffmpeg-location", ff_dir]);
            }
            if let Some(ref f) = filter {
                cmd.args(["--match-filter", f, "--max-downloads", "1"]);
            }
            if let Some(ea) = extractor_args {
                cmd.args(["--extractor-args", ea]);
            }
            if format == "m4a" {
                // Prefer native M4A/AAC stream (avoids slow re-encode) and move moov atom to front for instant streaming
                cmd.args([
                    "-f",
                    "bestaudio[ext=m4a]/bestaudio",
                    "--postprocessor-args",
                    "ffmpeg:-movflags +faststart",
                ]);
            }
            cmd.args([
                "--encoding",
                "utf-8",
                "--no-playlist",
                "--extract-audio",
                "--audio-format",
                &format,
                "--audio-quality",
                &audio_quality_arg,
                "--embed-metadata",
                "--embed-thumbnail",
                "--convert-thumbnails",
                "jpg",
                "--newline",
                "--progress",
                "--no-warnings",
                "-o",
                &output_template,
            ])
            .env("PYTHONUTF8", "1")
            .env("PYTHONIOENCODING", "utf-8")
            .stdout(Stdio::piped())
            .stderr(Stdio::piped())
            .kill_on_drop(true);
            apply_no_window(&mut cmd);

            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed to launch yt-dlp: {e}"))?;
            let _pid_guard = PidGuard::track(child.id());

            let stdout = child.stdout.take();
            let stderr = child.stderr.take();

            let app_clone = app.clone();
            let track_id_clone = track_id.clone();

            let stdout_task = tokio::spawn(async move {
                if let Some(out) = stdout {
                    let mut reader = BufReader::new(out).lines();
                    let mut last_emit: Option<std::time::Instant> = None;
                    while let Ok(Some(line)) = reader.next_line().await {
                        if let Some(pct) = parse_percent(&line) {
                            let now = std::time::Instant::now();
                            let should_emit = pct >= 99.0
                                || last_emit
                                    .map(|t| now.duration_since(t) >= std::time::Duration::from_millis(100))
                                    .unwrap_or(true);
                            if should_emit {
                                last_emit = Some(now);
                                emit_progress(
                                    &app_clone,
                                    DownloadProgress {
                                        track_id: track_id_clone.clone(),
                                        status: "downloading".to_string(),
                                        percent: pct,
                                        message: format!("Downloading {pct:.0}%"),
                                        file_path: None,
                                    },
                                );
                            }
                        } else if line.contains("[ExtractAudio]")
                            || line.contains("[Metadata]")
                            || line.contains("[EmbedThumbnail]")
                            || line.contains("[ThumbnailsConvertor]")
                        {
                            emit_progress(
                                &app_clone,
                                DownloadProgress {
                                    track_id: track_id_clone.clone(),
                                    status: "processing".to_string(),
                                    percent: 99.0,
                                    message: converting_msg.clone(),
                                    file_path: None,
                                },
                            );
                        }
                    }
                }
            });

            let stderr_task = tokio::spawn(async move {
                let mut last_err = String::new();
                if let Some(err) = stderr {
                    let mut reader = BufReader::new(err).lines();
                    while let Ok(Some(line)) = reader.next_line().await {
                        let trimmed = line.trim();
                        if !trimmed.is_empty() {
                            last_err = trimmed.to_string();
                        }
                    }
                }
                last_err
            });

            let status = child
                .wait()
                .await
                .map_err(|e| format!("Failed waiting for yt-dlp: {e}"))?;
            let _ = stdout_task.await;
            let last_stderr = stderr_task.await.unwrap_or_default();
            Ok::<_, String>((status, last_stderr))
        }
    };

    let _dl_permit = download_semaphore()
        .acquire()
        .await
        .map_err(|_| "Download queue closed".to_string())?;
    // Wait cleanly if an engine update (`yt-dlp -U` / FFmpeg extract) holds the write lock.
    let _engine_read_guard = engine_rwlock().read().await;

    let (status, last_stderr) = run_ytdlp(smart_query, duration_filter.clone(), None).await?;
    // yt-dlp returns exit code 101 when --max-downloads limit is reached (expected success).
    let smart_ok = (status.success() || status.code() == Some(101)) && staged_path.exists();

    let (status, last_stderr) = if !smart_ok && duration_filter.is_some() {
        run_ytdlp(fallback_query.clone(), None, None).await?
    } else {
        (status, last_stderr)
    };

    // Retry with alternate YouTube player clients when YouTube returns "The page needs to be reloaded."
    let reload_err = last_stderr.to_lowercase().contains("page needs to be reloaded");
    let (status, last_stderr) = if !status.success() && status.code() != Some(101) && reload_err {
        run_ytdlp(
            fallback_query.clone(),
            None,
            Some("youtube:player_client=tv,web_embedded,android"),
        )
        .await?
    } else {
        (status, last_stderr)
    };

    // Second fallback client chain (`ios,mweb`) if `tv,web_embedded,android` also hit reload error.
    let reload_err_2 = last_stderr.to_lowercase().contains("page needs to be reloaded");
    let (status, last_stderr) = if !status.success() && status.code() != Some(101) && reload_err_2 {
        run_ytdlp(
            fallback_query,
            None,
            Some("youtube:player_client=ios,mweb"),
        )
        .await?
    } else {
        (status, last_stderr)
    };

    if !status.success() && status.code() != Some(101) {
        let msg = if last_stderr.is_empty() {
            format!("yt-dlp exited with status {status}")
        } else if last_stderr.to_lowercase().contains("page needs to be reloaded") {
            "YouTube rejected request (page needs reload). Open Settings → Downloader → Update yt-dlp.".to_string()
        } else {
            last_stderr
        };
        emit_progress(
            app,
            DownloadProgress {
                track_id: track.id.clone(),
                status: "error".to_string(),
                percent: 0.0,
                message: msg.clone(),
                file_path: None,
            },
        );
        return Err(msg);
    }

    if !staged_path.exists() {
        let msg = "Download completed but expected output file was not found.".to_string();
        emit_progress(
            app,
            DownloadProgress {
                track_id: track.id.clone(),
                status: "error".to_string(),
                percent: 0.0,
                message: msg.clone(),
                file_path: None,
            },
        );
        return Err(msg);
    }

    tokio::fs::rename(&staged_path, &final_path)
        .await
        .map_err(|e| format!("Failed to finalize downloaded audio file: {e}"))?;

    let path_str = final_path.to_string_lossy().to_string();
    emit_progress(
        app,
        DownloadProgress {
            track_id: track.id.clone(),
            status: "done".to_string(),
            percent: 100.0,
            message: format!("Saved {label}"),
            file_path: Some(path_str.clone()),
        },
    );
    Ok(path_str)
}
