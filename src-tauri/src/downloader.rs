use std::path::PathBuf;
use std::process::Stdio;
use tauri::{AppHandle, Emitter, Manager};
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command;

use crate::models::{DownloadProgress, DownloaderStatus, SpotifyConfig, TrackMetadata};

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x08000000;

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
async fn detect_yt_dlp() -> Option<(String, Vec<String>, String, String)> {
    let candidates: Vec<(&str, Vec<&str>, &str)> = vec![
        ("yt-dlp", vec![], "yt-dlp"),
        ("py", vec!["-m", "yt_dlp"], "py -m yt_dlp"),
        ("python", vec!["-m", "yt_dlp"], "python -m yt_dlp"),
        ("python3", vec!["-m", "yt_dlp"], "python3 -m yt_dlp"),
    ];

    for (prog, prefix, label) in candidates {
        let mut args = prefix.clone();
        args.push("--version");
        if let Some(version) = probe_command(prog, &args).await {
            return Some((
                prog.to_string(),
                prefix.into_iter().map(|s| s.to_string()).collect(),
                label.to_string(),
                version,
            ));
        }
    }
    None
}

async fn detect_ffmpeg() -> Option<String> {
    let ver = probe_command("ffmpeg", &["-version"]).await?;
    // Shorten "ffmpeg version 7.1.1-essentials_build... Copyright ..." to "7.1.1-essentials_build..."
    let short = ver
        .split_whitespace()
        .nth(2)
        .unwrap_or(&ver)
        .to_string();
    Some(short)
}

pub async fn check_status(app: &AppHandle, cfg: &SpotifyConfig) -> DownloaderStatus {
    let yt = detect_yt_dlp().await;
    let ff = detect_ffmpeg().await;
    let def_dir = default_download_dir(app);
    let active_dir = resolve_download_dir(app, cfg);

    DownloaderStatus {
        yt_dlp_available: yt.is_some(),
        yt_dlp_command: yt.as_ref().map(|(_, _, label, _)| label.clone()),
        yt_dlp_version: yt.as_ref().map(|(_, _, _, ver)| ver.clone()),
        ffmpeg_available: ff.is_some(),
        ffmpeg_version: ff,
        default_download_dir: def_dir.to_string_lossy().to_string(),
        active_download_dir: active_dir.to_string_lossy().to_string(),
    }
}

fn sanitize_filename(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for c in input.chars() {
        match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => out.push(' '),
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
    let (_preset_id, format, bitrate_kbps, label) = resolve_preset(quality);

    let (program, prefix_args, _label, _ver) = detect_yt_dlp().await.ok_or_else(|| {
        "yt-dlp was not found. Install it with: py -m pip install yt-dlp".to_string()
    })?;

    if detect_ffmpeg().await.is_none() {
        return Err(
            "FFmpeg was not found on PATH. Install FFmpeg to convert downloaded audio."
                .to_string(),
        );
    }

    let out_dir = resolve_download_dir(app, cfg);
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Failed to create download folder {}: {e}", out_dir.display()))?;

    let safe_base = sanitize_filename(&format!("{} - {}", track.artist, track.title));
    let safe_id = sanitize_id(&track.id);
    let stem = format!("{safe_base} [{safe_id}]");
    let final_path = out_dir.join(format!("{stem}.{format}"));

    if final_path.exists() {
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

    let output_template = out_dir
        .join(format!("{stem}.%(ext)s"))
        .to_string_lossy()
        .to_string();
    let audio_quality_arg = if format == "mp3" && bitrate_kbps >= 320 {
        "0".to_string()
    } else {
        format!("{bitrate_kbps}K")
    };

    // Build smart search attempt (official audio + duration window) with fallback
    let target_sec = track.duration_ms / 1000;
    let smart_query = format!(
        "ytsearch5:{} - {} official audio",
        track.artist.trim(),
        track.title.trim()
    );
    let fallback_query = format!(
        "ytsearch1:{} - {} audio",
        track.artist.trim(),
        track.title.trim()
    );

    let duration_filter = if target_sec > 20 {
        let min_sec = target_sec.saturating_sub(25);
        let max_sec = target_sec + 35;
        Some(format!("duration>={min_sec} & duration<={max_sec}"))
    } else {
        None
    };

    let run_ytdlp = |query: String, filter: Option<String>| {
        let program = program.clone();
        let prefix_args = prefix_args.clone();
        let format = format.to_string();
        let audio_quality_arg = audio_quality_arg.clone();
        let output_template = output_template.clone();
        let app = app.clone();
        let track_id = track.id.clone();
        let converting_msg = format!("Converting to {label}...");

        async move {
            let mut cmd = Command::new(&program);
            for arg in &prefix_args {
                cmd.arg(arg);
            }
            cmd.arg(&query);
            if let Some(ref f) = filter {
                cmd.args(["--match-filter", f, "--max-downloads", "1"]);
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
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
            apply_no_window(&mut cmd);

            let mut child = cmd
                .spawn()
                .map_err(|e| format!("Failed to launch yt-dlp: {e}"))?;

            let stdout = child.stdout.take();
            let stderr = child.stderr.take();

            let app_clone = app.clone();
            let track_id_clone = track_id.clone();

            let stdout_task = tokio::spawn(async move {
                if let Some(out) = stdout {
                    let mut reader = BufReader::new(out).lines();
                    while let Ok(Some(line)) = reader.next_line().await {
                        if let Some(pct) = parse_percent(&line) {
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

    let (status, last_stderr) = run_ytdlp(smart_query, duration_filter.clone()).await?;
    // yt-dlp returns exit code 101 when --max-downloads limit is reached (expected success).
    let smart_ok = (status.success() || status.code() == Some(101)) && final_path.exists();

    let (status, last_stderr) = if !smart_ok && duration_filter.is_some() {
        run_ytdlp(fallback_query, None).await?
    } else {
        (status, last_stderr)
    };

    if !status.success() && status.code() != Some(101) {
        let msg = if last_stderr.is_empty() {
            format!("yt-dlp exited with status {status}")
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

    if !final_path.exists() {
        let msg = format!(
            "Download completed but expected output file was not found: {}",
            final_path.display()
        );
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
