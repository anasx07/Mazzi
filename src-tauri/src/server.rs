use reqwest::{multipart, Client, RequestBuilder};
use std::path::Path;

use crate::models::{
    ForYouFeed, LibraryState, ServerHealth, ServerTrackInfo, ServerUploadResult, SpotifyConfig,
    TrackMetadata,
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
    let dev = crate::device::get_identity();
    let req = req
        .header("X-Device-Id", &dev.id)
        .header("X-Device-Name", &dev.name)
        .header("X-Device-OS", &dev.os)
        .header("X-App-Version", &dev.version);
    let trimmed = api_key.trim();
    if trimmed.is_empty() {
        req
    } else {
        req.bearer_auth(trimmed)
    }
}

async fn extract_server_error(resp: reqwest::Response, context: &str) -> String {
    let status = resp.status();
    let body = resp.text().await.unwrap_or_default();
    if let Ok(json) = serde_json::from_str::<serde_json::Value>(&body) {
        if let Some(msg) = json.get("error").and_then(|v| v.as_str()) {
            let trimmed = msg.trim();
            if !trimmed.is_empty() {
                return trimmed.to_string();
            }
        }
    }
    let clean = body.trim();
    if !clean.is_empty() && clean.len() < 180 {
        return format!("{context} ({status}): {clean}");
    }
    format!("{context} (HTTP {status})")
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
        return Err(extract_server_error(resp, "Server health check failed").await);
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
        if !auth_resp.status().is_success() {
            if auth_resp.status().as_u16() == 401 {
                return Err("Invalid or missing Server API Key (401 Unauthorized)".to_string());
            }
            return Err(extract_server_error(auth_resp, "Server auth check failed").await);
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
        return Err(extract_server_error(resp, "Server rejected library").await);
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
        return Err(extract_server_error(resp, "Failed to fetch library").await);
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
    upload_track_with_opts(http, cfg, track, file_path, audio_quality, bitrate_kbps, false).await
}

pub async fn upload_track_with_opts(
    http: &Client,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    file_path: &str,
    audio_quality: Option<&str>,
    bitrate_kbps: Option<u32>,
    overwrite: bool,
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

    if overwrite {
        form = form.text("overwrite", "true");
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
        return Err(extract_server_error(resp, "Server rejected upload").await);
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

#[derive(Debug, Clone, serde::Serialize, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StreamTicketResult {
    pub ticket: String,
    pub expires_at: i64,
    pub stream_url: String,
}

/// Requests a short-lived, track- and device-scoped HMAC stream ticket so <audio> URLs
/// never carry the long-lived API key in query strings.
/// Returns `Ok(None)` when talking to an older server that doesn't expose `/api/stream-ticket/{id}` yet.
pub async fn create_stream_ticket(
    http: &Client,
    cfg: &SpotifyConfig,
    track_id: &str,
) -> Result<Option<StreamTicketResult>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let clean_id = track_id.trim();
    if clean_id.is_empty() {
        return Err("Missing track ID".to_string());
    }
    let resp = with_auth(
        http.post(format!("{base}/api/stream-ticket/{clean_id}")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to request stream ticket: {e}"))?;

    if matches!(resp.status().as_u16(), 404 | 405) {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to request stream ticket").await);
    }
    let parsed = resp
        .json::<StreamTicketResult>()
        .await
        .map_err(|e| format!("Invalid stream ticket JSON: {e}"))?;
    Ok(Some(parsed))
}

pub async fn resolve_track(
    http: &Client,
    cfg: &SpotifyConfig,
    id: &str,
    artist: &str,
    title: &str,
) -> Result<Option<ServerTrackInfo>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let url = format!(
        "{base}/api/tracks/resolve?id={}&artist={}&title={}",
        urlencoding::encode(id.trim()),
        urlencoding::encode(artist.trim()),
        urlencoding::encode(title.trim()),
    );
    let resp = with_auth(http.get(url), &cfg.server_api_key)
        .timeout(std::time::Duration::from_secs(3))
        .send()
        .await
        .map_err(|e| format!("Failed to resolve track on server: {e}"))?;

    if matches!(resp.status().as_u16(), 404 | 405) {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to resolve track on server").await);
    }

    #[derive(serde::Deserialize)]
    struct ResolveResp {
        #[serde(default)]
        found: bool,
        track: Option<ServerTrackInfo>,
    }
    let parsed: ResolveResp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid resolve JSON from server: {e}"))?;
    if parsed.found {
        Ok(parsed.track)
    } else {
        Ok(None)
    }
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
        return Err(extract_server_error(resp, "Failed to list server tracks").await);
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

#[derive(serde::Deserialize)]
#[serde(rename_all = "camelCase")]
struct TasteTrackWire {
    id: String,
    title: String,
    artist: String,
    #[serde(default)]
    artist_id: Option<String>,
    #[serde(default)]
    album: String,
    #[serde(default)]
    duration_ms: u64,
    #[serde(default)]
    cover_url: Option<String>,
    #[serde(default)]
    spotify_url: Option<String>,
}

impl From<TasteTrackWire> for TrackMetadata {
    fn from(w: TasteTrackWire) -> Self {
        TrackMetadata {
            id: w.id,
            title: w.title,
            artist: w.artist,
            artist_id: w.artist_id.filter(|s| !s.is_empty()),
            album: if w.album.is_empty() {
                "Single".to_string()
            } else {
                w.album
            },
            duration_ms: w.duration_ms,
            cover_url: w.cover_url.filter(|s| !s.is_empty()),
            local_cover_path: None,
            local_audio_path: None,
            release_date: None,
            spotify_url: w.spotify_url.filter(|s| !s.is_empty()),
            explicit: false,
            is_liked: false,
            added_at: 0,
        }
    }
}

pub async fn record_taste_event(
    http: &Client,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    event: &str,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let payload = serde_json::json!({
        "trackId": track.id,
        "title": track.title,
        "artist": track.artist,
        "artistId": track.artist_id.clone().unwrap_or_default(),
        "album": track.album,
        "coverUrl": track.cover_url.clone().unwrap_or_default(),
        "durationMs": track.duration_ms,
        "event": event,
    });
    let resp = with_auth(http.post(format!("{base}/api/taste/event")), &cfg.server_api_key)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to send taste event: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }
    Ok(())
}

pub async fn fetch_recent_tracks(
    http: &Client,
    cfg: &SpotifyConfig,
    limit: u32,
) -> Result<Vec<TrackMetadata>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/taste/recent?limit={limit}")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch recent tracks: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }
    #[derive(serde::Deserialize)]
    struct Resp {
        #[serde(default)]
        tracks: Vec<TasteTrackWire>,
    }
    let parsed: Resp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid recent tracks JSON: {e}"))?;
    Ok(parsed.tracks.into_iter().map(Into::into).collect())
}

pub async fn fetch_for_you(
    http: &Client,
    cfg: &SpotifyConfig,
    limit: u32,
) -> Result<ForYouFeed, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/taste/for-you?limit={limit}")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch For You feed: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }
    #[derive(serde::Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct WireFeed {
        #[serde(default)]
        seed_artists: Vec<crate::models::SeedArtistInfo>,
        #[serde(default)]
        tracks: Vec<TasteTrackWire>,
        #[serde(default)]
        generated_at: u64,
    }
    let parsed: WireFeed = resp
        .json()
        .await
        .map_err(|e| format!("Invalid For You JSON: {e}"))?;
    Ok(ForYouFeed {
        seed_artists: parsed.seed_artists,
        tracks: parsed.tracks.into_iter().map(Into::into).collect(),
        generated_at: parsed.generated_at,
    })
}

