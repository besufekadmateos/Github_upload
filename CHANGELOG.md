# Changelog

## 0.19.0 — Offline cache
- Repository lists, repository details, branches, issues, pull requests, releases, workflow runs, notifications, starred repositories and gists are saved on the phone and shown **instantly on launch and without a connection**, then refreshed from GitHub when online.
- Safe by design: the access token is never written to the cache (the cache is refused if it would contain it), the cache belongs to one account and is discarded for another, file contents and other large data are not cached, entries older than 14 days are ignored, and everything is deleted when you disconnect.
- Settings: **Offline cache** switch (on by default) and **Clear offline data**.
- No new dependencies.

## 0.18.0 — Gists and repository access
- **Gists** (Overview quick action): list your gists, create public or secret gists, view and edit files, add or delete files, change the description, delete a gist, open on GitHub. Gists need GitHub's `gist` permission: the app now requests it, and if your current sign-in lacks it the Gists screen explains and offers **Reconnect** (disconnect and connect again once).
- **Access tab** (repository admins): see everyone with access, invite collaborators with a role (Read, Triage, Write, Maintain, Admin), change roles, remove people, and see or cancel pending invitations.
- No new dependencies.

## 0.17.0 — Upload several ZIP versions in order
- New screen **Upload ZIP versions** (Overview quick action): select many ZIP files at once, each a different version of a project, and upload them in order, **one commit per version**.
- Versions are detected from the file names (v1, 1.2.0, 2.0-rc1, …) and sorted naturally (v2 before v10, 1.9.1 before 1.10.0, release candidates before finals). You can edit each version, re-sort by version or name, and reorder with the arrows.
- Three ways to apply each version: **Replace (mirror)** — the branch equals each ZIP exactly, files removed between versions are deleted in the same commit; **Add on top** — add/overwrite only; **Separate folders** — each version in its own folder (pattern like `v{version}`).
- Commit message pattern (`Version {version}`), optional **tag** or **tag + release** per version created at that version's commit.
- Safety: files with likely passwords/tokens are left out, secret files stay excluded, a failed version stops the run (retry or skip it), Stop cancels without a half-made commit, duplicate versions are rejected when they would clash on folder or tag names, and mirror mode never deletes a file whose upload failed.
- Engine: `uploadProject` gained `replaceMode`; `pickZipFiles` for multi-select; shared `RepoBranchPicker`; `src/utils/versionUtils.ts`. No new dependencies.

## 0.16.0 — Saved sign-in fix and repository creation wizard
- **Fixed: GitHub login was required on every app open.** Causes found and fixed:
  - The whole GitHub profile response (about 2 KB) was stored next to the token in secure storage; only a small profile is stored now.
  - Saving was never verified. The app now reads the session back after saving. If Android secure storage does not work on the device, it falls back to the app's private storage (with a notice in Settings) so you stay signed in.
  - Reading failures looked like "not signed in". Reads now retry (the Android keystore can be briefly unavailable at cold start) and, if they still fail, Settings shows a message with **Try again** instead of silently logging you out.
  - Screens could draw before the saved session was restored. The app now waits for it (with a 10 s safety timeout) before showing anything.
  - The token is verified quietly in the background after start. Only a definite rejection by GitHub (revoked token) signs you out; being offline never does.
- **Create repository wizard**: choose owner (you or an organization), description, topics, visibility, `.gitignore` template (searchable), licence, README, and optionally open the upload screen right after creating.
- No new dependencies.

## 0.15.0 — Download repositories and files
- **Download a repository as a ZIP** of any branch or tag: the Download button on the repository screen (uses the branch you are viewing), the download icon in the Files tab, and a "Source code (ZIP)" row on every release and a download icon on every tag.
- **Download a single file** from the file viewer ("Download to phone"). Works for binary and large files and for private repositories.
- Progress is shown while downloading. The file is saved in a folder you choose with Android's folder picker (no storage permission needed); the folder is remembered and can be reset in Settings > Download folder.
- Saving is limited to 150 MB per file because the copy into the chosen folder goes through memory. No new dependencies.

## 0.14.0 — GitHub Actions
- **Actions tab** in every repository: workflow runs with status, branch, trigger and duration; auto-refreshes every 10 s while something is running.
- Tap a run to see its jobs and steps, build artifacts, and to **re-run all**, **re-run failed jobs** or **cancel**.
- **Run a workflow** manually (workflows with a `workflow_dispatch` trigger, such as the Android APK build) on any branch or tag.
- Logs and artifact downloads open on GitHub. No new dependencies.

