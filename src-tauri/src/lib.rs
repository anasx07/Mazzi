mod device;
mod downloader;
mod metadata;
mod models;
mod server;
mod spotify;
mod storage;
mod taskbar;
mod ytmatch;

use models::{
    ArtistProfile, CacheStats, DownloaderStatus, ForYouFeed, HomeFeed, LibraryState,
    PlaylistMetadata, SearchResults, ServerHealth, ServerTrackInfo, ServerUploadResult,
    SpotifyConfig, TrackMetadata,
};
use spotify::{extract_spotify_id, SpotifyClientState};
use tauri::{AppHandle, Manager, State};

#[tauri::command]
fn load_spotify_config(app: AppHandle) -> Result<SpotifyConfig, String> {
    storage::load_config(&app)
}

#[tauri::command]
fn update_taskbar_controls(app: AppHandle, is_playing: bool, has_track: bool) {
    taskbar::update(&app, is_playing, has_track);
}

#[tauri::command]
async fn save_spotify_config(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    config: SpotifyConfig,
) -> Result<(), String> {
    storage::save_config(&app, &config)?;
    let dl_dir = downloader::resolve_download_dir(&app, &config);
    let _ = app.asset_protocol_scope().allow_directory(dl_dir, true);
    state.invalidate_token().await;
    Ok(())
}

#[tauri::command]
async fn test_spotify_connection(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    config: Option<SpotifyConfig>,
) -> Result<bool, String> {
    let cfg = match config {
        Some(c) if !c.client_id.trim().is_empty() && !c.client_secret.trim().is_empty() => c,
        _ => storage::load_config(&app)?,
    };
    state.invalidate_token().await;
    let _token = state.get_token(&cfg).await?;
    Ok(true)
}

#[tauri::command]
async fn spotify_search(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    query: String,
    source: Option<String>,
) -> Result<SearchResults, String> {
    let cfg = storage::load_config(&app)?;
    let chosen = source
        .unwrap_or_else(|| cfg.metadata_source.clone())
        .to_lowercase();

    match chosen.as_str() {
        "deezer" => metadata::deezer_search(&state.http, &query).await,
        "itunes" => metadata::itunes_search(&state.http, &query).await,
        "spotify" => state.search(&cfg, &query).await,
        _ => metadata::deezer_search(&state.http, &query).await,
    }
}

#[tauri::command]
async fn spotify_import_from_url(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    input: String,
) -> Result<PlaylistMetadata, String> {
    let trimmed = input.trim();

    // Direct ID shortcuts from Search cards
    if let Some(rest) = trimmed.strip_prefix("deezer:playlist:") {
        return metadata::deezer_fetch_playlist(&state.http, rest).await;
    }
    if let Some(rest) = trimmed.strip_prefix("deezer:album:") {
        return metadata::deezer_fetch_album(&state.http, rest).await;
    }
    if let Some(rest) = trimmed.strip_prefix("itunes:album:") {
        return metadata::itunes_fetch_album(&state.http, rest).await;
    }

    // Auto-detect Deezer / Apple Music URLs
    if let Some((provider, kind, id)) = metadata::detect_url_provider(trimmed) {
        return match (provider.as_str(), kind.as_str()) {
            ("deezer", "playlist") => metadata::deezer_fetch_playlist(&state.http, &id).await,
            ("deezer", "album") => metadata::deezer_fetch_album(&state.http, &id).await,
            ("itunes", "album") => metadata::itunes_fetch_album(&state.http, &id).await,
            _ => Err("Unsupported link type.".to_string()),
        };
    }

    // Fallback to Official Spotify Web API
    let cfg = storage::load_config(&app)?;
    let (kind, id) = extract_spotify_id(trimmed, "playlist")?;
    if kind == "album" {
        state.fetch_album(&cfg, &id).await
    } else {
        state.fetch_playlist(&cfg, &id).await
    }
}

#[tauri::command]
fn load_library(app: AppHandle) -> Result<LibraryState, String> {
    storage::load_library(&app)
}

#[tauri::command]
fn save_library(app: AppHandle, library: LibraryState) -> Result<(), String> {
    storage::save_library(&app, &library)
}

#[tauri::command]
async fn cache_cover(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: String,
    url: String,
) -> Result<String, String> {
    storage::download_cover(&app, &state.http, &id, &url).await
}

