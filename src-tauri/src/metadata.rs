use reqwest::Client;
use serde_json::Value;
use std::sync::{Arc, OnceLock};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};
use tokio::sync::{Mutex, Semaphore};

const MOROCCO_CACHE_TTL: Duration = Duration::from_secs(6 * 60 * 60); // 6 hours
static MOROCCO_CACHE: OnceLock<Mutex<Option<(Instant, Vec<TrackMetadata>)>>> = OnceLock::new();
static MOROCCO_RELEASES_CACHE: OnceLock<Mutex<Option<(Instant, Vec<SpotifyAlbumSummary>)>>> =
    OnceLock::new();

fn morocco_cache() -> &'static Mutex<Option<(Instant, Vec<TrackMetadata>)>> {
    MOROCCO_CACHE.get_or_init(|| Mutex::new(None))
}

fn morocco_releases_cache() -> &'static Mutex<Option<(Instant, Vec<SpotifyAlbumSummary>)>> {
    MOROCCO_RELEASES_CACHE.get_or_init(|| Mutex::new(None))
}

/// Convert Unix epoch days to (year, month, day) using Howard Hinnant's civil-from-days algorithm.
fn ymd_from_epoch_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = (z - era * 146_097) as u64;
    let yoe = (doe - doe / 1460 + doe / 36524 - doe / 146_096) / 365;
    let y = (yoe as i64) + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    (y, m as u32, d as u32)
}

fn cutoff_ymd_days_ago(days: i64) -> String {
    let now_secs = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs() as i64)
        .unwrap_or(0);
    let epoch_days = now_secs.div_euclid(86_400) - days;
    let (y, m, d) = ymd_from_epoch_days(epoch_days);
    format!("{y:04}-{m:02}-{d:02}")
}

