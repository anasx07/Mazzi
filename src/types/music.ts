export type MetadataSource = "deezer" | "itunes" | "spotify";

export interface SpotifyConfig {
  clientId: string;
  clientSecret: string;
  metadataSource: MetadataSource;
  downloadDir?: string;
  serverUrl?: string;
  serverApiKey?: string;
  autoUploadToServer?: boolean;
  deleteLocalAfterUpload?: boolean;
}

export type AudioQuality = "low" | "medium" | "high" | "max";

export interface ServerTrackInfo {
  id: string;
  aliases?: string[];
  title: string;
  artist: string;
  album: string;
  ext?: string;
  audioQuality?: AudioQuality | string;
  bitrateKbps?: number;
  fileName: string;
  sizeBytes: number;
  streamUrl: string;
}

export interface ServerHealth {
  status: string;
  version: string;
  authEnabled: boolean;
  trackCount: number;
  playlistCount: number;
  storageBytes: number;
  ytDlpAvailable: boolean;
  ytDlpVersion?: string | null;
  ffmpegAvailable: boolean;
  ffmpegVersion?: string | null;
  queuedJobs: number;
  audioQuality?: AudioQuality | string | null;
}

export interface ServerUploadResult {
  id: string;
  title: string;
  artist: string;
  ext?: string;
  audioQuality?: AudioQuality | string;
  bitrateKbps?: number;
  fileName: string;
  sizeBytes: number;
  streamUrl: string;
}

export interface DownloaderStatus {
  ytDlpAvailable: boolean;
  ytDlpCommand: string | null;
  ytDlpVersion: string | null;
  ffmpegAvailable: boolean;
  ffmpegVersion: string | null;
  defaultDownloadDir: string;
  activeDownloadDir: string;
}

export interface DownloadProgress {
  trackId: string;
  status: "searching" | "downloading" | "processing" | "done" | "error";
  percent: number;
  message: string;
  filePath: string | null;
}

export interface TrackMetadata {
  id: string;
  title: string;
  artist: string;
  artistId?: string | null;
  album: string;
  durationMs: number;
  coverUrl: string | null;
  localCoverPath: string | null;
  localAudioPath: string | null;
  releaseDate: string | null;
  spotifyUrl: string | null;
  explicit?: boolean;
  isLiked: boolean;
  addedAt: number;
}

export interface PlaylistMetadata {
  id: string;
  name: string;
  description: string;
  owner: string;
  coverUrl: string | null;
  localCoverPath: string | null;
  spotifyUrl: string | null;
  sourceType: "playlist" | "album" | "custom" | string;
  isPublic?: boolean;
  tracks: TrackMetadata[];
  importedAt: number;
}

export interface LibraryState {
  playlists: PlaylistMetadata[];
  savedTracks: TrackMetadata[];
}

export interface SpotifyAlbumSummary {
  id: string;
  name: string;
  artist: string;
  totalTracks: number;
  coverUrl: string | null;
  releaseDate: string | null;
  recordType?: string | null;
  spotifyUrl: string | null;
}

export interface SpotifyPlaylistSummary {
  id: string;
  name: string;
  owner: string;
  description: string;
  totalTracks: number;
  coverUrl: string | null;
  spotifyUrl: string | null;
}

export interface ArtistSummary {
  id: string;
  name: string;
  pictureUrl: string | null;
  fans: number;
  albumsCount: number;
}

export interface ArtistProfile {
  id: string;
  name: string;
  pictureUrl: string | null;
  fans: number;
  albumsCount: number;
  topTracks: TrackMetadata[];
  albums: SpotifyAlbumSummary[];
  relatedArtists: ArtistSummary[];
}

export interface SearchResults {
  tracks: TrackMetadata[];
  artists?: ArtistSummary[];
  albums: SpotifyAlbumSummary[];
  playlists: SpotifyPlaylistSummary[];
}

export interface CacheStats {
  coverCount: number;
  totalBytes: number;
}

export interface HomeFeed {
  trendingTracks: TrackMetadata[];
  moroccoTracks: TrackMetadata[];
  moroccoNewReleases?: SpotifyAlbumSummary[];
  topPlaylists: SpotifyPlaylistSummary[];
  topAlbums: SpotifyAlbumSummary[];
}

export interface SeedArtistInfo {
  id: string;
  name: string;
  score: number;
}

export interface ForYouFeed {
  seedArtists: SeedArtistInfo[];
  tracks: TrackMetadata[];
  generatedAt: number;
}