pub async fn fetch_radio_tracks(
    http: &Client,
    cfg: &SpotifyConfig,
    artist_id: Option<&str>,
    artist_name: Option<&str>,
    exclude: &[String],
    limit: u32,
) -> Result<Vec<TrackMetadata>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let mut url = format!("{base}/api/radio?limit={limit}");
    if let Some(id) = artist_id {
        if !id.trim().is_empty() {
            url.push_str(&format!("&artistId={}", urlencoding::encode(id.trim())));
        }
    }
    if let Some(name) = artist_name {
        if !name.trim().is_empty() {
            url.push_str(&format!("&artistName={}", urlencoding::encode(name.trim())));
        }
    }
    if !exclude.is_empty() {
        let joined = exclude.join(",");
        url.push_str(&format!("&exclude={}", urlencoding::encode(&joined)));
    }
    let resp = with_auth(http.get(&url), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch radio tracks: {e}"))?;
    if !resp.status().is_success() {
        return Err(format!("Server returned HTTP {}", resp.status()));
    }
    #[derive(serde::Deserialize)]
    struct Resp {
        #[serde(default)]
        tracks: Vec<TasteTrackWire>,
    }
    let parsed: Resp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid radio JSON: {e}"))?;
    Ok(parsed.tracks.into_iter().map(Into::into).collect())
}