async fn fetch_morocco_new_releases(
    http: &Client,
    morocco_tracks: &[TrackMetadata],
) -> Vec<SpotifyAlbumSummary> {
    {
        let guard = morocco_releases_cache().lock().await;
        if let Some((ts, list)) = guard.as_ref() {
            if ts.elapsed() < MOROCCO_CACHE_TTL && !list.is_empty() {
                return list.clone();
            }
        }
    }

    let mut artist_ids: Vec<(String, String)> = Vec::new();
    let mut seen_artists = std::collections::HashSet::new();

    // Seed #1: Artists from Top Morocco chart (already resolved to Deezer IDs)
    for t in morocco_tracks {
        if let Some(aid) = t.artist_id.as_deref() {
            let raw = aid.trim().strip_prefix("dz_").unwrap_or(aid.trim());
            if !raw.is_empty()
                && raw.chars().all(|c| c.is_ascii_digit())
                && seen_artists.insert(raw.to_string())
            {
                let name = primary_artist_clean(&t.artist);
                artist_ids.push((raw.to_string(), name));
            }
        }
    }

    // Seed #2: Supplement from Deezer "Rap Maroc" & "Top Morocco" playlists (up to 36 artists)
    const MAX_ARTISTS: usize = 36;
    for q in ["Rap%20Maroc", "Top%20Morocco"] {
        if artist_ids.len() >= MAX_ARTISTS {
            break;
        }
        let search_url = format!("https://api.deezer.com/search/playlist?q={q}&limit=3");
        if let Ok(pl_search) = get_json(http, &search_url).await {
            if let Some(pl_id) = pl_search
                .get("data")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first())
                .and_then(|p| p.get("id"))
                .and_then(|v| v.as_u64())
            {
                let tracks_url = format!("https://api.deezer.com/playlist/{pl_id}/tracks?limit=50");
                if let Ok(pl_tracks) = get_json(http, &tracks_url).await {
                    if let Some(arr) = pl_tracks.get("data").and_then(|v| v.as_array()) {
                        for item in arr {
                            if artist_ids.len() >= MAX_ARTISTS {
                                break;
                            }
                            if let (Some(id), Some(name)) = (
                                item.get("artist")
                                    .and_then(|a| a.get("id"))
                                    .and_then(|v| v.as_u64()),
                                item.get("artist")
                                    .and_then(|a| a.get("name"))
                                    .and_then(|v| v.as_str()),
                            ) {
                                let raw = id.to_string();
                                if seen_artists.insert(raw.clone()) {
                                    artist_ids.push((raw, name.trim().to_string()));
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    artist_ids.truncate(MAX_ARTISTS);
    if artist_ids.is_empty() {
        return Vec::new();
    }

    let sem = Arc::new(Semaphore::new(6));
    let mut handles = Vec::with_capacity(artist_ids.len());
    for (aid, artist_name) in artist_ids {
        let http_c = http.clone();
        let sem_c = sem.clone();
        handles.push(tokio::spawn(async move {
            let _permit = sem_c.acquire_owned().await.ok();
            let url = format!("https://api.deezer.com/artist/{aid}/albums?limit=10");
            let json = get_json(&http_c, &url).await.ok()?;
            let arr = json.get("data")?.as_array()?;
            let mut albums = Vec::new();
            for item in arr {
                let Some(id) = item.get("id").and_then(|v| v.as_u64()) else {
                    continue;
                };
                let Some(name) = item.get("title").and_then(|v| v.as_str()) else {
                    continue;
                };
                let release_date = item
                    .get("release_date")
                    .and_then(|v| v.as_str())
                    .map(str::trim)
                    .filter(|s| s.len() >= 10 && *s != "0000-00-00")
                    .map(String::from);
                let Some(rd) = release_date else {
                    continue;
                };
                let record_type = item
                    .get("record_type")
                    .and_then(|v| v.as_str())
                    .map(|s| s.trim().to_lowercase())
                    .filter(|s| !s.is_empty());
                let cover_url = best_deezer_cover(item);
                let link = item.get("link").and_then(|v| v.as_str()).map(String::from);
                albums.push(SpotifyAlbumSummary {
                    id: format!("dz_{id}"),
                    name: name.to_string(),
                    artist: artist_name.clone(),
                    total_tracks: 0,
                    cover_url,
                    release_date: Some(rd),
                    record_type,
                    spotify_url: link,
                });
            }
            Some(albums)
        }));
    }

    let mut seen_albums = std::collections::HashSet::new();
    let mut all_albums: Vec<SpotifyAlbumSummary> = Vec::new();
    for h in handles {
        if let Ok(Some(list)) = h.await {
            for al in list {
                if seen_albums.insert(al.id.clone()) {
                    all_albums.push(al);
                }
            }
        }
    }

    // Sort newest release_date first
    all_albums.sort_by(|a, b| {
        b.release_date
            .as_deref()
            .unwrap_or("")
            .cmp(a.release_date.as_deref().unwrap_or(""))
    });

    // Prefer last 120 days; fall back to top 20 newest so the section is always packed and fresh.
    let cutoff = cutoff_ymd_days_ago(120);
    let recent: Vec<SpotifyAlbumSummary> = all_albums
        .iter()
        .filter(|a| a.release_date.as_deref().unwrap_or("") >= cutoff.as_str())
        .cloned()
        .take(20)
        .collect();

    let result = if recent.len() >= 8 {
        recent
    } else {
        all_albums.into_iter().take(20).collect()
    };

    if !result.is_empty() {
        let mut guard = morocco_releases_cache().lock().await;
        *guard = Some((Instant::now(), result.clone()));
    }
    result
}

fn find_case_insensitive_char_boundary(haystack: &str, needle: &str) -> Option<usize> {
    for (byte_idx, _) in haystack.char_indices() {
        if byte_idx == 0 {
            continue;
        }
        let mut h_chars = haystack[byte_idx..].chars().flat_map(char::to_lowercase);
        let mut matched = true;
        for nc in needle.chars().flat_map(char::to_lowercase) {
            if h_chars.next() != Some(nc) {
                matched = false;
                break;
            }
        }
        if matched {
            return Some(byte_idx);
        }
    }
    None
}

fn primary_artist_clean(raw: &str) -> String {
    let mut s = raw.trim();
    for sep in [",", "&", "×", " feat.", " ft."] {
        if let Some(idx) = find_case_insensitive_char_boundary(s, sep) {
            s = &s[..idx];
        }
    }
    s.trim().to_string()
}

async fn resolve_deezer_track(http: &Client, title: &str, artist: &str) -> Option<TrackMetadata> {
    let primary_artist = primary_artist_clean(artist);
    let query = format!("{primary_artist} {title}").trim().to_string();
    let encoded = urlencoding::encode(&query);
    let url = format!("https://api.deezer.com/search/track?q={encoded}&limit=3");
    let json = get_json(http, &url).await.ok()?;
    let arr = json.get("data")?.as_array()?;
    let target_title = title.trim().to_lowercase();

    let picked = arr
        .iter()
        .find(|item| {
            item.get("title")
                .and_then(|v| v.as_str())
                .map(|t| {
                    let tl = t.to_lowercase();
                    tl == target_title || tl.contains(&target_title) || target_title.contains(&tl)
                })
                .unwrap_or(false)
        })
        .or_else(|| arr.first())?;

    let id = picked.get("id")?.as_u64()?.to_string();
    let dz_title = picked.get("title")?.as_str()?.to_string();
    let artist_obj = picked.get("artist");
    let dz_artist = artist_obj
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or(artist)
        .to_string();
    let artist_id = artist_obj
        .and_then(|a| a.get("id"))
        .and_then(|v| v.as_u64())
        .map(|n| format!("dz_{n}"));
    let album_obj = picked.get("album");
    let album = album_obj
        .and_then(|a| a.get("title"))
        .and_then(|v| v.as_str())
        .unwrap_or("Single")
        .to_string();
    let cover_url = album_obj.and_then(best_deezer_cover);
    let duration_ms = picked.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
    let link = picked.get("link").and_then(|v| v.as_str()).map(String::from);

    let explicit = picked
        .get("explicit_lyrics")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    Some(TrackMetadata {
        id: format!("dz_{id}"),
        title: dz_title,
        artist: dz_artist,
        artist_id,
        album,
        duration_ms,
        cover_url,
        local_cover_path: None,
        local_audio_path: None,
        release_date: None,
        spotify_url: link,
        explicit,
        is_liked: false,
        added_at: now_epoch_ms(),
    })
}

use crate::models::{
    ArtistProfile, ArtistSummary, HomeFeed, PlaylistMetadata, SearchResults, SpotifyAlbumSummary,
    SpotifyPlaylistSummary, TrackMetadata,
};

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn best_deezer_cover(obj: &Value) -> Option<String> {
    for key in ["cover_xl", "cover_big", "cover_medium", "picture_xl", "picture_big", "picture_medium"] {
        if let Some(s) = obj.get(key).and_then(|v| v.as_str()) {
            if !s.is_empty() {
                return Some(s.to_string());
            }
        }
    }
    None
}

fn upgrade_itunes_artwork(url: Option<&str>) -> Option<String> {
    url.map(|u| u.replace("100x100bb", "600x600bb"))
}

pub fn detect_url_provider(input: &str) -> Option<(String, String, String)> {
    let trimmed = input.trim();
    let lower = trimmed.to_lowercase();

    // Deezer playlist or album URL
    if lower.contains("deezer.com") {
        for kind in ["playlist", "album"] {
            let marker = format!("/{kind}/");
            if let Some(idx) = lower.find(&marker) {
                let after = &lower[idx + marker.len()..];
                let id: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
                if !id.is_empty() {
                    return Some(("deezer".to_string(), kind.to_string(), id));
                }
            }
        }
    }

    // Apple Music / iTunes album URL
    if lower.contains("music.apple.com") || lower.contains("itunes.apple.com") {
        if let Some(idx) = lower.rfind('/') {
            let tail = &lower[idx + 1..];
            let id: String = tail
                .trim_start_matches("id")
                .chars()
                .take_while(|c| c.is_ascii_digit())
                .collect();
            if !id.is_empty() && lower.contains("/album/") {
                return Some(("itunes".to_string(), "album".to_string(), id));
            }
        }
    }

    None
}

// ==================== DEEZER ====================

async fn get_json(http: &Client, url: &str) -> Result<Value, String> {
    let resp = http
        .get(url)
        .header("User-Agent", "Mazzi/0.1.0")
        .send()
        .await
        .map_err(|e| format!("Network request failed: {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("API error ({})", resp.status()));
    }
    resp.json::<Value>()
        .await
        .map_err(|e| format!("Failed to parse API response: {e}"))
}

pub async fn deezer_fetch_track_artists(
    http: &Client,
    track_id: &str,
) -> Result<Vec<(String, String)>, String> {
    let raw = track_id
        .trim()
        .strip_prefix("dz_")
        .unwrap_or(track_id.trim());
    if raw.is_empty() || !raw.chars().all(|c| c.is_ascii_digit()) {
        return Ok(Vec::new());
    }
    let url = format!("https://api.deezer.com/track/{raw}");
    let json = get_json(http, &url).await?;
    let mut out: Vec<(String, String)> = Vec::new();
    let mut seen = std::collections::HashSet::new();

    if let Some(arr) = json.get("contributors").and_then(|v| v.as_array()) {
        for c in arr {
            let role = c.get("role").and_then(|v| v.as_str()).unwrap_or("");
            if !role.is_empty()
                && !role.eq_ignore_ascii_case("main")
                && !role.eq_ignore_ascii_case("featured")
            {
                continue;
            }
            if let (Some(id), Some(name)) = (
                c.get("id").and_then(|v| v.as_u64()),
                c.get("name").and_then(|v| v.as_str()),
            ) {
                let clean = name.trim();
                if !clean.is_empty() && seen.insert(clean.to_lowercase()) {
                    out.push((format!("dz_{id}"), clean.to_string()));
                }
            }
        }
    }
    if out.is_empty() {
        if let Some(a) = json.get("artist") {
            if let (Some(id), Some(name)) = (
                a.get("id").and_then(|v| v.as_u64()),
                a.get("name").and_then(|v| v.as_str()),
            ) {
                let clean = name.trim();
                if !clean.is_empty() {
                    out.push((format!("dz_{id}"), clean.to_string()));
                }
            }
        }
    }
    Ok(out)
}

pub async fn deezer_fetch_track_release_date(
    http: &Client,
    track_id: &str,
) -> Result<Option<String>, String> {
    let raw = track_id
        .trim()
        .strip_prefix("dz_")
        .unwrap_or(track_id.trim());
    if raw.is_empty() || !raw.chars().all(|c| c.is_ascii_digit()) {
        return Ok(None);
    }
    let url = format!("https://api.deezer.com/track/{raw}");
    let json = get_json(http, &url).await?;
    let date = json
        .get("release_date")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty() && *s != "0000-00-00")
        .map(ToString::to_string);
    Ok(date)
}

pub async fn deezer_search(http: &Client, query: &str) -> Result<SearchResults, String> {
    let encoded = urlencoding::encode(query.trim());
    let track_url = format!("https://api.deezer.com/search/track?q={encoded}&limit=20");
    let artist_url = format!("https://api.deezer.com/search/artist?q={encoded}&limit=10");
    let album_url = format!("https://api.deezer.com/search/album?q={encoded}&limit=10");
    let playlist_url = format!("https://api.deezer.com/search/playlist?q={encoded}&limit=10");

    let (tracks_res, artists_res, albums_res, playlists_res) = tokio::join!(
        get_json(http, &track_url),
        get_json(http, &artist_url),
        get_json(http, &album_url),
        get_json(http, &playlist_url)
    );

    let tracks_json = tracks_res?;
    if let Some(err) = tracks_json.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Deezer API error");
        return Err(format!("Deezer error: {msg}"));
    }

    let mut tracks: Vec<TrackMetadata> = tracks_json
        .get("data")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let artist_obj = item.get("artist");
                    let artist = artist_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let artist_id = artist_obj
                        .and_then(|a| a.get("id"))
                        .and_then(|v| v.as_u64())
                        .map(|n| format!("dz_{n}"));
                    let album_obj = item.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("title"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Single")
                        .to_string();
                    let cover_url = album_obj.and_then(best_deezer_cover);
                    let duration_ms = item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
                    let spotify_url = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    let explicit = item
                        .get("explicit_lyrics")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("dz_{id}"),
                        title,
                        artist,
                        artist_id,
                        album,
                        duration_ms,
                        cover_url,
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date: None,
                        spotify_url,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    // Enrich top 6 search results in parallel with Deezer contributors (e.g. "Stormy, Tif")
    let enrich_count = tracks.len().min(6);
    let mut handles = Vec::with_capacity(enrich_count);
    for (idx, tr) in tracks.iter().take(enrich_count).enumerate() {
        let http_clone = http.clone();
        let tid = tr.id.clone();
        handles.push(tokio::spawn(async move {
            let credits = deezer_fetch_track_artists(&http_clone, &tid).await;
            (idx, credits)
        }));
    }
    for h in handles {
        if let Ok((idx, Ok(credits))) = h.await {
            if credits.len() > 1 {
                tracks[idx].artist = credits
                    .iter()
                    .map(|(_, name)| name.as_str())
                    .collect::<Vec<_>>()
                    .join(", ");
            }
        }
    }

    let artists = artists_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let name = item.get("name")?.as_str()?.to_string();
                    let picture_url = best_deezer_cover(item);
                    let fans = item.get("nb_fan").and_then(|v| v.as_u64()).unwrap_or(0);
                    let albums_count = item
                        .get("nb_album")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    Some(ArtistSummary {
                        id: format!("dz_{id}"),
                        name,
                        picture_url,
                        fans,
                        albums_count,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let albums = albums_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let name = item.get("title")?.as_str()?.to_string();
                    let artist = item
                        .get("artist")
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let total_tracks = item
                        .get("nb_tracks")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = best_deezer_cover(item);
                    let spotify_url = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    Some(SpotifyAlbumSummary {
                        id: format!("dz_{id}"),
                        name,
                        artist,
                        total_tracks,
                        cover_url,
                        release_date: None,
                        record_type: item
                            .get("record_type")
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_lowercase())
                            .filter(|s| !s.is_empty()),
                        spotify_url,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let playlists = playlists_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let name = item.get("title")?.as_str()?.to_string();
                    let owner = item
                        .get("user")
                        .and_then(|u| u.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Deezer")
                        .to_string();
                    let total_tracks = item
                        .get("nb_tracks")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = best_deezer_cover(item);
                    let spotify_url = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    Some(SpotifyPlaylistSummary {
                        id: format!("dz_{id}"),
                        name,
                        owner,
                        description: String::new(),
                        total_tracks,
                        cover_url,
                        spotify_url,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(SearchResults {
        tracks,
        artists,
        albums,
        playlists,
    })
}

pub async fn deezer_fetch_artist(
    http: &Client,
    artist_id: Option<&str>,
    artist_name: Option<&str>,
) -> Result<ArtistProfile, String> {
    let clean_id = if let Some(raw) = artist_id {
        let trimmed = raw.trim().trim_start_matches("dz_");
        if !trimmed.is_empty() && trimmed.chars().all(|c| c.is_ascii_digit()) {
            trimmed.to_string()
        } else {
            String::new()
        }
    } else {
        String::new()
    };

    let resolved_id = if !clean_id.is_empty() {
        clean_id
    } else {
        let raw_name = artist_name.unwrap_or("").trim();
        if raw_name.is_empty() {
            return Err("Artist name or ID is required.".to_string());
        }
        // Handle collaborative strings like "Stormy & TIF" -> search primary artist first
        let primary = raw_name
            .split(&[',', '&', '×'][..])
            .next()
            .unwrap_or(raw_name)
            .replace("feat.", "")
            .replace("ft.", "")
            .trim()
            .to_string();
        let encoded = urlencoding::encode(&primary);
        let search_url = format!("https://api.deezer.com/search/artist?q={encoded}&limit=1");
        let res = get_json(http, &search_url).await?;
        res.get("data")
            .and_then(|d| d.as_array())
            .and_then(|arr| arr.first())
            .and_then(|item| item.get("id"))
            .and_then(|v| v.as_u64())
            .map(|n| n.to_string())
            .ok_or_else(|| format!("Artist \"{primary}\" not found on Deezer."))?
    };

    let artist_url = format!("https://api.deezer.com/artist/{resolved_id}");
    let artist_json_initial = get_json(http, &artist_url).await?;
    if let Some(err) = artist_json_initial.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Deezer artist not found");
        return Err(format!("Deezer error: {msg}"));
    }

    // Some Deezer feat/collab credits point to a ghost/stub artist profile (nb_album == 0).
    // If so, check if there is a canonical artist with the exact same name (case-insensitive)
    // that actually has releases or far more fans (e.g. "Tif" 1K/0 albums -> "TIF" 98K/28 albums).
    let mut resolved_id = resolved_id;
    let mut artist_json = artist_json_initial;
    let initial_nb_album = artist_json
        .get("nb_album")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let initial_nb_fan = artist_json
        .get("nb_fan")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);
    let initial_name = artist_json
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .trim()
        .to_string();

    if initial_nb_album == 0 && !initial_name.is_empty() {
        let encoded = urlencoding::encode(&initial_name);
        let search_url = format!("https://api.deezer.com/search/artist?q={encoded}&limit=5");
        if let Ok(search_json) = get_json(http, &search_url).await {
            let best_canonical = search_json
                .get("data")
                .and_then(|d| d.as_array())
                .and_then(|arr| {
                    arr.iter()
                        .filter_map(|item| {
                            let cid = item.get("id")?.as_u64()?.to_string();
                            if cid == resolved_id {
                                return None;
                            }
                            let cname = item.get("name")?.as_str()?.trim();
                            if !cname.eq_ignore_ascii_case(&initial_name) {
                                return None;
                            }
                            let calbum = item.get("nb_album").and_then(|v| v.as_u64()).unwrap_or(0);
                            let cfan = item.get("nb_fan").and_then(|v| v.as_u64()).unwrap_or(0);
                            if calbum > 0 || cfan > initial_nb_fan.saturating_mul(2) {
                                Some((cid, calbum, cfan))
                            } else {
                                None
                            }
                        })
                        .max_by_key(|(_, calbum, cfan)| (*calbum > 0, *cfan))
                });

            if let Some((canonical_id, _, _)) = best_canonical {
                let canonical_url = format!("https://api.deezer.com/artist/{canonical_id}");
                if let Ok(canonical_json) = get_json(http, &canonical_url).await {
                    if canonical_json.get("error").is_none() {
                        resolved_id = canonical_id;
                        artist_json = canonical_json;
                    }
                }
            }
        }
    }

    let top_url = format!("https://api.deezer.com/artist/{resolved_id}/top?limit=15");
    let albums_url = format!("https://api.deezer.com/artist/{resolved_id}/albums?limit=24");
    let related_url = format!("https://api.deezer.com/artist/{resolved_id}/related?limit=12");

    let (top_res, albums_res, related_res) = tokio::join!(
        get_json(http, &top_url),
        get_json(http, &albums_url),
        get_json(http, &related_url)
    );

    let name = artist_json
        .get("name")
        .and_then(|v| v.as_str())
        .unwrap_or("Artist")
        .to_string();
    let picture_url = best_deezer_cover(&artist_json);
    let fans = artist_json.get("nb_fan").and_then(|v| v.as_u64()).unwrap_or(0);
    let albums_count = artist_json
        .get("nb_album")
        .and_then(|v| v.as_u64())
        .unwrap_or(0) as u32;

    let top_tracks = top_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let tid = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let t_artist_obj = item.get("artist");
                    let t_artist = t_artist_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(&name)
                        .to_string();
                    let t_artist_id = t_artist_obj
                        .and_then(|a| a.get("id"))
                        .and_then(|v| v.as_u64())
                        .map(|n| format!("dz_{n}"))
                        .or_else(|| Some(format!("dz_{resolved_id}")));
                    let album_obj = item.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("title"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Single")
                        .to_string();
                    let cover_url = album_obj.and_then(best_deezer_cover);
                    let duration_ms =
                        item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    let explicit = item
                        .get("explicit_lyrics")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("dz_{tid}"),
                        title,
                        artist: t_artist,
                        artist_id: t_artist_id,
                        album,
                        duration_ms,
                        cover_url,
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date: None,
                        spotify_url: link,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let mut albums: Vec<SpotifyAlbumSummary> = albums_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let total_tracks = item
                        .get("nb_tracks")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = best_deezer_cover(item);
                    let release_date = item
                        .get("release_date")
                        .and_then(|v| v.as_str())
                        .map(String::from);
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);
                    Some(SpotifyAlbumSummary {
                        id: format!("dz_{id}"),
                        name: title,
                        artist: name.clone(),
                        total_tracks,
                        cover_url,
                        release_date,
                        record_type: item
                            .get("record_type")
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_lowercase())
                            .filter(|s| !s.is_empty()),
                        spotify_url: link,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    // Deduplicate clean/explicit duplicate editions sharing the same title + release year
    let mut deduped_albums: Vec<SpotifyAlbumSummary> = Vec::with_capacity(albums.len());
    let mut seen_album_idx: std::collections::HashMap<(String, String), usize> =
        std::collections::HashMap::new();
    for album in albums.drain(..) {
        let key_title = album.name.trim().to_lowercase();
        let key_year: String = album
            .release_date
            .as_deref()
            .unwrap_or("")
            .chars()
            .take(4)
            .collect();
        let key = (key_title, key_year);
        if let Some(&existing_idx) = seen_album_idx.get(&key) {
            if album.total_tracks > deduped_albums[existing_idx].total_tracks {
                deduped_albums[existing_idx] = album;
            }
        } else {
            seen_album_idx.insert(key, deduped_albums.len());
            deduped_albums.push(album);
        }
    }
    let albums = deduped_albums;

    let related_artists = related_res
        .ok()
        .and_then(|j| j.get("data").and_then(|d| d.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let r_name = item.get("name")?.as_str()?.to_string();
                    let r_pic = best_deezer_cover(item);
                    let r_fans = item.get("nb_fan").and_then(|v| v.as_u64()).unwrap_or(0);
                    let r_albums = item
                        .get("nb_album")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    Some(ArtistSummary {
                        id: format!("dz_{id}"),
                        name: r_name,
                        picture_url: r_pic,
                        fans: r_fans,
                        albums_count: r_albums,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(ArtistProfile {
        id: format!("dz_{resolved_id}"),
        name,
        picture_url,
        fans,
        albums_count,
        top_tracks,
        albums,
        related_artists,
    })
}

pub async fn deezer_fetch_playlist(http: &Client, id: &str) -> Result<PlaylistMetadata, String> {
    let clean_id = id.trim_start_matches("dz_");
    if clean_id.is_empty() || !clean_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid Deezer playlist ID".to_string());
    }
    let url = format!("https://api.deezer.com/playlist/{clean_id}");
    let data = get_json(http, &url).await?;

    if let Some(err) = data.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Deezer playlist not found");
        return Err(format!("Deezer error: {msg}"));
    }

    let name = data
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Deezer Playlist")
        .to_string();
    let description = data
        .get("description")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let owner = data
        .get("creator")
        .and_then(|c| c.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Deezer")
        .to_string();
    let cover_url = best_deezer_cover(&data);
    let spotify_url = data.get("link").and_then(|v| v.as_str()).map(String::from);

    let tracks = data
        .get("tracks")
        .and_then(|t| t.get("data"))
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let tid = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let artist_obj = item.get("artist");
                    let artist = artist_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let artist_id = artist_obj
                        .and_then(|a| a.get("id"))
                        .and_then(|v| v.as_u64())
                        .map(|n| format!("dz_{n}"));
                    let album_obj = item.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("title"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Single")
                        .to_string();
                    let t_cover = album_obj
                        .and_then(best_deezer_cover)
                        .or_else(|| cover_url.clone());
                    let duration_ms = item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    let explicit = item
                        .get("explicit_lyrics")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("dz_{tid}"),
                        title,
                        artist,
                        artist_id,
                        album,
                        duration_ms,
                        cover_url: t_cover,
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date: None,
                        spotify_url: link,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(PlaylistMetadata {
        id: format!("dz_pl_{clean_id}"),
        name,
        description,
        owner,
        cover_url,
        local_cover_path: None,
        spotify_url,
        source_type: "playlist".to_string(),
        is_public: None,
        tracks,
        imported_at: now_epoch_ms(),
    })
}

pub async fn deezer_fetch_album(http: &Client, id: &str) -> Result<PlaylistMetadata, String> {
    let clean_id = id.trim_start_matches("dz_");
    if clean_id.is_empty() || !clean_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid Deezer album ID".to_string());
    }
    let url = format!("https://api.deezer.com/album/{clean_id}");
    let data = get_json(http, &url).await?;

    if let Some(err) = data.get("error") {
        let msg = err
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Deezer album not found");
        return Err(format!("Deezer error: {msg}"));
    }

    let name = data
        .get("title")
        .and_then(|v| v.as_str())
        .unwrap_or("Deezer Album")
        .to_string();
    let owner = data
        .get("artist")
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown Artist")
        .to_string();
    let release_date = data
        .get("release_date")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string();
    let cover_url = best_deezer_cover(&data);
    let spotify_url = data.get("link").and_then(|v| v.as_str()).map(String::from);

    let tracks = data
        .get("tracks")
        .and_then(|t| t.get("data"))
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let tid = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let artist = item
                        .get("artist")
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or(&owner)
                        .to_string();
                    let artist_id = item
                        .get("artist")
                        .and_then(|a| a.get("id"))
                        .and_then(|v| v.as_u64())
                        .map(|n| format!("dz_{n}"));
                    let duration_ms = item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    let explicit = item
                        .get("explicit_lyrics")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("dz_{tid}"),
                        title,
                        artist,
                        artist_id,
                        album: name.clone(),
                        duration_ms,
                        cover_url: cover_url.clone(),
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date: if release_date.is_empty() {
                            None
                        } else {
                            Some(release_date.clone())
                        },
                        spotify_url: link,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let description = if release_date.is_empty() {
        format!("Deezer album by {owner}")
    } else {
        format!("Deezer album by {owner} · {release_date}")
    };

    Ok(PlaylistMetadata {
        id: format!("dz_al_{clean_id}"),
        name,
        description,
        owner,
        cover_url,
        local_cover_path: None,
        spotify_url,
        source_type: "album".to_string(),
        is_public: None,
        tracks,
        imported_at: now_epoch_ms(),
    })
}

// ==================== ITUNES ====================

pub async fn itunes_search(http: &Client, query: &str) -> Result<SearchResults, String> {
    let encoded = urlencoding::encode(query.trim());
    let song_url = format!("https://itunes.apple.com/search?term={encoded}&entity=song&limit=20");
    let album_url = format!("https://itunes.apple.com/search?term={encoded}&entity=album&limit=10");

    let (songs_res, albums_res) = tokio::join!(
        get_json(http, &song_url),
        get_json(http, &album_url)
    );

    let songs_json = songs_res?;
    let tracks = songs_json
        .get("results")
        .and_then(|r| r.as_array())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("trackId")?.as_u64()?.to_string();
                    let title = item.get("trackName")?.as_str()?.to_string();
                    let artist = item
                        .get("artistName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let album = item
                        .get("collectionName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Single")
                        .to_string();
                    let duration_ms = item
                        .get("trackTimeMillis")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0);
                    let cover_url =
                        upgrade_itunes_artwork(item.get("artworkUrl100").and_then(|v| v.as_str()));
                    let release_date = item
                        .get("releaseDate")
                        .and_then(|v| v.as_str())
                        .map(|s| s.chars().take(10).collect());
                    let spotify_url = item
                        .get("trackViewUrl")
                        .and_then(|v| v.as_str())
                        .map(String::from);

                    let explicit = item
                        .get("trackExplicitness")
                        .and_then(|v| v.as_str())
                        .map(|s| s.eq_ignore_ascii_case("explicit"))
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("it_{id}"),
                        title,
                        artist,
                        artist_id: None,
                        album,
                        duration_ms,
                        cover_url,
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date,
                        spotify_url,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    let albums = albums_res
        .ok()
        .and_then(|j| j.get("results").and_then(|r| r.as_array()).cloned())
        .map(|arr| {
            arr.iter()
                .filter_map(|item| {
                    let id = item.get("collectionId")?.as_u64()?.to_string();
                    let name = item.get("collectionName")?.as_str()?.to_string();
                    let artist = item
                        .get("artistName")
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let total_tracks = item
                        .get("trackCount")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url =
                        upgrade_itunes_artwork(item.get("artworkUrl100").and_then(|v| v.as_str()));
                    let release_date = item
                        .get("releaseDate")
                        .and_then(|v| v.as_str())
                        .map(|s| s.chars().take(10).collect());
                    let spotify_url = item
                        .get("collectionViewUrl")
                        .and_then(|v| v.as_str())
                        .map(String::from);

                    Some(SpotifyAlbumSummary {
                        id: format!("it_{id}"),
                        name,
                        artist,
                        total_tracks,
                        cover_url,
                        release_date,
                        record_type: None,
                        spotify_url,
                    })
                })
                .collect()
        })
        .unwrap_or_default();

    Ok(SearchResults {
        tracks,
        artists: vec![],
        albums,
        playlists: vec![],
    })
}

pub async fn itunes_fetch_album(http: &Client, id: &str) -> Result<PlaylistMetadata, String> {
    let clean_id = id.trim_start_matches("it_");
    if clean_id.is_empty() || !clean_id.chars().all(|c| c.is_ascii_digit()) {
        return Err("Invalid iTunes album ID".to_string());
    }
    let url = format!("https://itunes.apple.com/lookup?id={clean_id}&entity=song");
    let data = get_json(http, &url).await?;

    let results = data
        .get("results")
        .and_then(|r| r.as_array())
        .ok_or_else(|| "iTunes album not found.".to_string())?;

    if results.is_empty() {
        return Err("iTunes album not found.".to_string());
    }

    let collection = &results[0];
    let name = collection
        .get("collectionName")
        .and_then(|v| v.as_str())
        .unwrap_or("Apple Music Album")
        .to_string();
    let owner = collection
        .get("artistName")
        .and_then(|v| v.as_str())
        .unwrap_or("Unknown Artist")
        .to_string();
    let cover_url =
        upgrade_itunes_artwork(collection.get("artworkUrl100").and_then(|v| v.as_str()));
    let release_date: String = collection
        .get("releaseDate")
        .and_then(|v| v.as_str())
        .map(|s| s.chars().take(10).collect())
        .unwrap_or_default();
    let spotify_url = collection
        .get("collectionViewUrl")
        .and_then(|v| v.as_str())
        .map(String::from);

    let tracks = results
        .iter()
        .skip(1)
        .filter(|item| item.get("wrapperType").and_then(|v| v.as_str()) == Some("track"))
        .filter_map(|item| {
            let tid = item.get("trackId")?.as_u64()?.to_string();
            let title = item.get("trackName")?.as_str()?.to_string();
            let artist = item
                .get("artistName")
                .and_then(|v| v.as_str())
                .unwrap_or(&owner)
                .to_string();
            let duration_ms = item
                .get("trackTimeMillis")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let link = item
                .get("trackViewUrl")
                .and_then(|v| v.as_str())
                .map(String::from);

            let explicit = item
                .get("trackExplicitness")
                .and_then(|v| v.as_str())
                .map(|s| s.eq_ignore_ascii_case("explicit"))
                .unwrap_or(false);

            Some(TrackMetadata {
                id: format!("it_{tid}"),
                title,
                artist,
                artist_id: None,
                album: name.clone(),
                duration_ms,
                cover_url: cover_url.clone(),
                local_cover_path: None,
                local_audio_path: None,
                release_date: if release_date.is_empty() {
                    None
                } else {
                    Some(release_date.clone())
                },
                spotify_url: link,
                explicit,
                is_liked: false,
                added_at: now_epoch_ms(),
            })
        })
        .collect();

    let description = if release_date.is_empty() {
        format!("iTunes / Apple Music album by {owner}")
    } else {
        format!("iTunes / Apple Music album by {owner} · {release_date}")
    };

    Ok(PlaylistMetadata {
        id: format!("it_al_{clean_id}"),
        name,
        description,
        owner,
        cover_url,
        local_cover_path: None,
        spotify_url,
        source_type: "album".to_string(),
        is_public: None,
        tracks,
        imported_at: now_epoch_ms(),
    })
}

// ==================== HOME FEED ====================

pub async fn fetch_home_feed(
    http: &Client,
    server_morocco: Option<Vec<TrackMetadata>>,
    server_morocco_releases: Option<Vec<SpotifyAlbumSummary>>,
) -> Result<HomeFeed, String> {
    let chart_url = "https://api.deezer.com/chart/0?limit=15";
    let chart_res = get_json(http, chart_url).await;

    let mut trending_tracks = Vec::new();
    let mut top_playlists = Vec::new();
    let mut top_albums = Vec::new();

    if let Ok(chart) = chart_res {
        if let Some(arr) = chart
            .get("tracks")
            .and_then(|t| t.get("data"))
            .and_then(|d| d.as_array())
        {
            trending_tracks = arr
                .iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let title = item.get("title")?.as_str()?.to_string();
                    let artist_obj = item.get("artist");
                    let artist = artist_obj
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let artist_id = artist_obj
                        .and_then(|a| a.get("id"))
                        .and_then(|v| v.as_u64())
                        .map(|n| format!("dz_{n}"));
                    let album_obj = item.get("album");
                    let album = album_obj
                        .and_then(|a| a.get("title"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Single")
                        .to_string();
                    let cover_url = album_obj.and_then(best_deezer_cover);
                    let duration_ms =
                        item.get("duration").and_then(|v| v.as_u64()).unwrap_or(0) * 1000;
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    let explicit = item
                        .get("explicit_lyrics")
                        .and_then(|v| v.as_bool())
                        .unwrap_or(false);

                    Some(TrackMetadata {
                        id: format!("dz_{id}"),
                        title,
                        artist,
                        artist_id,
                        album,
                        duration_ms,
                        cover_url,
                        local_cover_path: None,
                        local_audio_path: None,
                        release_date: None,
                        spotify_url: link,
                        explicit,
                        is_liked: false,
                        added_at: now_epoch_ms(),
                    })
                })
                .collect();
        }

        if let Some(arr) = chart
            .get("playlists")
            .and_then(|t| t.get("data"))
            .and_then(|d| d.as_array())
        {
            top_playlists = arr
                .iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let name = item.get("title")?.as_str()?.to_string();
                    let owner = item
                        .get("user")
                        .and_then(|u| u.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Deezer")
                        .to_string();
                    let total_tracks = item
                        .get("nb_tracks")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = best_deezer_cover(item);
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    Some(SpotifyPlaylistSummary {
                        id: format!("dz_{id}"),
                        name,
                        owner,
                        description: String::new(),
                        total_tracks,
                        cover_url,
                        spotify_url: link,
                    })
                })
                .collect();
        }

        if let Some(arr) = chart
            .get("albums")
            .and_then(|t| t.get("data"))
            .and_then(|d| d.as_array())
        {
            top_albums = arr
                .iter()
                .filter_map(|item| {
                    let id = item.get("id")?.as_u64()?.to_string();
                    let name = item.get("title")?.as_str()?.to_string();
                    let artist = item
                        .get("artist")
                        .and_then(|a| a.get("name"))
                        .and_then(|v| v.as_str())
                        .unwrap_or("Unknown Artist")
                        .to_string();
                    let total_tracks = item
                        .get("nb_tracks")
                        .and_then(|v| v.as_u64())
                        .unwrap_or(0) as u32;
                    let cover_url = best_deezer_cover(item);
                    let link = item.get("link").and_then(|v| v.as_str()).map(String::from);

                    Some(SpotifyAlbumSummary {
                        id: format!("dz_{id}"),
                        name,
                        artist,
                        total_tracks,
                        cover_url,
                        release_date: None,
                        record_type: item
                            .get("record_type")
                            .and_then(|v| v.as_str())
                            .map(|s| s.trim().to_lowercase())
                            .filter(|s| !s.is_empty()),
                        spotify_url: link,
                    })
                })
                .collect();
        }
    }

    // Prefer server-cached Morocco chart (<5ms); fallback to local 6h-cached Apple RSS -> Deezer resolver.
    let morocco_tracks = if let Some(from_server) = server_morocco.filter(|v| !v.is_empty()) {
        from_server
    } else {
        let cached_morocco = {
            let guard = morocco_cache().lock().await;
            guard.as_ref().and_then(|(ts, list)| {
                if ts.elapsed() < MOROCCO_CACHE_TTL && !list.is_empty() {
                    Some(list.clone())
                } else {
                    None
                }
            })
        };

        if let Some(list) = cached_morocco {
            list
        } else {
            let ma_rss_url =
                "https://rss.applemarketingtools.com/api/v2/ma/music/most-played/15/songs.json";
            let ma_res = get_json(http, ma_rss_url).await;
            let mut fallback_items: Vec<TrackMetadata> = Vec::new();
            if let Ok(ma) = ma_res {
                if let Some(arr) = ma
                    .get("feed")
                    .and_then(|f| f.get("results"))
                    .and_then(|r| r.as_array())
                {
                    fallback_items = arr
                        .iter()
                        .filter_map(|item| {
                            let id = item.get("id")?.as_str()?.to_string();
                            let title = item.get("name")?.as_str()?.to_string();
                            let artist = item
                                .get("artistName")
                                .and_then(|v| v.as_str())
                                .unwrap_or("Unknown Artist")
                                .to_string();
                            let cover_url = upgrade_itunes_artwork(
                                item.get("artworkUrl100").and_then(|v| v.as_str()),
                            );
                            let release_date = item
                                .get("releaseDate")
                                .and_then(|v| v.as_str())
                                .map(String::from);
                            let link =
                                item.get("url").and_then(|v| v.as_str()).map(String::from);

                            Some(TrackMetadata {
                                id: format!("ma_{id}"),
                                title,
                                artist,
                                artist_id: None,
                                album: "Top Morocco".to_string(),
                                duration_ms: 0,
                                cover_url,
                                local_cover_path: None,
                                local_audio_path: None,
                                release_date,
                                spotify_url: link,
                                explicit: false,
                                is_liked: false,
                                added_at: now_epoch_ms(),
                            })
                        })
                        .collect();
                }
            }

            let sem = Arc::new(Semaphore::new(5));
            let mut handles = Vec::with_capacity(fallback_items.len());
            for fallback in fallback_items {
                let http_c = http.clone();
                let sem_c = sem.clone();
                handles.push(tokio::spawn(async move {
                    let _permit = sem_c.acquire_owned().await.ok();
                    if let Some(dz) =
                        resolve_deezer_track(&http_c, &fallback.title, &fallback.artist).await
                    {
                        dz
                    } else {
                        fallback
                    }
                }));
            }

            let mut resolved = Vec::with_capacity(handles.len());
            for h in handles {
                if let Ok(track) = h.await {
                    resolved.push(track);
                }
            }

            if !resolved.is_empty() {
                let mut guard = morocco_cache().lock().await;
                *guard = Some((Instant::now(), resolved.clone()));
            }
            resolved
        }
    };

    let morocco_new_releases =
        if let Some(from_server) = server_morocco_releases.filter(|v| !v.is_empty()) {
            from_server
        } else {
            fetch_morocco_new_releases(http, &morocco_tracks).await
        };

    Ok(HomeFeed {
        trending_tracks,
        morocco_tracks,
        morocco_new_releases,
        top_playlists,
        top_albums,
    })
}
