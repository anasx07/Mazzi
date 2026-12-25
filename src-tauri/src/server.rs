use reqwest::{multipart, Client, RequestBuilder};
use std::path::Path;

use crate::models::{
    LibraryState, ServerHealth, ServerTrackInfo, ServerUploadResult, SpotifyConfig, TrackMetadata,
};

fn normalize_base_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_end_matches('/');
    if trimmed.is_empty() {
        return Err("Server URL is empty. Configure it in Settings.".to_string());
    }
    if !trimmed.starts_with("http://") && !trimmed.starts_with("https://") {
        return Err("Server URL must start with http:// or https://".to_string());
    }
    Ok(trimmed.to_string())
}

fn with_auth(req: RequestBuilder, api_key: &str) -> RequestBuilder {
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        req
    } else {
        req.bearer_auth(trimmed)
    }
}

pub async fn test_connection(
    http: &Client,
    server_url: &str,
    api_key: &str,
) -> Result<ServerHealth, String> {
    let base = normalize_base_url(server_url)?;
    let resp = http
        .get(format!("{base}/api/health"))
        .send()
        .await
        .map_err(|e| format!("Failed to reach server at {base}: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }

    let health: ServerHealth = resp
        .json()
        .await
        .map_err(|e| format!("Invalid health JSON from server: {e}"))?;

    // If the server enforces API key auth, validate it immediately via /api/library.
    if health.auth_enabled || !api_key.trim().is_empty() {
        let auth_resp = with_auth(http.get(format!("{base}/api/library")), api_key)
            .send()
            .await
            .map_err(|e| format!("Auth check failed: {e}"))?;
        if auth_resp.status().as_u16() == 401 {
            return Err("Invalid or missing Server API Key (401 Unauthorized)".to_string());
        }
        if !auth_resp.status().is_success() {
            return Err(format!(
                "Server auth check failed with HTTP {}",
                auth_resp.status()
            ));
        }
    }

    Ok(health)
}

pub async fn push_library(
    http: &Client,
    cfg: &SpotifyConfig,
    library: &LibraryState,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.put(format!("{base}/api/library")), &cfg.server_api_key)
        .json(library)
        .send()
        .await
        .map_err(|e| format!("Failed to push library: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Server rejected library ({status}): {body}"));
    }
    Ok(())
}

pub async fn pull_library(http: &Client, cfg: &SpotifyConfig) -> Result<LibraryState, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/library")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to pull library: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Failed to fetch library ({status}): {body}"));
    }
    resp.json::<LibraryState>()
        .await
        .map_err(|e| format!("Invalid library JSON from server: {e}"))
}

pub async fn upload_track(
    http: &Client,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    file_path: &str,
    audio_quality: Option<&str>,
    bitrate_kbps: Option<u32>,
) -> Result<ServerUploadResult, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let path = Path::new(file_path);
    if !path.exists() {
        return Err(format!("Local audio file not found: {file_path}"));
    }

    let bytes = tokio::fs::read(path)
        .await
        .map_err(|e| format!("Failed to read audio file: {e}"))?;

    let local_size = bytes.len() as u64;
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("track.m4a")
        .to_string();

    let file_part = multipart::Part::bytes(bytes)
        .file_name(file_name)
        .mime_str("application/octet-stream")
        .map_err(|e| format!("Multipart error: {e}"))?;

    let mut form = multipart::Form::new()
        .part("file", file_part)
        .text("trackId", track.id.clone())
        .text("title", track.title.clone())
        .text("artist", track.artist.clone())
        .text("album", track.album.clone())
        .text("durationMs", track.duration_ms.to_string());

    if let Some(q) = audio_quality {
        if !q.trim().is_empty() {
            form = form.text("audioQuality", q.trim().to_string());
        }
    }
    if let Some(br) = bitrate_kbps {
        if br > 0 {
            form = form.text("bitrateKbps", br.to_string());
        }
    }

    if let Some(cover) = &track.cover_url {
        if !cover.trim().is_empty() {
            form = form.text("coverUrl", cover.clone());
        }
    }

    let resp = with_auth(
        http.post(format!("{base}/api/tracks/upload")),
        &cfg.server_api_key,
    )
    .multipart(form)
    .send()
    .await
    .map_err(|e| format!("Upload failed: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let body = resp.text().await.unwrap_or_default();
        return Err(format!("Server rejected upload ({status}): {body}"));
    }

    let uploaded = resp
        .json::<ServerUploadResult>()
        .await
        .map_err(|e| format!("Invalid upload response: {e}"))?;

    if uploaded.size_bytes != local_size {
        return Err(format!(
            "Upload size mismatch (local {local_size} bytes vs server {} bytes) — keeping local copy",
            uploaded.size_bytes
        ));
    }

    Ok(uploaded)
}

pub async fn list_tracks(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<Vec<ServerTrackInfo>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/tracks")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to list server tracks: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        return Err(format!("Server returned HTTP {status} listing tracks"));
    }

    #[derive(serde::Deserialize)]
    struct TracksResp {
        #[serde(default)]
        tracks: Vec<ServerTrackInfo>,
    }
    let parsed: TracksResp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid tracks JSON from server: {e}"))?;
    Ok(parsed.tracks)
}

pub async fn fetch_audio_quality(http: &Client, cfg: &SpotifyConfig) -> String {
    let Ok(base) = normalize_base_url(&cfg.server_url) else {
        return "high".to_string();
    };
    let resp = with_auth(http.get(format!("{base}/api/settings")), &cfg.server_api_key)
        .send()
        .await;
    let Ok(r) = resp else {
        return "high".to_string();
    };
    if !r.status().is_success() {
        return "high".to_string();
    }
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct SettingsResp {
        #[serde(default)]
        audio_quality: String,
    }
    r.json::<SettingsResp>()
        .await
        .ok()
        .map(|s| s.audio_quality)
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| "high".to_string())
}