pub async fn fetch_morocco_chart(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<Vec<TrackMetadata>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/charts/morocco")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch Morocco chart from server: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch Morocco chart").await);
    }
    #[derive(serde::Deserialize)]
    struct Resp {
        #[serde(default)]
        tracks: Vec<TasteTrackWire>,
    }
    let parsed: Resp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid Morocco chart JSON: {e}"))?;
    Ok(parsed.tracks.into_iter().map(Into::into).collect())
}

pub async fn fetch_morocco_new_releases(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<Vec<crate::models::SpotifyAlbumSummary>, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/charts/morocco/releases")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch Morocco new releases from server: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch Morocco new releases").await);
    }
    #[derive(serde::Deserialize)]
    struct Resp {
        #[serde(default)]
        releases: Vec<crate::models::SpotifyAlbumSummary>,
    }
    let parsed: Resp = resp
        .json()
        .await
        .map_err(|e| format!("Invalid Morocco new releases JSON: {e}"))?;
    Ok(parsed.releases)
}

pub async fn fetch_my_stats(
    http: &Client,
    cfg: &SpotifyConfig,
    range: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let clean_range = match range {
        "7d" | "30d" | "all" => range,
        _ => "30d",
    };
    let resp = with_auth(
        http.get(format!("{base}/api/me/stats?range={clean_range}")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch stats: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch stats").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid stats JSON from server: {e}"))
}

pub async fn toggle_playlist_like(
    http: &Client,
    cfg: &SpotifyConfig,
    owner_id: &str,
    playlist_id: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let url = format!(
        "{base}/api/playlists/{}/{}/like",
        urlencoding::encode(owner_id),
        urlencoding::encode(playlist_id)
    );
    let resp = with_auth(http.post(&url), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to toggle playlist like: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to toggle playlist like").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid playlist like JSON from server: {e}"))
}

pub async fn fetch_community_feed(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/community/feed")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch community feed: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch community feed").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid community feed JSON from server: {e}"))
}

pub async fn get_my_profile(http: &Client, cfg: &SpotifyConfig) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/me/profile")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch profile: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch profile").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid profile JSON: {e}"))
}

pub async fn update_presence(
    http: &Client,
    cfg: &SpotifyConfig,
    state: &str,
    track_id: &str,
    title: &str,
    artist: &str,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let body = serde_json::json!({
        "state": state,
        "trackId": track_id,
        "title": title,
        "artist": artist,
    });
    let resp = with_auth(http.post(format!("{base}/api/me/presence")), &cfg.server_api_key)
        .timeout(std::time::Duration::from_secs(4))
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("Failed to update presence: {e}"))?;

    if matches!(resp.status().as_u16(), 404 | 405) {
        return Ok(());
    }
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to update presence").await);
    }
    Ok(())
}