## 0.13.0 — Compare branches, pull request creation, fork, insights
- **Compare branches** (`app/compare.tsx`): choose base and head, see ahead/behind, commits and file diffs; open from the compare icon on any branch in the Branches tab.
- **Create a pull request** right from the comparison (title, description) and jump straight to its review screen.
- **Fork** button for repositories you do not own.
- **Overview insights**: 52-week commit activity chart and top contributors.
- API helper now tolerates empty 202 responses (statistics still being computed). No new dependencies.

## 0.12.0 — Move/rename, notifications, starred
- **Move / rename** a file (Move button in the file view) or a whole folder (folder icon in the Files tab). Done with the Git Data API in a single commit that reuses existing blobs, so it works for binary and large files. Refuses to overwrite existing paths or move a folder into itself.
- **Notifications inbox** (`app/notifications.tsx`): unread/all, mark one or all as read, tap to open the issue, pull request, commit or repository inside the app.
- **Starred repositories** (`app/starred.tsx`) with filter; tap to open.
- Overview quick actions for Notifications and Starred. No new dependencies.

## 0.11.0 — Code search, releases and tags
- **Search tab** in every repository: search file contents (default branch) and tap a result to open the file in the Files tab.
- **Releases tab**: list releases with their downloadable files, create a release (tag, title, notes or auto-generated notes, pre-release, draft) from the default branch, delete a release, and view tags. A new `v*` tag also triggers the Android APK workflow.
- No new dependencies.

## 0.10.0 — Hidden folders / workflow upload fix, Android navigation bar fix, comments
- **Fixed: uploading `.github/workflows/*` failed.** GitHub rejects workflow files unless the OAuth token has the `workflow` scope; the app only requested `read:user` and `repo`. The app now requests `workflow` too. **Existing users must disconnect and connect again once** (Settings) to grant it.
- Before uploading, the app checks the token's scopes and, if the upload contains `.github/workflows/` files but the permission is missing, shows a warning with a **Reconnect** button instead of failing after the fact. GitHub's rejection is also translated into a clear message (upload and file editor).
- Hidden files/folders (names starting with a dot, e.g. `.github`, `.gitignore`, `.env.example`) are uploaded; the preview shows how many hidden files are included. Secret-like files (`.env`, keys, `.npmrc`) stay excluded by default as before.
- **Fixed: bottom tab bar overlapped Android's navigation buttons/gesture bar.** The tab bar now grows by the system bottom inset, and every non-tab screen pads its content by the inset so the last items are never covered.
- **Comments:** new Issue screen (description, comments, add/delete your own comments, close/reopen) and a comments section on pull requests.
- No new npm dependencies.

## 0.9.0 — Single file upload and cloud APK build
- **Upload a single file** (`app/upload-file.tsx`): pick any file (up to 25 MB), choose repository and branch, type the target path (folders are created automatically), and commit. It checks whether the path already exists and warns before replacing, retries once if the file changed meanwhile, and records the upload in history.
- Entry points: Overview quick action, and the new upload button in a repository's Files tab (pre-fills repository, branch and current folder).
- **GitHub Actions workflow** `.github/workflows/android-release.yml` builds a release APK on demand or on `v*` tags, uploads it as an artifact and attaches it to the Release on tag builds. See `BUILD_APK.md`.
- `plugins/withReleaseSigning.js`: optional signing with your own keystore via repository secrets (default signs with the debug key, installable for testing).
- `app.json`: added `scheme`, Android `versionCode`, and the signing plugin. No new npm dependencies.

## 0.8.0 — Commit diffs and pull request review
- Tap a commit to see its message, author, totals and a per-file colored diff (`app/commit.tsx`).
- Tap a pull request to see details, commits/files/additions/deletions and the changed files with diffs (`app/pull.tsx`).
- Merge a pull request (merge, squash or rebase) with a confirmation, close it without merging, or reopen it. Draft and conflicting pull requests cannot be merged from the app.
- New `src/components/DiffView.tsx`; new API calls in `src/services/repoService.ts`. No new dependencies.

