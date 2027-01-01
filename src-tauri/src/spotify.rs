use base64::engine::general_purpose::STANDARD as BASE64;
use base64::Engine;
use reqwest::Client;
use serde::Deserialize;
use serde_json::Value;
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use tokio::sync::Mutex;

use crate::models::{
    PlaylistMetadata, SearchResults, SpotifyAlbumSummary, SpotifyConfig, SpotifyPlaylistSummary,
    TrackMetadata,
};

pub struct SpotifyClientState {
    cache: Mutex<Option<CachedToken>>,
    pub http: Client,
}

impl Default for SpotifyClientState {
    fn default() -> Self {
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .read_timeout(Duration::from_secs(30))
            .timeout(Duration::from_secs(120))
            .build()
            .unwrap_or_default();
        Self {
            cache: Mutex::new(None),
            http,
        }
    }
}

#[derive(Clone)]
struct CachedToken {
    access_token: String,
    expires_at_epoch: u64,
    client_id: String,
}

#[derive(Deserialize)]
struct TokenResponse {
    access_token: String,
    expires_in: u64,
}

fn now_epoch_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn now_epoch_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

pub fn extract_spotify_id(input: &str, expected_kind: &str) -> Result<(String, String), String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Please paste a Spotify URL or ID.".to_string());
    }

    // Handle spotify:playlist:ID or spotify:album:ID
    if let Some(rest) = trimmed.strip_prefix("spotify:") {
        let parts: Vec<&str> = rest.split(':').collect();
        if parts.len() >= 2 && (parts[0] == "playlist" || parts[0] == "album") {
            return Ok((parts[0].to_string(), parts[1].to_string()));
        }
    }

    // Handle https://open.spotify.com/(intl-xx/)?(playlist|album)/ID?si=...
    for kind in ["playlist", "album"] {
        let marker = format!("/{kind}/");
        if let Some(idx) = trimmed.find(&marker) {
            let after = &trimmed[idx + marker.len()..];
            let id: String = after
                .chars()
                .take_while(|c| c.is_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            if !id.is_empty() {
                return Ok((kind.to_string(), id));
            }
        }
    }

    // Fallback: treat as raw ID
    if trimmed.chars().all(|c| c.is_alphanumeric()) && trimmed.len() >= 10 {
        return Ok((expected_kind.to_string(), trimmed.to_string()));
    }

    Err("Could not recognize a valid Spotify playlist or album URL/ID.".to_string())
}

