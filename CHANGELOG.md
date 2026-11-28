# Changelog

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