export type TasteEventType =
  | "play"
  | "complete"
  | "skip"
  | "like"
  | "unlike"
  | "playlist_add";

export type ActiveView =
  | "home"
  | "search"
  | "import"
  | "stats"
  | "people"
  | "profile"
  | "radio"
  | "collection"
  | "playlist"
  | "artist"
  | "liked"
  | "settings";

export interface MyStatsResponse {
  range: "7d" | "30d" | "all";
  profile: {
    id: string;
    name: string;
    role: string;
    balanceBadge: string;
    isAdmin: boolean;
  };
  contribution: {
    tracksUploaded: number;
    bytesUploaded: number;
    helpedPlays: number;
  };
  quota: {
    activeDevices: number;
    maxDevices: number;
    monthlyBytesUsed: number;
    monthlyLimitBytes: number;
    expiresAt?: number;
    allowUpload: boolean;
  };
  listening: {
    totalPlays: number;
    totalMs: number;
    streakDays: number;
    peakHour: number;
    peakLabel: string;
    uniqueTracks: number;
    uniqueArtists: number;
  };
  topTracks: {
    id: string;
    title: string;
    artist: string;
    artistId?: string;
    album: string;
    coverUrl?: string;
    durationMs: number;
    playCount: number;
    totalMs: number;
  }[];
  topArtists: {
    name: string;
    artistId?: string;
    coverUrl?: string;
    playCount: number;
    totalMs: number;
  }[];
  trackPlays: Record<string, number>;
  dailyActivity: {
    day: string;
    plays: number;
    minutes: number;
    bytesDown: number;
    bytesUp: number;
  }[];
  leaderboard: {
    name: string;
    tracksUploaded: number;
    helpedPlays: number;
    isMe: boolean;
  }[];
}

export interface CommunityTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  coverUrl?: string;
  streamUrl: string;
  audioQuality?: string;
  bitrateKbps?: number;
  playCount: number;
  uploadedByName?: string;
  uploadedAt?: number;
}

export interface CommunityPlaylist {
  id: string;
  name: string;
  description: string;
  ownerName: string;
  ownerId: string;
  isMine: boolean;
  coverUrl: string | null;
  sourceType: string;
  trackCount: number;
  likesCount?: number;
  isLiked?: boolean;
  tracks: TrackMetadata[];
  importedAt: number;
}

export interface CommunityFeedResponse {
  mostPlayed: CommunityTrack[];
  recentlyAdded: CommunityTrack[];
  publicPlaylists: CommunityPlaylist[];
}

export type ProfileVisibility = "public" | "friends" | "private";

export interface UserProfileSummary {
  id: string;
  displayName: string;
  bio: string;
  avatarUrl?: string;
  role: string;
  shareStatus: boolean;
  followersVisibility?: ProfileVisibility;
  followingVisibility?: ProfileVisibility;
  artistsVisibility?: ProfileVisibility;
  isMe: boolean;
  followersCount: number;
  followingCount: number;
  isFollowing: boolean;
  followsMe: boolean;
  isMutual: boolean;
  tracksUploaded: number;
  helpedPlays: number;
  publicPlaylistsCount: number;
  liveNow?: {
    deviceName: string;
    deviceOs: string;
    title: string;
    artist: string;
  };
}

export interface UserProfileDetail extends UserProfileSummary {
  canViewFollowers?: boolean;
  canViewFollowing?: boolean;
  canViewArtists?: boolean;
  followers?: { id: string; displayName: string; avatarUrl?: string }[];
  following?: { id: string; displayName: string; avatarUrl?: string }[];
  followedArtists?: {
    artistId: string;
    name: string;
    pictureUrl?: string;
    followedAt: number;
  }[];
  publicPlaylists: CommunityPlaylist[];
  recentUploads: CommunityTrack[];
}

export interface CollabMemberInfo {
  id: string;
  displayName: string;
  avatarUrl?: string;
  isOwner: boolean;
}

export interface CollabTrackEntry {
  track: TrackMetadata;
  addedBy: string;
  addedByName: string;
  addedByAvatar?: string;
  addedAt: number;
}

export interface CollabPlaylistDTO {
  id: string;
  name: string;
  description: string;
  ownerId: string;
  ownerName: string;
  isPublic: boolean;
  canEdit: boolean;
  isOwner: boolean;
  trackCount: number;
  coverUrl?: string | null;
  members: CollabMemberInfo[];
  tracks?: CollabTrackEntry[];
  createdAt: number;
  updatedAt: number;
}

export type RepeatMode = "off" | "all" | "one";
