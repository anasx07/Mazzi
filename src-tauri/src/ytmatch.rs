use serde::{Deserialize, Serialize};
use std::process::Stdio;
use tokio::process::Command;

use crate::downloader::{apply_no_window_pub, detect_yt_dlp};

#[derive(Debug, Clone, Deserialize)]
struct YtFlatEntry {
    id: Option<String>,
    title: Option<String>,
    channel: Option<String>,
    uploader: Option<String>,
    duration: Option<f64>,
    view_count: Option<f64>,
    webpage_url: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct YtFlatDump {
    entries: Option<Vec<YtFlatEntry>>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YouTubeCandidate {
    pub id: String,
    pub title: String,
    pub channel: String,
    pub duration_sec: u64,
    pub view_count: u64,
    pub url: String,
    pub thumbnail_url: Option<String>,
    pub score: i32,
}

const VARIANT_KEYWORDS: &[&str] = &[
    "slowed",
    "reverb",
    "sped up",
    "speed up",
    "nightcore",
    "8d",
    "remix",
    "live",
    "acoustic",
    "instrumental",
    "cover",
    "mashup",
    "acapella",
    "a capella",
    "bass boosted",
    "chopped",
];

const JUNK_KEYWORDS: &[&str] = &[
    "react",
    "reacts",
    "reaction",
    "reactions",
    "review",
    "breakdown",
    "interview",
    "podcast",
    "trailer",
    "full movie",
    "movie clip",
    "scene",
    "clips",
    "tutorial",
    "type beat",
    "karaoke",
];

fn normalize_text(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut last_space = true;
    for c in s.chars().flat_map(|ch| ch.to_lowercase()) {
        if c.is_alphanumeric() {
            out.push(c);
            last_space = false;
        } else if !last_space {
            out.push(' ');
            last_space = true;
        }
    }
    out.trim().to_string()
}

fn contains_whole_phrase(norm_haystack: &str, phrase: &str) -> bool {
    let np = normalize_text(phrase);
    if np.is_empty() {
        return false;
    }
    let padded_h = format!(" {norm_haystack} ");
    let padded_p = format!(" {np} ");
    padded_h.contains(&padded_p)
}

fn match_tokens(s: &str) -> Vec<String> {
    normalize_text(s)
        .split_whitespace()
        .filter(|t| t.chars().count() >= 2)
        .map(|t| t.to_string())
        .collect()
}

fn primary_artist_name(artist: &str) -> String {
    let lower = artist.to_lowercase();
    for sep in [",", "&", " feat.", " feat ", " ft.", " ft ", " x "] {
        if let Some(idx) = lower.find(sep) {
            if idx > 0 {
                return artist[..idx].trim().to_string();
            }
        }
    }
    artist.trim().to_string()
}

fn score_entry(entry: &YtFlatEntry, artist: &str, title: &str, target_sec: u64) -> i32 {
    let mut score: i32 = 0;
    let cand_title = entry.title.as_deref().unwrap_or("").trim();
    let cand_channel = entry
        .channel
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .or(entry.uploader.as_deref())
        .unwrap_or("")
        .trim();

    let norm_title = normalize_text(cand_title);
    let norm_channel = normalize_text(cand_channel);
    let norm_combined = format!("{norm_title} {norm_channel}");
    let norm_meta = normalize_text(&format!("{artist} {title}"));
    let norm_primary = normalize_text(&primary_artist_name(artist));
    let chan_lower = cand_channel.to_lowercase();

    // 1. Bidirectional variant keywords (slowed, reverb, remix, live, etc.)
    for kw in VARIANT_KEYWORDS {
        let in_meta = contains_whole_phrase(&norm_meta, kw);
        let in_cand = contains_whole_phrase(&norm_title, kw);
        if in_meta && in_cand {
            score += 25;
        } else if in_meta && !in_cand {
            score -= 25;
        } else if !in_meta && in_cand {
            score -= 60;
        }
    }

    // 2. Context-aware non-music / junk keywords (react, reacts, reaction, clips, etc.)
    for kw in JUNK_KEYWORDS {
        if contains_whole_phrase(&norm_combined, kw) && !contains_whole_phrase(&norm_meta, kw) {
            score -= 100;
        }
    }

    // 3. Duration similarity (strongest signal when Deezer duration is known)
    let dur_f = entry.duration.unwrap_or(0.0);
    if target_sec > 10 && dur_f > 0.0 {
        let diff = (dur_f - target_sec as f64).abs();
        score += if diff <= 3.0 {
            60
        } else if diff <= 8.0 {
            38
        } else if diff <= 15.0 {
            18
        } else if diff <= 25.0 {
            0
        } else if diff <= 40.0 {
            -25
        } else {
            -60
        };
        if dur_f > (target_sec as f64) * 2.0 && dur_f > 480.0 {
            score -= 80;
        }
    }

    // 4. Official / Topic / artist channel bonuses
    if chan_lower.ends_with("- topic") {
        score += 50;
    } else if chan_lower.contains("vevo") {
        score += 35;
    } else if !norm_primary.is_empty()
        && (norm_channel == norm_primary || norm_channel.contains(&norm_primary))
    {
        score += 30;
    }

    if contains_whole_phrase(&norm_title, "official audio")
        || contains_whole_phrase(&norm_title, "official video")
        || contains_whole_phrase(&norm_title, "official music video")
        || contains_whole_phrase(&norm_title, "lyrics")
    {
        score += 12;
    }

    // 5. Artist & title token overlap
    if !norm_primary.is_empty() {
        if contains_whole_phrase(&norm_title, &norm_primary)
            || contains_whole_phrase(&norm_channel, &norm_primary)
        {
            score += 25;
        } else {
            score -= 35;
        }
    }

    let norm_req_title = normalize_text(title);
    let t_tokens = match_tokens(title);
    if !t_tokens.is_empty() {
        let matched = t_tokens
            .iter()
            .filter(|tok| contains_whole_phrase(&norm_title, tok))
            .count();
        if matched == 0 {
            // Different song by the same artist (even on a "- Topic" channel with matching duration)
            // must never outrank an actual title match.
            score -= 100;
        } else {
            score += ((matched * 35) / t_tokens.len()) as i32;
            if matched * 2 < t_tokens.len() {
                score -= 35;
            }
            if !norm_req_title.is_empty() && contains_whole_phrase(&norm_title, &norm_req_title) {
                score += 20;
            }
        }
    }

    // 6. View count tie-breaker (0..15)
    let views = entry.view_count.unwrap_or(0.0);
    if views > 0.0 {
        let bonus = ((views + 1.0).log10() * 2.5).floor() as i32;
        score += bonus.clamp(0, 15);
    }

    score
}

/// Validates a user-provided YouTube URL so arbitrary schemes/flags can never be passed to yt-dlp.
pub fn validate_youtube_url(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("YouTube URL is empty.".to_string());
    }
    if trimmed.starts_with('-') {
        return Err("Invalid YouTube URL.".to_string());
    }
    let parsed = reqwest::Url::parse(trimmed)
        .map_err(|_| "Please enter a valid https:// YouTube URL.".to_string())?;
    if parsed.scheme() != "https" && parsed.scheme() != "http" {
        return Err("Only https:// YouTube URLs are allowed.".to_string());
    }
    let host = parsed.host_str().unwrap_or("").to_lowercase();
    let allowed = host == "youtube.com"
        || host == "www.youtube.com"
        || host == "m.youtube.com"
        || host == "music.youtube.com"
        || host == "youtu.be";
    if !allowed {
        return Err("Only YouTube URLs (youtube.com / youtu.be) are supported.".to_string());
    }
    Ok(trimmed.to_string())
}

pub async fn search_candidates(
    app: &tauri::AppHandle,
    artist: &str,
    title: &str,
    target_duration_sec: u64,
    custom_query: Option<&str>,
    limit: usize,
) -> Result<Vec<YouTubeCandidate>, String> {
    let (program, prefix_args, _label, _ver) = detect_yt_dlp(app).await.ok_or_else(|| {
        "yt-dlp is not installed yet. Open Settings -> Downloader to install it automatically."
            .to_string()
    })?;

    let query_text = custom_query
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| format!("{} - {}", artist.trim(), title.trim()));
    if query_text.trim().is_empty() || query_text.trim() == "-" {
        return Ok(vec![]);
    }

