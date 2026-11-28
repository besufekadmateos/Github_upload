# Changelog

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