pub async fn update_my_profile(
    http: &Client,
    cfg: &SpotifyConfig,
    display_name: Option<String>,
    bio: Option<String>,
    share_status: Option<bool>,
    followers_visibility: Option<String>,
    following_visibility: Option<String>,
    artists_visibility: Option<String>,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let payload = serde_json::json!({
        "displayName": display_name,
        "bio": bio,
        "shareStatus": share_status,
        "followersVisibility": followers_visibility,
        "followingVisibility": following_visibility,
        "artistsVisibility": artists_visibility,
    });
    let resp = with_auth(http.put(format!("{base}/api/me/profile")), &cfg.server_api_key)
        .json(&payload)
        .send()
        .await
        .map_err(|e| format!("Failed to update profile: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to update profile").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid profile JSON: {e}"))
}

pub async fn upload_avatar(
    http: &Client,
    cfg: &SpotifyConfig,
    file_path: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let path = Path::new(file_path);
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_lowercase())
        .unwrap_or_default();
    if !matches!(ext.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif") {
        return Err("Avatar must be a PNG, JPG, WebP, or GIF image".to_string());
    }
    let meta = tokio::fs::metadata(path)
        .await
        .map_err(|e| format!("Failed to inspect avatar file: {e}"))?;
    if !meta.is_file() {
        return Err("Avatar path is not a regular file".to_string());
    }
    const MAX_AVATAR_BYTES: u64 = 2 * 1024 * 1024;
    if meta.len() > MAX_AVATAR_BYTES {
        return Err("Avatar image must be under 2 MB".to_string());
    }
    let bytes = tokio::fs::read(path)
        .await
        .map_err(|e| format!("Failed to read avatar file: {e}"))?;
    if bytes.len() as u64 > MAX_AVATAR_BYTES {
        return Err("Avatar image must be under 2 MB".to_string());
    }
    let file_name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("avatar.png")
        .to_string();
    let part = multipart::Part::bytes(bytes)
        .file_name(file_name)
        .mime_str("application/octet-stream")
        .map_err(|e| format!("Multipart error: {e}"))?;
    let form = multipart::Form::new().part("file", part);
    let resp = with_auth(http.post(format!("{base}/api/me/avatar")), &cfg.server_api_key)
        .multipart(form)
        .send()
        .await
        .map_err(|e| format!("Failed to upload avatar: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Avatar upload failed").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid profile JSON: {e}"))
}

pub async fn list_users(http: &Client, cfg: &SpotifyConfig) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/users")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to list users: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to list users").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid users JSON: {e}"))
}

pub async fn get_user_profile(
    http: &Client,
    cfg: &SpotifyConfig,
    user_id: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/users/{}", urlencoding::encode(user_id))),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch user profile: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch user profile").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid user profile JSON: {e}"))
}

pub async fn set_follow_user(
    http: &Client,
    cfg: &SpotifyConfig,
    user_id: &str,
    follow: bool,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let url = format!("{base}/api/users/{}/follow", urlencoding::encode(user_id));
    let req = if follow {
        http.post(&url)
    } else {
        http.delete(&url)
    };
    let resp = with_auth(req, &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Follow request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Follow request failed").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid follow response JSON: {e}"))
}

