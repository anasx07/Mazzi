use serde::{Deserialize, Serialize};

fn default_metadata_source() -> String {
    "deezer".to_string()
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyConfig {
    #[serde(default)]
    pub client_id: String,
    #[serde(default)]
    pub client_secret: String,
    #[serde(default = "default_metadata_source")]
    pub metadata_source: String, // "deezer" | "itunes" | "spotify"
    #[serde(default)]
    pub download_dir: String, // empty = default ~/Music/Mazzi
    #[serde(default)]
    pub server_url: String,
    #[serde(default)]
    pub server_api_key: String,
    #[serde(default)]
    pub auto_upload_to_server: bool,
    #[serde(default = "default_true")]
    pub delete_local_after_upload: bool,
}

impl Default for SpotifyConfig {
    fn default() -> Self {
        Self {
            client_id: String::new(),
            client_secret: String::new(),
            metadata_source: default_metadata_source(),
            download_dir: String::new(),
            server_url: String::new(),
            server_api_key: String::new(),
            auto_upload_to_server: false,
            delete_local_after_upload: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerTrackInfo {
    pub id: String,
    #[serde(default)]
    pub aliases: Vec<String>,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub album: String,
    #[serde(default)]
    pub ext: String,
    #[serde(default)]
    pub audio_quality: String,
    #[serde(default)]
    pub bitrate_kbps: u32,
    pub file_name: String,
    pub size_bytes: u64,
    pub stream_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerHealth {
    pub status: String,
    pub version: String,
    pub auth_enabled: bool,
    pub track_count: u64,
    pub playlist_count: u64,
    pub storage_bytes: u64,
    pub yt_dlp_available: bool,
    #[serde(default)]
    pub yt_dlp_version: Option<String>,
    pub ffmpeg_available: bool,
    #[serde(default)]
    pub ffmpeg_version: Option<String>,
    #[serde(default)]
    pub queued_jobs: u64,
    #[serde(default)]
    pub audio_quality: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerUploadResult {
    pub id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub ext: String,
    #[serde(default)]
    pub audio_quality: String,
    #[serde(default)]
    pub bitrate_kbps: u32,
    pub file_name: String,
    pub size_bytes: u64,
    pub stream_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloaderStatus {
    pub yt_dlp_available: bool,
    pub yt_dlp_command: Option<String>,
    pub yt_dlp_version: Option<String>,
    pub ffmpeg_available: bool,
    pub ffmpeg_version: Option<String>,
    pub default_download_dir: String,
    pub active_download_dir: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DownloadProgress {
    pub track_id: String,
    pub status: String, // "searching" | "downloading" | "processing" | "done" | "error"
    pub percent: f32,
    pub message: String,
    pub file_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackMetadata {
    pub id: String,
    pub title: String,
    pub artist: String,
    #[serde(default)]
    pub artist_id: Option<String>,
    pub album: String,
    pub duration_ms: u64,
    pub cover_url: Option<String>,
    pub local_cover_path: Option<String>,
    pub local_audio_path: Option<String>,
    pub release_date: Option<String>,
    pub spotify_url: Option<String>,
    #[serde(default)]
    pub explicit: bool,
    pub is_liked: bool,
    pub added_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PlaylistMetadata {
    pub id: String,
    pub name: String,
    pub description: String,
    pub owner: String,
    pub cover_url: Option<String>,
    pub local_cover_path: Option<String>,
    pub spotify_url: Option<String>,
    pub source_type: String, // "playlist" | "album" | "custom"
    #[serde(default)]
    pub is_public: Option<bool>,
    pub tracks: Vec<TrackMetadata>,
    pub imported_at: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct LibraryState {
    pub playlists: Vec<PlaylistMetadata>,
    pub saved_tracks: Vec<TrackMetadata>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyAlbumSummary {
    pub id: String,
    pub name: String,
    pub artist: String,
    pub total_tracks: u32,
    pub cover_url: Option<String>,
    pub release_date: Option<String>,
    #[serde(default)]
    pub record_type: Option<String>,
    pub spotify_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyPlaylistSummary {
    pub id: String,
    pub name: String,
    pub owner: String,
    pub description: String,
    pub total_tracks: u32,
    pub cover_url: Option<String>,
    pub spotify_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistSummary {
    pub id: String,
    pub name: String,
    pub picture_url: Option<String>,
    #[serde(default)]
    pub fans: u64,
    #[serde(default)]
    pub albums_count: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ArtistProfile {
    pub id: String,
    pub name: String,
    pub picture_url: Option<String>,
    #[serde(default)]
    pub fans: u64,
    #[serde(default)]
    pub albums_count: u32,
    #[serde(default)]
    pub top_tracks: Vec<TrackMetadata>,
    #[serde(default)]
    pub albums: Vec<SpotifyAlbumSummary>,
    #[serde(default)]
    pub related_artists: Vec<ArtistSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResults {
    pub tracks: Vec<TrackMetadata>,
    #[serde(default)]
    pub artists: Vec<ArtistSummary>,
    pub albums: Vec<SpotifyAlbumSummary>,
    pub playlists: Vec<SpotifyPlaylistSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub cover_count: u64,
    pub total_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct HomeFeed {
    pub trending_tracks: Vec<TrackMetadata>,
    pub morocco_tracks: Vec<TrackMetadata>,
    #[serde(default)]
    pub morocco_new_releases: Vec<SpotifyAlbumSummary>,
    pub top_playlists: Vec<SpotifyPlaylistSummary>,
    pub top_albums: Vec<SpotifyAlbumSummary>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SeedArtistInfo {
    pub id: String,
    pub name: String,
    pub score: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ForYouFeed {
    #[serde(default)]
    pub seed_artists: Vec<SeedArtistInfo>,
    #[serde(default)]
    pub tracks: Vec<TrackMetadata>,
    #[serde(default)]
    pub generated_at: u64,
}