#[tauri::command]
fn get_cache_stats(app: AppHandle) -> Result<CacheStats, String> {
    storage::get_cache_stats(&app)
}

#[tauri::command]
async fn fetch_home_feed(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<HomeFeed, String> {
    let (server_morocco, server_morocco_releases) = match storage::load_config(&app) {
        Ok(cfg) if !cfg.server_url.trim().is_empty() => {
            let (chart_res, releases_res) = tokio::join!(
                server::fetch_morocco_chart(&state.http, &cfg),
                server::fetch_morocco_new_releases(&state.http, &cfg),
            );
            (chart_res.ok(), releases_res.ok())
        }
        _ => (None, None),
    };
    metadata::fetch_home_feed(&state.http, server_morocco, server_morocco_releases).await
}

#[tauri::command]
async fn fetch_artist_profile(
    state: State<'_, SpotifyClientState>,
    artist_id: Option<String>,
    artist_name: Option<String>,
) -> Result<ArtistProfile, String> {
    metadata::deezer_fetch_artist(
        &state.http,
        artist_id.as_deref(),
        artist_name.as_deref(),
    )
    .await
}

#[tauri::command]
fn clear_cover_cache(app: AppHandle) -> Result<(), String> {
    storage::clear_cover_cache(&app)
}

#[tauri::command]
async fn check_downloader_status(app: AppHandle) -> Result<DownloaderStatus, String> {
    let cfg = storage::load_config(&app)?;
    Ok(downloader::check_status(&app, &cfg).await)
}

#[tauri::command]
async fn youtube_search_candidates(
    app: AppHandle,
    artist: String,
    title: String,
    duration_ms: Option<u64>,
    query: Option<String>,
) -> Result<Vec<ytmatch::YouTubeCandidate>, String> {
    let target_sec = duration_ms.unwrap_or(0) / 1000;
    ytmatch::search_candidates(&app, &artist, &title, target_sec, query.as_deref(), 8).await
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct FixTrackAudioResult {
    local_path: String,
    server_track: Option<ServerUploadResult>,
}

#[tauri::command]
async fn fix_track_audio(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track: TrackMetadata,
    youtube_url: String,
    quality: Option<String>,
) -> Result<FixTrackAudioResult, String> {
    let cfg = storage::load_config(&app)?;
    let chosen = match quality {
        Some(q) if !q.trim().is_empty() => q,
        _ if !cfg.server_url.trim().is_empty() => server::fetch_audio_quality(&state.http, &cfg).await,
        _ => "high".to_string(),
    };
    let (preset_id, _fmt, bitrate_kbps, _label) = downloader::resolve_preset(&chosen);
    let local_path = downloader::download_track_with_override(
        &app,
        &cfg,
        &track,
        preset_id,
        Some(&youtube_url),
        true,
    )
    .await?;

    let server_track = if !cfg.server_url.trim().is_empty() {
        Some(
            server::upload_track_with_opts(
                &state.http,
                &cfg,
                &track,
                &local_path,
                Some(preset_id),
                Some(bitrate_kbps),
                true,
            )
            .await?,
        )
    } else {
        None
    };

    Ok(FixTrackAudioResult {
        local_path,
        server_track,
    })
}

#[tauri::command]
async fn download_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track: TrackMetadata,
    quality: Option<String>,
) -> Result<String, String> {
    let cfg = storage::load_config(&app)?;
    let chosen = match quality {
        Some(q) if !q.trim().is_empty() => q,
        _ if !cfg.server_url.trim().is_empty() => server::fetch_audio_quality(&state.http, &cfg).await,
        _ => "high".to_string(),
    };
    downloader::download_track(&app, &cfg, &track, &chosen).await
}

#[tauri::command]
async fn install_missing_engines(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    engines: Option<Vec<String>>,
) -> Result<DownloaderStatus, String> {
    let cfg = storage::load_config(&app)?;
    let current = downloader::check_status(&app, &cfg).await;
    let want = engines.unwrap_or_else(|| {
        let mut v = Vec::new();
        if !current.yt_dlp_available {
            v.push("yt-dlp".to_string());
        }
        if !current.ffmpeg_available {
            v.push("ffmpeg".to_string());
        }
        v
    });

    for eng in want {
        match eng.as_str() {
            "yt-dlp" => {
                downloader::install_ytdlp(&app, &state.http).await?;
            }
            "ffmpeg" => {
                downloader::install_ffmpeg(&app, &state.http).await?;
            }
            _ => {}
        }
    }
    Ok(downloader::check_status(&app, &cfg).await)
}

#[tauri::command]
async fn update_ytdlp_engine(app: AppHandle) -> Result<String, String> {
    downloader::update_ytdlp(&app).await
}

#[tauri::command]
async fn update_ffmpeg_engine(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<(), String> {
    downloader::install_ffmpeg(&app, &state.http).await
}

#[tauri::command]
async fn server_test_connection(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    server_url: Option<String>,
    server_api_key: Option<String>,
) -> Result<ServerHealth, String> {
    let cfg = storage::load_config(&app)?;
    let url = server_url.unwrap_or(cfg.server_url);
    let key = server_api_key.unwrap_or(cfg.server_api_key);
    server::test_connection(&state.http, &url, &key).await
}

#[tauri::command]
async fn server_push_library(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    library: LibraryState,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    server::push_library(&state.http, &cfg, &library).await
}

#[tauri::command]
async fn server_pull_library(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<LibraryState, String> {
    let cfg = storage::load_config(&app)?;
    server::pull_library(&state.http, &cfg).await
}

#[tauri::command]
async fn server_upload_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track: TrackMetadata,
    file_path: String,
    audio_quality: Option<String>,
    bitrate_kbps: Option<u32>,
) -> Result<ServerUploadResult, String> {
    let cfg = storage::load_config(&app)?;
    let safe_path = downloader::validate_confined_audio_path(&app, &cfg, &file_path)?;
    server::upload_track(
        &state.http,
        &cfg,
        &track,
        &safe_path.to_string_lossy(),
        audio_quality.as_deref(),
        bitrate_kbps,
    )
    .await
}

#[tauri::command]
async fn server_create_stream_ticket(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track_id: String,
) -> Result<Option<server::StreamTicketResult>, String> {
    let cfg = storage::load_config(&app)?;
    server::create_stream_ticket(&state.http, &cfg, &track_id).await
}

#[tauri::command]
async fn server_resolve_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: String,
    artist: String,
    title: String,
) -> Result<Option<ServerTrackInfo>, String> {
    let cfg = storage::load_config(&app)?;
    server::resolve_track(&state.http, &cfg, &id, &artist, &title).await
}

#[tauri::command]
async fn server_list_tracks(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<Vec<ServerTrackInfo>, String> {
    let cfg = storage::load_config(&app)?;
    server::list_tracks(&state.http, &cfg).await
}

#[tauri::command]
async fn server_download_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track: TrackMetadata,
    stream_url: String,
    ext: Option<String>,
) -> Result<String, String> {
    let cfg = storage::load_config(&app)?;
    server::download_track_from_server(
        &app,
        &state.http,
        &cfg,
        &track,
        &stream_url,
        ext.as_deref(),
    )
    .await
}

#[tauri::command]
async fn server_record_taste_event(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    track: TrackMetadata,
    event: String,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    server::record_taste_event(&state.http, &cfg, &track, &event).await
}

#[tauri::command]
async fn server_fetch_recent(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    limit: Option<u32>,
) -> Result<Vec<TrackMetadata>, String> {
    let cfg = storage::load_config(&app)?;
    server::fetch_recent_tracks(&state.http, &cfg, limit.unwrap_or(20)).await
}

#[tauri::command]
async fn server_fetch_for_you(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    limit: Option<u32>,
) -> Result<ForYouFeed, String> {
    let cfg = storage::load_config(&app)?;
    server::fetch_for_you(&state.http, &cfg, limit.unwrap_or(20)).await
}

#[tauri::command]
async fn server_fetch_radio(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    artist_id: Option<String>,
    artist_name: Option<String>,
    exclude: Option<Vec<String>>,
    limit: Option<u32>,
) -> Result<Vec<TrackMetadata>, String> {
    let cfg = storage::load_config(&app)?;
    server::fetch_radio_tracks(
        &state.http,
        &cfg,
        artist_id.as_deref(),
        artist_name.as_deref(),
        exclude.as_deref().unwrap_or(&[]),
        limit.unwrap_or(15),
    )
    .await
}

#[tauri::command]
async fn server_fetch_my_stats(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    range: Option<String>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::fetch_my_stats(&state.http, &cfg, range.as_deref().unwrap_or("30d")).await
}

#[tauri::command]
async fn server_fetch_community_feed(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::fetch_community_feed(&state.http, &cfg).await
}

#[tauri::command]
async fn server_get_my_profile(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::get_my_profile(&state.http, &cfg).await
}

#[tauri::command]
async fn server_update_presence(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    presence_state: String,
    track_id: String,
    title: String,
    artist: String,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    if cfg.server_url.trim().is_empty() {
        return Ok(());
    }
    server::update_presence(&state.http, &cfg, &presence_state, &track_id, &title, &artist).await
}

#[tauri::command]
async fn server_update_my_profile(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    display_name: Option<String>,
    bio: Option<String>,
    share_status: Option<bool>,
    followers_visibility: Option<String>,
    following_visibility: Option<String>,
    artists_visibility: Option<String>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::update_my_profile(
        &state.http,
        &cfg,
        display_name,
        bio,
        share_status,
        followers_visibility,
        following_visibility,
        artists_visibility,
    )
    .await
}

#[tauri::command]
async fn server_upload_avatar(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    file_path: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::upload_avatar(&state.http, &cfg, &file_path).await
}

#[tauri::command]
async fn server_list_users(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::list_users(&state.http, &cfg).await
}

#[tauri::command]
async fn server_get_user_profile(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    user_id: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::get_user_profile(&state.http, &cfg, &user_id).await
}

#[tauri::command]
async fn server_set_follow_user(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    user_id: String,
    follow: bool,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::set_follow_user(&state.http, &cfg, &user_id, follow).await
}

#[tauri::command]
async fn server_list_collab(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::list_collab(&state.http, &cfg).await
}

#[tauri::command]
async fn server_create_collab(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    name: String,
    description: Option<String>,
    is_public: bool,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::create_collab(
        &state.http,
        &cfg,
        &name,
        description.as_deref().unwrap_or(""),
        is_public,
    )
    .await
}

#[tauri::command]
async fn server_get_collab(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::get_collab(&state.http, &cfg, &id).await
}

#[tauri::command]
async fn server_update_collab(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: String,
    is_public: Option<bool>,
    name: Option<String>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::update_collab(&state.http, &cfg, &id, is_public, name).await
}

#[tauri::command]
async fn server_delete_collab(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: String,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    server::delete_collab(&state.http, &cfg, &id).await
}

#[tauri::command]
async fn server_invite_collab_member(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    playlist_id: String,
    user_id: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::invite_collab_member(&state.http, &cfg, &playlist_id, &user_id).await
}

#[tauri::command]
async fn server_add_collab_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    playlist_id: String,
    track: TrackMetadata,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::add_collab_track(&state.http, &cfg, &playlist_id, &track).await
}

