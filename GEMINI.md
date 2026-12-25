# Mazzi Desktop — Agent Workflow Rules

## Project Overview
- **Stack:** Tauri v2 + React 19 + TypeScript + Vite + Tailwind CSS + Rust (`src-tauri/`).
- **Role:** Desktop client for Mazzi (home-IP `yt-dlp` + `FFmpeg` audio ingestion, offline playback, VPS streaming & pre-fetch, metadata search/import via Deezer/iTunes/Spotify).
- **Backend Server:** Separate repo (`anasx07/mazzi-server`, Go + embedded Web UI).

## Security Rules (NEVER violate)
- NEVER commit `.env`, API keys, client secrets, `settings.json`, `library.json`, downloaded audio files, or compiled binaries/installers.
- NEVER hardcode server URLs, admin passwords, or API tokens in tracked source files.

## Mandatory Git Workflow (After EVERY Completed Task)
1. **Verify build first:**
   - `npm run build` (`tsc && vite build`)
   - `cargo check --manifest-path src-tauri/Cargo.toml`
2. **Branch → Commit → Push → PR → Squash-merge:**
   - Never push directly to `main`.
   - Create a short-lived branch (`feat/...`, `fix/...`, `chore/...`), commit with a conventional message, push, open a PR with `gh pr create`, and squash-merge into `main`.
3. **NEVER bump version numbers before Release approval:**
   - Do **NOT** change version strings during normal feature/fix PRs.
   - Only bump versions **after** the user explicitly approves a Release.
4. **Always ask about Release after completing work:**
   - After committing/pushing/merging, **always ask the user:**
     > "Bghiti ndir Release jdida (`vX.Y.Z`) f GitHub?"
   - If the user says **yes**:
     1. **Version Bumping Checklist (update ALL places below):**
        - `package.json` → `"version": "X.Y.Z"`
        - `src-tauri/Cargo.toml` → `version = "X.Y.Z"`
        - `src-tauri/tauri.conf.json` → `"version": "X.Y.Z"`
     2. Branch → Commit → Push → PR → Squash-merge the version bump to `main`.
     3. Create and push the tag: `git tag vX.Y.Z && git push origin vX.Y.Z`.
     4. Confirm the release workflow succeeds and publishes the desktop build artifacts.
     5. **ALWAYS write professional `3x-ui`-style Release Notes** (never leave plain auto-generated notes!). Review all commits/PRs since the previous tag (`git log <prev-tag>..HEAD --oneline`) and update the release body via `gh release edit vX.Y.Z --notes-file <file>` using this structure:
        - `## 🚀 <Headline Summary>` with 1-line bold highlights per major change.
        - `## ⚠️ Before you upgrade` (`### Action required` if breaking, `### Automatic — no action needed`, and `### Requirements`).
        - Categorized sections: `### 🔐 Security`, `### 🆕 New`, `### 🛠️ Fixes & Improvements` — linking every PR (`[#N](https://github.com/anasx07/Mazzi/pull/N)`).