    let count = limit.clamp(1, 12);
    let target = format!("ytsearch{count}:{query_text}");

    let mut cmd = Command::new(&program);
    for arg in &prefix_args {
        cmd.arg(arg);
    }
    cmd.arg(&target)
        .args([
            "--flat-playlist",
            "--dump-single-json",
            "--no-warnings",
            "--encoding",
            "utf-8",
        ])
        .env("PYTHONUTF8", "1")
        .env("PYTHONIOENCODING", "utf-8")
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .kill_on_drop(true);
    apply_no_window_pub(&mut cmd);

    let output = tokio::time::timeout(std::time::Duration::from_secs(20), cmd.output())
        .await
        .map_err(|_| "YouTube search timed out.".to_string())?
        .map_err(|e| format!("Failed to run yt-dlp search: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        return Err(if !stderr.is_empty() {
            stderr
        } else {
            "YouTube search failed.".to_string()
        });
    }

    let dump: YtFlatDump = serde_json::from_slice(&output.stdout)
        .map_err(|e| format!("Failed to parse YouTube search results: {e}"))?;

    let mut out = Vec::new();
    for entry in dump.entries.unwrap_or_default() {
        let id = entry.id.as_deref().unwrap_or("").trim().to_string();
        let url = entry
            .webpage_url
            .as_deref()
            .filter(|u| u.starts_with("https://") || u.starts_with("http://"))
            .map(|u| u.to_string())
            .or_else(|| {
                if !id.is_empty() {
                    Some(format!("https://www.youtube.com/watch?v={id}"))
                } else {
                    None
                }
            });
        let Some(url) = url else { continue };
        let cand_title = entry.title.as_deref().unwrap_or("").trim().to_string();
        if cand_title.is_empty() {
            continue;
        }
        let cand_channel = entry
            .channel
            .as_deref()
            .filter(|s| !s.trim().is_empty())
            .or(entry.uploader.as_deref())
            .unwrap_or("YouTube")
            .trim()
            .to_string();
        let score = score_entry(&entry, artist, title, target_duration_sec);
        let thumbnail_url = if !id.is_empty() {
            Some(format!("https://i.ytimg.com/vi/{id}/mqdefault.jpg"))
        } else {
            None
        };
        out.push(YouTubeCandidate {
            id,
            title: cand_title,
            channel: cand_channel,
            duration_sec: entry.duration.unwrap_or(0.0).max(0.0).round() as u64,
            view_count: entry.view_count.unwrap_or(0.0).max(0.0).round() as u64,
            url,
            thumbnail_url,
            score,
        });
    }

    out.sort_by(|a, b| b.score.cmp(&a.score));
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_entry(id: &str, title: &str, channel: &str, duration: f64, views: f64) -> YtFlatEntry {
        YtFlatEntry {
            id: Some(id.to_string()),
            title: Some(title.to_string()),
            channel: Some(channel.to_string()),
            uploader: None,
            duration: Some(duration),
            view_count: Some(views),
            webpage_url: None,
        }
    }

    #[test]
    fn rejects_reaction_video_over_official_track() {
        let official = mk_entry("off1", "MONS - Van helsing (Prod. Nega)", "MONS", 121.0, 1_400_000.0);
        let reaction = mk_entry("rx1", "Hamritox Reacts MONS - Van helsing", "Hamritox Clips", 176.0, 28_000.0);

        let s_off = score_entry(&official, "Mons", "Van Helsing", 121);
        let s_rx = score_entry(&reaction, "Mons", "Van Helsing", 121);
        assert!(s_off > s_rx + 100, "expected official ({s_off}) >> reaction ({s_rx})");
    }

    #[test]
    fn bidirectional_slowed_matching() {
        let slowed = mk_entry("s1", "QMIIR, SALIMA CHICA - TIKI TIKI (Slowed)", "QMIIR - Topic", 121.0, 500_000.0);
        let normal = mk_entry("n1", "QMIIR, SALIMA CHICA - TIKI TIKI", "QMIIR - Topic", 121.0, 800_000.0);

        assert!(
            score_entry(&slowed, "QMIIR", "TIKI TIKI (Slowed)", 121)
                > score_entry(&normal, "QMIIR", "TIKI TIKI (Slowed)", 121)
        );
        assert!(
            score_entry(&normal, "QMIIR", "TIKI TIKI", 121)
                > score_entry(&slowed, "QMIIR", "TIKI TIKI", 121)
        );
    }

    #[test]
    fn rejects_different_song_by_same_artist_on_topic_channel() {
        let right_song = mk_entry(
            "kan1",
            "Fat Mizzo - Kan Drik (Official Music Video)",
            "Fat Mizzo",
            205.0,
            2_500_000.0,
        );
        let wrong_song = mk_entry(
            "kurt1",
            "KURT",
            "Fat Mizzo - Topic",
            189.0,
            1_000_000.0,
        );

        let s_right = score_entry(&right_song, "Fat Mizzo", "Kan Drik", 188);
        let s_wrong = score_entry(&wrong_song, "Fat Mizzo", "Kan Drik", 188);
        assert!(
            s_right > s_wrong + 50,
            "expected Kan Drik ({s_right}) >> KURT ({s_wrong})"
        );
    }

    #[test]
    fn validate_youtube_url_accepts_valid_and_rejects_unsafe() {
        assert!(validate_youtube_url("https://www.youtube.com/watch?v=abc123").is_ok());
        assert!(validate_youtube_url("https://youtu.be/abc123").is_ok());
        assert!(validate_youtube_url("https://music.youtube.com/watch?v=abc123").is_ok());

        assert!(validate_youtube_url("").is_err());
        assert!(validate_youtube_url("--exec=calc").is_err());
        assert!(validate_youtube_url("file:///etc/passwd").is_err());
        assert!(validate_youtube_url("https://evil.com/watch?v=abc123").is_err());
    }
}