#[tauri::command]
async fn server_remove_collab_track(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    playlist_id: String,
    track_id: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::remove_collab_track(&state.http, &cfg, &playlist_id, &track_id).await
}

#[tauri::command]
async fn server_get_notifications(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::get_notifications(&state.http, &cfg).await
}

#[tauri::command]
async fn server_mark_notifications_read(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    id: Option<i64>,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    server::mark_notifications_read(&state.http, &cfg, id).await
}

#[tauri::command]
async fn server_list_followed_artists(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::list_followed_artists(&state.http, &cfg).await
}

#[tauri::command]
async fn server_set_follow_artist(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    artist_id: String,
    name: String,
    picture_url: Option<String>,
    follow: bool,
) -> Result<(), String> {
    let cfg = storage::load_config(&app)?;
    server::set_follow_artist(
        &state.http,
        &cfg,
        &artist_id,
        &name,
        picture_url.as_deref(),
        follow,
    )
    .await
}

#[tauri::command]
async fn delete_local_file(app: AppHandle, path: String) -> Result<(), String> {
    let p = std::path::Path::new(&path);
    if !p.exists() {
        return Ok(());
    }
    let cfg = storage::load_config(&app)?;
    let safe_path = downloader::validate_confined_audio_path(&app, &cfg, &path)?;
    tokio::fs::remove_file(&safe_path)
        .await
        .map_err(|e| format!("Failed to delete local file: {e}"))?;
    Ok(())
}