pub async fn list_collab(http: &Client, cfg: &SpotifyConfig) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/collab")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to list collab playlists: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to list collab playlists").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn create_collab(
    http: &Client,
    cfg: &SpotifyConfig,
    name: &str,
    description: &str,
    is_public: bool,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.post(format!("{base}/api/collab")), &cfg.server_api_key)
        .json(&serde_json::json!({
            "name": name,
            "description": description,
            "isPublic": is_public,
        }))
        .send()
        .await
        .map_err(|e| format!("Failed to create collab playlist: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to create collab playlist").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn get_collab(
    http: &Client,
    cfg: &SpotifyConfig,
    id: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/collab/{}", urlencoding::encode(id))),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to load collab playlist: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to load collab playlist").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn update_collab(
    http: &Client,
    cfg: &SpotifyConfig,
    id: &str,
    is_public: Option<bool>,
    name: Option<String>,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.patch(format!("{base}/api/collab/{}", urlencoding::encode(id))),
        &cfg.server_api_key,
    )
    .json(&serde_json::json!({
        "isPublic": is_public,
        "name": name,
    }))
    .send()
    .await
    .map_err(|e| format!("Failed to update collab playlist: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to update collab playlist").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn delete_collab(
    http: &Client,
    cfg: &SpotifyConfig,
    id: &str,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.delete(format!("{base}/api/collab/{}", urlencoding::encode(id))),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to delete collab playlist: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to delete collab playlist").await);
    }
    Ok(())
}

pub async fn invite_collab_member(
    http: &Client,
    cfg: &SpotifyConfig,
    playlist_id: &str,
    user_id: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.post(format!(
            "{base}/api/collab/{}/members",
            urlencoding::encode(playlist_id)
        )),
        &cfg.server_api_key,
    )
    .json(&serde_json::json!({ "userId": user_id }))
    .send()
    .await
    .map_err(|e| format!("Failed to invite collaborator: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Invite failed").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn add_collab_track(
    http: &Client,
    cfg: &SpotifyConfig,
    playlist_id: &str,
    track: &TrackMetadata,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.post(format!(
            "{base}/api/collab/{}/tracks",
            urlencoding::encode(playlist_id)
        )),
        &cfg.server_api_key,
    )
    .json(track)
    .send()
    .await
    .map_err(|e| format!("Failed to add track: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to add track").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn remove_collab_track(
    http: &Client,
    cfg: &SpotifyConfig,
    playlist_id: &str,
    track_id: &str,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.delete(format!(
            "{base}/api/collab/{}/tracks/{}",
            urlencoding::encode(playlist_id),
            urlencoding::encode(track_id)
        )),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to remove track: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to remove track").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid collab JSON: {e}"))
}

pub async fn get_notifications(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(
        http.get(format!("{base}/api/me/notifications")),
        &cfg.server_api_key,
    )
    .send()
    .await
    .map_err(|e| format!("Failed to fetch notifications: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch notifications").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid notifications JSON: {e}"))
}

pub async fn mark_notifications_read(
    http: &Client,
    cfg: &SpotifyConfig,
    id: Option<i64>,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let body = match id {
        Some(n) => serde_json::json!({ "id": n }),
        None => serde_json::json!({}),
    };
    let resp = with_auth(
        http.post(format!("{base}/api/me/notifications/read")),
        &cfg.server_api_key,
    )
    .json(&body)
    .send()
    .await
    .map_err(|e| format!("Failed to mark notifications read: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to update notifications").await);
    }
    Ok(())
}

pub async fn list_followed_artists(
    http: &Client,
    cfg: &SpotifyConfig,
) -> Result<serde_json::Value, String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let resp = with_auth(http.get(format!("{base}/api/me/artists")), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch followed artists: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Failed to fetch followed artists").await);
    }
    resp.json::<serde_json::Value>()
        .await
        .map_err(|e| format!("Invalid followed artists JSON: {e}"))
}

pub async fn set_follow_artist(
    http: &Client,
    cfg: &SpotifyConfig,
    artist_id: &str,
    name: &str,
    picture_url: Option<&str>,
    follow: bool,
) -> Result<(), String> {
    let base = normalize_base_url(&cfg.server_url)?;
    let url = format!("{base}/api/artists/{}/follow", urlencoding::encode(artist_id));
    let req = if follow {
        http.post(&url).json(&serde_json::json!({
            "name": name,
            "pictureUrl": picture_url.unwrap_or(""),
        }))
    } else {
        http.delete(&url)
    };
    let resp = with_auth(req, &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Artist follow request failed: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "Artist follow failed").await);
    }
    Ok(())
}