fn pick_best_image(images: Option<&Vec<Value>>) -> Option<String> {
    images
        .and_then(|arr| arr.first())
        .and_then(|img| img.get("url"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

fn join_artists(artists: Option<&Vec<Value>>) -> String {
    let names: Vec<String> = artists
        .map(|arr| {
            arr.iter()
                .filter_map(|a| a.get("name").and_then(|v| v.as_str()).map(String::from))
                .collect()
        })
        .unwrap_or_default();
    if names.is_empty() {
        "Unknown Artist".to_string()
    } else {
        names.join(", ")
    }
}

fn parse_track_value(item: &Value, fallback_album: Option<&str>, fallback_cover: Option<&str>) -> Option<TrackMetadata> {
    let id = item.get("id")?.as_str()?.to_string();
    let title = item.get("name")?.as_str()?.to_string();
    let artist = join_artists(item.get("artists").and_then(|v| v.as_array()));
    let duration_ms = item
        .get("duration_ms")
        .and_then(|v| v.as_u64())
        .unwrap_or(0);

    let album_obj = item.get("album");
    let album = album_obj
        .and_then(|a| a.get("name"))
        .and_then(|v| v.as_str())
        .map(String::from)
        .or_else(|| fallback_album.map(String::from))
        .unwrap_or_else(|| "Single".to_string());

    let cover_url = album_obj
        .and_then(|a| pick_best_image(a.get("images").and_then(|v| v.as_array())))
        .or_else(|| fallback_cover.map(String::from));

    let release_date = album_obj
        .and_then(|a| a.get("release_date"))
        .and_then(|v| v.as_str())
        .map(String::from);

    let spotify_url = item
        .get("external_urls")
        .and_then(|e| e.get("spotify"))
        .and_then(|v| v.as_str())
        .map(String::from);

    let explicit = item
        .get("explicit")
        .and_then(|v| v.as_bool())
        .unwrap_or(false);

    Some(TrackMetadata {
        id,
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
}

impl SpotifyClientState {
    pub async fn get_token(&self, config: &SpotifyConfig) -> Result<String, String> {
        let client_id = config.client_id.trim();
        let client_secret = config.client_secret.trim();
        if client_id.is_empty() || client_secret.is_empty() {
            return Err(
                "Spotify Client ID & Client Secret are not set. Open Settings to configure them."
                    .to_string(),
            );
        }

        {
            let guard = self.cache.lock().await;
            if let Some(cached) = guard.as_ref() {
                if cached.client_id == client_id && cached.expires_at_epoch > now_epoch_secs() + 60 {
                    return Ok(cached.access_token.clone());
                }
            }
        }

        let auth_header = BASE64.encode(format!("{client_id}:{client_secret}"));
        let resp = self
            .http
            .post("https://accounts.spotify.com/api/token")
            .header("Authorization", format!("Basic {auth_header}"))
            .header("Content-Type", "application/x-www-form-urlencoded")
            .body("grant_type=client_credentials")
            .send()
            .await
            .map_err(|e| format!("Network error connecting to Spotify: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            return Err(format!("Spotify auth failed ({status}): {text}"));
        }

        let token_data: TokenResponse = resp
            .json()
            .await
            .map_err(|e| format!("Invalid token response from Spotify: {e}"))?;

        let mut guard = self.cache.lock().await;
        *guard = Some(CachedToken {
            access_token: token_data.access_token.clone(),
            expires_at_epoch: now_epoch_secs() + token_data.expires_in,
            client_id: client_id.to_string(),
        });

        Ok(token_data.access_token)
    }

    pub async fn invalidate_token(&self) {
        let mut guard = self.cache.lock().await;
        *guard = None;
    }

    async fn get_json(&self, url: &str, token: &str) -> Result<Value, String> {
        let resp = self
            .http
            .get(url)
            .bearer_auth(token)
            .send()
            .await
            .map_err(|e| format!("Spotify request failed: {e}"))?;

        if !resp.status().is_success() {
            let status = resp.status();
            let text = resp.text().await.unwrap_or_default();
            return Err(format!("Spotify API error ({status}): {text}"));
        }

        resp.json::<Value>()
            .await
            .map_err(|e| format!("Failed to parse Spotify response: {e}"))
    }

    pub async fn search(
        &self,
        config: &SpotifyConfig,
        query: &str,
    ) -> Result<SearchResults, String> {
        let trimmed = query.trim();
        if trimmed.is_empty() {
            return Ok(SearchResults {
                tracks: vec![],
                artists: vec![],
                albums: vec![],
                playlists: vec![],
            });
        }

        let token = self.get_token(config).await?;
        let encoded = urlencoding::encode(trimmed);
        let url = format!(
            "https://api.spotify.com/v1/search?q={encoded}&type=track,album,playlist&limit=15"
        );
        let data = self.get_json(&url, &token).await?;

        let tracks = data
            .get("tracks")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| parse_track_value(item, None, None))
                    .collect()
            })
            .unwrap_or_default();

        let albums = data
            .get("albums")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        let id = item.get("id")?.as_str()?.to_string();
                        let name = item.get("name")?.as_str()?.to_string();
                        let artist = join_artists(item.get("artists").and_then(|v| v.as_array()));
                        let total_tracks = item
                            .get("total_tracks")
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32;
                        let cover_url = pick_best_image(item.get("images").and_then(|v| v.as_array()));
                        let release_date = item
                            .get("release_date")
                            .and_then(|v| v.as_str())
                            .map(String::from);
                        let spotify_url = item
                            .get("external_urls")
                            .and_then(|e| e.get("spotify"))
                            .and_then(|v| v.as_str())
                            .map(String::from);
                        Some(SpotifyAlbumSummary {
                            id,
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

        let playlists = data
            .get("playlists")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|item| {
                        if item.is_null() {
                            return None;
                        }
                        let id = item.get("id")?.as_str()?.to_string();
                        let name = item.get("name")?.as_str()?.to_string();
                        let owner = item
                            .get("owner")
                            .and_then(|o| o.get("display_name"))
                            .and_then(|v| v.as_str())
                            .unwrap_or("Spotify")
                            .to_string();
                        let description = item
                            .get("description")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_string();
                        let total_tracks = item
                            .get("tracks")
                            .and_then(|t| t.get("total"))
                            .and_then(|v| v.as_u64())
                            .unwrap_or(0) as u32;
                        let cover_url = pick_best_image(item.get("images").and_then(|v| v.as_array()));
                        let spotify_url = item
                            .get("external_urls")
                            .and_then(|e| e.get("spotify"))
                            .and_then(|v| v.as_str())
                            .map(String::from);
                        Some(SpotifyPlaylistSummary {
                            id,
                            name,
                            owner,
                            description,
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
            artists: vec![],
            albums,
            playlists,
        })
    }

    pub async fn fetch_playlist(
        &self,
        config: &SpotifyConfig,
        playlist_id: &str,
    ) -> Result<PlaylistMetadata, String> {
        let token = self.get_token(config).await?;
        let url = format!("https://api.spotify.com/v1/playlists/{playlist_id}");
        let data = self.get_json(&url, &token).await?;

        let name = data
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Spotify Playlist")
            .to_string();
        let description = data
            .get("description")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .to_string();
        let owner = data
            .get("owner")
            .and_then(|o| o.get("display_name"))
            .and_then(|v| v.as_str())
            .unwrap_or("Spotify")
            .to_string();
        let cover_url = pick_best_image(data.get("images").and_then(|v| v.as_array()));
        let spotify_url = data
            .get("external_urls")
            .and_then(|e| e.get("spotify"))
            .and_then(|v| v.as_str())
            .map(String::from);

        let mut tracks: Vec<TrackMetadata> = Vec::new();
        let mut next_url: Option<String> = None;

        if let Some(tracks_obj) = data.get("tracks") {
            if let Some(items) = tracks_obj.get("items").and_then(|i| i.as_array()) {
                for entry in items {
                    if let Some(track_val) = entry.get("track") {
                        if !track_val.is_null() {
                            if let Some(t) = parse_track_value(track_val, None, cover_url.as_deref()) {
                                tracks.push(t);
                            }
                        }
                    }
                }
            }
            next_url = tracks_obj
                .get("next")
                .and_then(|v| v.as_str())
                .map(String::from);
        }

        // Paginate up to 500 tracks
        let mut pages = 0;
        while let Some(page_url) = next_url {
            if pages >= 5 {
                break;
            }
            let page = self.get_json(&page_url, &token).await?;
            if let Some(items) = page.get("items").and_then(|i| i.as_array()) {
                for entry in items {
                    if let Some(track_val) = entry.get("track") {
                        if !track_val.is_null() {
                            if let Some(t) = parse_track_value(track_val, None, cover_url.as_deref()) {
                                tracks.push(t);
                            }
                        }
                    }
                }
            }
            next_url = page.get("next").and_then(|v| v.as_str()).map(String::from);
            pages += 1;
        }

        Ok(PlaylistMetadata {
            id: format!("pl_{playlist_id}"),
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

    pub async fn fetch_album(
        &self,
        config: &SpotifyConfig,
        album_id: &str,
    ) -> Result<PlaylistMetadata, String> {
        let token = self.get_token(config).await?;
        let url = format!("https://api.spotify.com/v1/albums/{album_id}");
        let data = self.get_json(&url, &token).await?;

        let name = data
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("Spotify Album")
            .to_string();
        let owner = join_artists(data.get("artists").and_then(|v| v.as_array()));
        let cover_url = pick_best_image(data.get("images").and_then(|v| v.as_array()));
        let release_date = data
            .get("release_date")
            .and_then(|v| v.as_str())
            .unwrap_or("");
        let spotify_url = data
            .get("external_urls")
            .and_then(|e| e.get("spotify"))
            .and_then(|v| v.as_str())
            .map(String::from);

        let mut tracks = Vec::new();
        if let Some(items) = data
            .get("tracks")
            .and_then(|t| t.get("items"))
            .and_then(|i| i.as_array())
        {
            for item in items {
                if let Some(mut t) = parse_track_value(item, Some(&name), cover_url.as_deref()) {
                    if !release_date.is_empty() {
                        t.release_date = Some(release_date.to_string());
                    }
                    tracks.push(t);
                }
            }
        }

        let description = if release_date.is_empty() {
            format!("Album by {owner}")
        } else {
            format!("Album by {owner} · {release_date}")
        };

        Ok(PlaylistMetadata {
            id: format!("al_{album_id}"),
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
}