#[tauri::command]
fn save_playlist_cover(
    app: AppHandle,
    playlist_id: String,
    file_path: String,
) -> Result<String, String> {
    storage::import_playlist_cover(&app, &playlist_id, &file_path)
}

#[tauri::command]
fn get_device_id() -> String {
    device::get_identity().id.clone()
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct TrackArtistCredit {
    id: String,
    name: String,
}

#[tauri::command]
async fn deezer_get_track_artists(
    state: State<'_, SpotifyClientState>,
    track_id: String,
) -> Result<Vec<TrackArtistCredit>, String> {
    let items = metadata::deezer_fetch_track_artists(&state.http, &track_id).await?;
    Ok(items
        .into_iter()
        .map(|(id, name)| TrackArtistCredit { id, name })
        .collect())
}

#[tauri::command]
async fn deezer_get_track_release_date(
    state: State<'_, SpotifyClientState>,
    track_id: String,
) -> Result<Option<String>, String> {
    metadata::deezer_fetch_track_release_date(&state.http, &track_id).await
}

#[tauri::command]
async fn server_toggle_playlist_like(
    app: AppHandle,
    state: State<'_, SpotifyClientState>,
    owner_id: String,
    playlist_id: String,
) -> Result<serde_json::Value, String> {
    let cfg = storage::load_config(&app)?;
    server::toggle_playlist_like(&state.http, &cfg, &owner_id, &playlist_id).await
}

#[tauri::command]
fn verify_local_paths(paths: Vec<String>) -> Vec<String> {
    paths
        .into_iter()
        .filter(|p| {
            let trimmed = p.trim();
            !trimmed.is_empty() && !std::path::Path::new(trimmed).exists()
        })
        .collect()
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .plugin(
            tauri_plugin_window_state::Builder::new()
                .with_state_flags(
                    tauri_plugin_window_state::StateFlags::SIZE
                        | tauri_plugin_window_state::StateFlags::POSITION
                        | tauri_plugin_window_state::StateFlags::MAXIMIZED,
                )
                .build(),
        )
        .manage(SpotifyClientState::default())
        .setup(|app| {
            let handle = app.handle();
            if let Ok(cfg) = storage::load_config(handle) {
                let dl_dir = downloader::resolve_download_dir(handle, &cfg);
                let _ = app.asset_protocol_scope().allow_directory(dl_dir, true);
            }
            // Pre-warm device identity off the main/async runtime thread.
            tauri::async_runtime::spawn_blocking(|| {
                let _ = device::get_identity();
            });
            // Silently keep managed yt-dlp updated (at most once every 24h).
            let update_handle = handle.clone();
            tauri::async_runtime::spawn(async move {
                downloader::maybe_auto_update_ytdlp(&update_handle).await;
            });
            taskbar::init(handle);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            load_spotify_config,
            save_spotify_config,
            test_spotify_connection,
            spotify_search,
            spotify_import_from_url,
            load_library,
            save_library,
            cache_cover,
            get_cache_stats,
            fetch_home_feed,
            fetch_artist_profile,
            clear_cover_cache,
            check_downloader_status,
            download_track,
            youtube_search_candidates,
            fix_track_audio,
            install_missing_engines,
            update_ytdlp_engine,
            update_ffmpeg_engine,
            server_test_connection,
            server_push_library,
            server_pull_library,
            server_upload_track,
            server_create_stream_ticket,
            server_resolve_track,
            server_list_tracks,
            server_download_track,
            server_record_taste_event,
            server_fetch_recent,
            server_fetch_for_you,
            server_fetch_radio,
            server_fetch_my_stats,
            server_fetch_community_feed,
            server_get_my_profile,
            server_update_presence,
            server_update_my_profile,
            server_upload_avatar,
            server_list_users,
            server_get_user_profile,
            server_set_follow_user,
            server_list_collab,
            server_create_collab,
            server_get_collab,
            server_update_collab,
            server_delete_collab,
            server_invite_collab_member,
            server_add_collab_track,
            server_remove_collab_track,
            server_get_notifications,
            server_mark_notifications_read,
            server_list_followed_artists,
            server_set_follow_artist,
            delete_local_file,
            save_playlist_cover,
            get_device_id,
            verify_local_paths,
            deezer_get_track_artists,
            deezer_get_track_release_date,
            server_toggle_playlist_like,
            update_taskbar_controls,
        ])
        .build(tauri::generate_context!())
        .expect("error while building Mazzi")
        .run(|_app_handle, event| {
            if matches!(
                event,
                tauri::RunEvent::Exit | tauri::RunEvent::ExitRequested { .. }
            ) {
                downloader::kill_active_processes();
                taskbar::cleanup_icons();
            }
        });
}