pub async fn download_track_from_server(
    app: &tauri::AppHandle,
    http: &Client,
    cfg: &SpotifyConfig,
    track: &TrackMetadata,
    stream_url: &str,
    ext_hint: Option<&str>,
) -> Result<String, String> {
    use tauri::Emitter;
    use tokio::io::AsyncWriteExt;

    let base = normalize_base_url(&cfg.server_url)?;
    let full_url = if stream_url.starts_with("http://") || stream_url.starts_with("https://") {
        let base_parsed = reqwest::Url::parse(&base)
            .map_err(|_| "Invalid configured server URL".to_string())?;
        let target_parsed = reqwest::Url::parse(stream_url)
            .map_err(|_| "Invalid stream URL".to_string())?;
        if base_parsed.scheme() != target_parsed.scheme()
            || base_parsed.host_str() != target_parsed.host_str()
            || base_parsed.port_or_known_default() != target_parsed.port_or_known_default()
        {
            return Err("Refusing to send server credentials to a different origin".to_string());
        }
        stream_url.to_string()
    } else {
        format!("{base}{stream_url}")
    };

    let out_dir = crate::downloader::resolve_download_dir(app, cfg);
    tokio::fs::create_dir_all(&out_dir)
        .await
        .map_err(|e| format!("Failed to create download folder: {e}"))?;

    let clean_ext = ext_hint
        .unwrap_or("m4a")
        .trim()
        .trim_start_matches('.')
        .to_lowercase();
    let ext = if crate::downloader::is_allowed_audio_ext(&clean_ext) {
        clean_ext.as_str()
    } else {
        "m4a"
    };

    let safe_base: String = format!("{} - {}", track.artist, track.title)
        .chars()
        .map(|c| match c {
            '<' | '>' | ':' | '"' | '/' | '\\' | '|' | '?' | '*' => ' ',
            c if c.is_control() => ' ',
            _ => c,
        })
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    let safe_base = if safe_base.chars().count() > 140 {
        safe_base.chars().take(140).collect()
    } else if safe_base.is_empty() {
        "track".to_string()
    } else {
        safe_base
    };
    let safe_id: String = track
        .id
        .chars()
        .filter(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
        .collect();
    let file_stem = if safe_id.is_empty() {
        safe_base
    } else {
        format!("{safe_base} [{safe_id}]")
    };
    let final_path = out_dir.join(format!("{file_stem}.{ext}"));
    let tmp_path = out_dir.join(format!(".{file_stem}.{ext}.tmp"));

    if final_path.exists() {
        let p = final_path.to_string_lossy().to_string();
        let _ = app.emit(
            "download-progress",
            crate::models::DownloadProgress {
                track_id: track.id.clone(),
                status: "done".to_string(),
                percent: 100.0,
                message: "Already saved offline".to_string(),
                file_path: Some(p.clone()),
            },
        );
        return Ok(p);
    }

    let _ = app.emit(
        "download-progress",
        crate::models::DownloadProgress {
            track_id: track.id.clone(),
            status: "downloading".to_string(),
            percent: 0.0,
            message: "Saving from VPS...".to_string(),
            file_path: None,
        },
    );

    let mut resp = with_auth(http.get(&full_url), &cfg.server_api_key)
        .send()
        .await
        .map_err(|e| format!("Failed to fetch stream from VPS: {e}"))?;
    if !resp.status().is_success() {
        return Err(extract_server_error(resp, "VPS download failed").await);
    }

    let total = resp.content_length().unwrap_or(0);
    let mut file = tokio::fs::File::create(&tmp_path)
        .await
        .map_err(|e| format!("Failed to create temp file: {e}"))?;
    struct TempFileGuard(Option<std::path::PathBuf>);
    impl Drop for TempFileGuard {
        fn drop(&mut self) {
            if let Some(ref p) = self.0 {
                let _ = std::fs::remove_file(p);
            }
        }
    }
    let mut tmp_guard = TempFileGuard(Some(tmp_path.clone()));
    let mut downloaded: u64 = 0;
    let mut last_emit: Option<std::time::Instant> = None;

    while let Some(chunk) = resp
        .chunk()
        .await
        .map_err(|e| format!("VPS download interrupted: {e}"))?
    {
        file.write_all(&chunk)
            .await
            .map_err(|e| format!("Failed writing audio chunk: {e}"))?;
        downloaded += chunk.len() as u64;
        if total > 0 {
            let pct = ((downloaded as f64 / total as f64) * 100.0).clamp(0.0, 99.0) as f32;
            let now = std::time::Instant::now();
            let should_emit = pct >= 99.0
                || last_emit
                    .map(|t| now.duration_since(t) >= std::time::Duration::from_millis(100))
                    .unwrap_or(true);
            if should_emit {
                last_emit = Some(now);
                let _ = app.emit(
                    "download-progress",
                    crate::models::DownloadProgress {
                        track_id: track.id.clone(),
                        status: "downloading".to_string(),
                        percent: pct,
                        message: format!("Saving from VPS {pct:.0}%"),
                        file_path: None,
                    },
                );
            }
        }
    }

    file.flush()
        .await
        .map_err(|e| format!("Failed to flush file: {e}"))?;
    drop(file);

    tokio::fs::rename(&tmp_path, &final_path)
        .await
        .map_err(|e| format!("Failed to finalize saved file: {e}"))?;
    tmp_guard.0 = None;

    let path_str = final_path.to_string_lossy().to_string();
    let _ = app.emit(
        "download-progress",
        crate::models::DownloadProgress {
            track_id: track.id.clone(),
            status: "done".to_string(),
            percent: 100.0,
            message: "Saved offline from VPS".to_string(),
            file_path: Some(path_str.clone()),
        },
    );
    Ok(path_str)
}