## 0.7.0 — Full repository management
- **Repository screen is now tabbed**: Overview, Files, Commits, Branches, Issues & PRs, Settings (Settings only for admins).
- **Files**: browse any branch folder by folder, read text files, view the README, create new files, edit and commit, delete files.
- **Commits**: history per branch with author, date and short SHA; paged; opens on GitHub.
- **Branches**: list, switch the branch you are viewing, create a branch from the current one, delete branches (default and protected branches are guarded).
- **Issues & PRs**: list open/closed, create issues, close/reopen issues, list pull requests (merged/draft state), open on GitHub.
- **Settings**: rename, description, website, topics, visibility, default branch, archive, and delete (type the full name to confirm).
- **Star / unstar**, **favorites** (pinned to the top of the list and dashboard), **share** link and a one-tap **Upload here** shortcut that pre-selects the repository in the upload screen.
- **Repositories tab**: sort (recent / name / stars), new Favorites and Forks filters, search now includes topics, Fork/Archived badges.
- **Upload history**: every finished upload is recorded (last 50) with a link to the commit; shown on the dashboard and in Settings.
- **Settings tab**: default commit message, confirm-before-delete switch, GitHub API rate-limit check, reset local data.
- Upload screen lists favorite and recent repositories first.
- Read-only repositories hide write actions automatically.
- New files: `src/services/repoService.ts`, `src/store/prefsStore.ts`, `src/components/ui.tsx`, `src/components/repo/*`, `app/history.tsx`, `.env.example`.
- No new npm dependencies. Preferences are stored in the app's document directory (no tokens are stored there).

## 0.6.0 — Folder & ZIP upload to GitHub (Android)
- New upload screen (`src/screens/ProjectUploadScreen.tsx`, routed from `app/upload/index.tsx`) with **Upload Folder** (Android SAF) and **Upload ZIP File** sources.
- ZIPs are copied into the app cache, checked for password protection, extracted with `react-native-zip-archive`, unwrapped when they contain a single top-level folder, scanned, and cleaned up. The ZIP itself is never uploaded.
- Recursive scanner preserves relative paths, excludes `node_modules`, `.git`, `.DS_Store`, `__MACOSX`, `Thumbs.db`, `.expo`, `dist`, `build` (and more), rejects `..`/absolute paths, and flags secret files and files containing credentials.
- Choose repository, branch, commit message, optional target folder, and upload method (Auto / Single commit via Git Data API / Per file via Contents API).
- Progress with current file, counts, percent and cancel; results with commit link, per-file errors and **Retry failed files**.
- Typed errors for invalid/expired token, missing permission, repository/branch not found, empty repository, rate limit, file too large, network failure, corrupt/password-protected/empty ZIP, and path conflicts.
- New dependencies: `react-native-zip-archive`, `expo-dev-client`. Requires an Android development build (not Expo Go) for ZIP extraction.
- Existing authentication, repository browsing/creation and the Projects tab are unchanged.

## 0.5.0 — Local Project Browser
- Added Android Storage Access Framework folder selection using Expo FileSystem legacy SAF APIs supported by the SDK 54 project.
- Persists the selected folder URI locally with Expo SecureStore and restores the last selected folder on app launch.
- Recursively scans selected folders with depth and entry limits for mobile performance.
- Adds file/folder listing, path search, refresh, included/excluded counts, and selected file-size summary.
- Excludes generated folders and sensitive files by default; default-excluded entries are locked against accidental inclusion.
- Folder selection and scanning are local only. No files are uploaded in this phase.
- No new npm dependencies.

## 0.4.0 — Phase 4: Repository Manager

- Replaced static sample repositories with live data from `GET /user/repos`.
- Added paginated repository loading and local search.
- Added all/private/public visibility filters and manual refresh.
- Added repository details with metadata, language statistics, and topics.
- Added public/private repository creation with optional description and README initialization.
- Added GitHub API error handling for authentication, rate limits, missing repositories, and validation errors.
- Added live repository count to the dashboard.
- Preserved Device Flow authentication and SecureStore sessions from v0.3.3.
- Updated application version metadata to 0.4.0.

## 0.3.3 — Device Flow Authentication

- Replaced redirect-based OAuth with GitHub Device Flow for Android-only use.
- Added secure session storage and GitHub profile loading.


## 0.5.0 — Local Project Browser
- Added Android Storage Access Framework folder selection using Expo FileSystem legacy SAF APIs supported by the SDK 54 project.
- Persists the selected folder URI locally with Expo SecureStore and restores the last selected folder on app launch.
- Recursively scans selected folders with depth and entry limits for mobile performance.
- Adds file/folder listing, path search, refresh, included/excluded counts, and selected file-size summary.
- Excludes generated folders and sensitive files by default; default-excluded entries are locked against accidental inclusion.
- Folder selection and scanning are local only. No files are uploaded in this phase.
- No new npm dependencies.
