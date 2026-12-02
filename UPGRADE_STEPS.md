# v0.6.0 upgrade — Folder & ZIP upload to GitHub (Android)

Each step is a complete, runnable copy of the project. Apply them in order
(or jump straight to the last one). Nothing in earlier steps changes the
running app until the upload screen is wired in at Step 5.

## Step 1 — Path utilities and project scanner
Added (no UI change, no new dependencies):
- `src/utils/pathUtils.ts` — normalize/validate paths, block `..` and absolute paths,
  target-prefix handling, ZIP wrapper-folder detection/stripping, GitHub URL path encoding,
  case-insensitive path-conflict detection.
- `src/utils/projectScanner.ts` — recursive scan returning `absolutePath`, `relativePath`,
  `fileName`, `fileSize`, `extension`, `mimeType`; default exclusions (`node_modules`, `.git`,
  `.DS_Store`, `__MACOSX`, `Thumbs.db`, `.expo`, `dist`, `build`, …); secret-file and
  credential-content detection; 25 MB per-file limit.
- `src/utils/fsAdapters.ts` — Android SAF (`content://`) and app-private (`file://`) adapters,
  Base64 file reading, SAF folder picker.

Run: `npm install && npm run typecheck && npx expo start -c` (Expo Go still works at this step).

## Step 2 — ZIP service + native dependency
Added:
- `src/services/zipService.ts` — pick a `.zip` with the document picker, copy it into the
  app's private cache (`cache/zip-uploads/<id>/source.zip`), detect password protection,
  extract with `react-native-zip-archive`, auto-strip a single wrapper folder
  (`my-repo-main/src/App.tsx` → `src/App.tsx`), scan the result, delete the ZIP copy, and clean
  up extracted files on failure or on request. Typed `ZipError` kinds:
  `not_zip`, `too_large`, `copy_failed`, `password`, `corrupt`, `empty`, `native_missing`.
- `eas.json` with a `development` (dev-client APK) profile.
- `package.json`: `react-native-zip-archive`, `expo-dev-client`, scripts `build:dev`,
  `start:dev`, `android:dev`.

Install and rebuild (needed from this step on, because a native module was added):
```bash
npm install
npx expo install --fix          # aligns versions with Expo SDK 54
npm run typecheck
npx eas-cli login               # once
npm run build:dev               # cloud build of the Android development APK
# install the APK on your phone, then:
npm run start:dev
```
The app still opens in Expo Go at this step (the ZIP module is not imported by any screen
yet), but Step 5 requires the development build.

## Step 3 — GitHub upload service
Added `src/services/githubService.ts` (the existing `githubApi.ts` is untouched):
- Typed `GitHubError` with kinds: `auth`, `permission`, `rate_limit`, `repo_not_found`,
  `branch_not_found`, `empty_repo`, `too_large`, `conflict`, `invalid_path`, `network`,
  `read_failed`, `cancelled`, …
- `listUploadableRepositories`, `getRepositoryInfo` (checks push permission), `listBranches`,
  `getBranchHead`.
- `uploadProject()` with two strategies:
  - **Contents API** — `GET` existing file for its SHA, then `PUT /contents/{path}` with or
    without SHA; one commit per file; retries once if the SHA changed meanwhile.
  - **Git Data API** — blobs (4 in parallel, Base64) → one tree on top of the branch's tree →
    one commit → fast-forward `PATCH` of the branch ref. Cancelling before the commit leaves
    the repository unchanged.
  - **Auto** picks Contents for ≤ 15 files and ≤ 2 MB, otherwise Git Data. Empty repositories
    always use Contents (the Git Data API needs an existing commit).
- Target-prefix support, path validation, duplicate/case-conflict detection, progress
  callbacks (current file, completed, failed, total, percent), AbortSignal cancel.
- Headers: `Authorization: Bearer`, `Accept: application/vnd.github+json`,
  `Content-Type: application/json`. The token is never logged or put in messages.

No UI change; run the same commands as Step 2.

## Step 4 — UI components
Added (not yet shown on any screen):
- `src/components/FilePreviewList.tsx` — searchable relative-path list with
  All/Included/Excluded filters, per-file include toggle, reason badges (excluded by default,
  possible secret, too large, invalid path), list of skipped folders, paging for large projects.
- `src/components/UploadProgress.tsx` — `UploadProgress` (phase, current file, completed/total,
  percent bar, cancel) and `UploadResultCard` (uploaded/failed counts, per-file errors,
  commit or repository link, “Retry failed files”).

No new dependencies; run the same commands as Step 2.

## Step 5 — Upload screen wired in (final, v0.6.0)
Added / changed:
- `src/screens/ProjectUploadScreen.tsx` — full workflow: source (Folder / ZIP), file preview
  and toggles, secret confirmations, repository + branch + commit message + target folder +
  method, progress with cancel, results with commit link and retry-failed.
- `app/upload/index.tsx` — now a one-line wrapper that renders the new screen
  (the old static “workflow planned” page is replaced).
- Version 0.6.0 in `package.json`, `app.json`, and the version labels on the Overview,
  Repositories, Projects and Settings tabs; Projects tab footer note points to the upload screen.
- `README.md` and `CHANGELOG.md` updated.

The ZIP service is loaded on demand, so folder upload also works in Expo Go; ZIP upload needs
the development build from Step 2 (`npm run build:dev`, then `npm run start:dev`).

## Step 6 — Fix: sub-folders were not scanned (folder upload)
Problem: on Android, Expo's legacy `getInfoAsync` does not reliably report SAF (`content://`)
folders as directories, so `src/`, `src/layout/`, … were skipped and only top-level files
were found.

Fix:
- `src/utils/fsAdapters.ts` — SAF listing now detects folders in layers:
  1. the new Expo FileSystem API (`Directory#list()`), which gets each entry's type from the
     Android document provider (works in Expo Go and dev builds);
  2. fallback: `getInfoAsync`, and when it doesn't say “directory”, the entry is probed with
     `StorageAccessFramework.readDirectoryAsync` to see if it has children.
  Children are checked to really belong to the folder being listed (path-escape protection),
  with support for both path-style (`primary:Projects/App/src`) and opaque document ids.
- `src/utils/projectScanner.ts` — scan result now also lists every `folders` entry and
  `emptyFolders` (Git cannot store empty folders).
- `src/services/localProjects.ts` — the Projects tab uses the same adapter, so it shows
  sub-folders too (limits raised to 1,500 entries / 20 levels).

No new dependencies. Works in Expo Go: `npx expo start -c`.

## Step 7 — See the real folder structure before uploading
- `src/components/FilePreviewList.tsx` — new **Folders** view (default): an indented,
  collapsible tree (`src/` → `layout/` → `Header.tsx`) with “N of M files included” per
  folder and a folder checkbox to include/exclude everything inside it. **Flat list** shows
  full relative paths as before.
- `src/screens/ProjectUploadScreen.tsx` — shows the sub-folder count, a live example of how
  the deepest file will be named on GitHub (including the target folder prefix), and a note
  about empty folders (Git doesn't store them). Folder checkboxes never switch on secrets or
  default-excluded files — those still need to be included one by one.

No new dependencies. Works in Expo Go: `npx expo start -c`.

---

# v0.7.0 upgrade — Full repository management
No new dependencies; run `npm install` only if you have not yet, then `npx expo start -c`.

## Step 8 — Repository API layer
`src/services/repoService.ts`: branches, commits, contents, README, issues, pull requests, create/update/delete repository, topics, star, create/edit/delete file, rate limit.

## Step 9 — Preferences store
`src/store/prefsStore.ts`: favorites, recent repositories, upload history, sort order, default commit message, confirm-destructive switch. Saved to `documentDirectory/github-manager-prefs.json`; hydrated in `app/_layout.tsx`.

## Step 10 — Repository tabs
`src/components/ui.tsx` and `src/components/repo/{FilesTab,CommitsBranchesTabs,IssuesTab,SettingsTab}.tsx`; `app/repository/[owner]/[name].tsx` now hosts the tabs plus Star / Favorite / Share / Upload.

## Step 11 — Lists, history, settings, dashboard
Repositories tab (sort, favorites, forks, badges), `app/history.tsx`, new workflow section in Settings, dashboard favorites/recents/real activity, upload screen records history and accepts a pre-selected repository.

## Step 12 — v0.8.0 Commit diffs and pull request review
Added `app/commit.tsx`, `app/pull.tsx`, `src/components/DiffView.tsx`, new calls in `repoService.ts`; Commits and Issues & PRs tabs now open these screens. No new dependencies: `npx expo start -c`.

## Step 13 — v0.9.0 Single file upload and APK workflow
Added `app/upload-file.tsx`, `getPathInfo`/`putFileBase64` in `repoService.ts`, `.github/workflows/android-release.yml`, `plugins/withReleaseSigning.js`, `BUILD_APK.md`. No new dependencies; `npx expo start -c` still works. To build the APK follow `BUILD_APK.md`.

## Step 14 — v0.10.0 Fixes and comments
`src/config/github.ts` now requests the `workflow` scope (reconnect once in Settings). Tab bar and `Screen` respect the Android bottom inset. Added `app/issue.tsx`, `src/components/CommentsSection.tsx`. No new dependencies.

## Step 15 — v0.11.0 Search and releases
Added `src/components/repo/SearchTab.tsx`, `ReleasesTab.tsx` and search/release/tag calls in `repoService.ts`. No new dependencies.

## Step 16 — v0.12.0 Move, notifications, starred
`movePath`, notifications and starred calls in `repoService.ts`; `app/notifications.tsx`, `app/starred.tsx`; MovePanel in `FilesTab.tsx`. No new dependencies.

## Step 17 — v0.13.0 Compare, PR creation, fork, insights
`app/compare.tsx`, `src/components/repo/InsightsCard.tsx`, compare/createPull/fork/contributors/activity calls in `repoService.ts`. No new dependencies.

## Step 18 — v0.14.0 GitHub Actions
`src/components/repo/ActionsTab.tsx` plus workflow run/job/artifact/dispatch calls in `repoService.ts`. No new dependencies.

## Step 19 — v0.15.0 Downloads
`src/services/downloadService.ts`, `src/components/repo/useDownload.ts`; download buttons in the repository header, Files tab, file viewer and Releases tab; remembered folder in `prefsStore` and Settings. No new dependencies.

## Step 20 — v0.16.0 Saved sign-in + creation wizard
`src/services/githubAuth.ts` (slim, verified, retrying session storage with fallback), `src/store/authStore.ts` (restore, background token check, notices), `app/_layout.tsx` (waits for restore), Settings notice banner; `app/repository/create.tsx` wizard with `createRepo`, templates and organizations in `repoService.ts`. No new dependencies.

## Step 21 — v0.17.0 Multi-ZIP version upload
`app/upload-versions.tsx`, `src/components/RepoBranchPicker.tsx`, `src/utils/versionUtils.ts`; `replaceMode` in `uploadProject`; `pickZipFiles` in `zipService.ts`; `createTagRef` in `repoService.ts`. No new dependencies.

## Step 22 — v0.18.0 Gists and access
`app/gists.tsx`, `app/gist.tsx`, `src/components/repo/AccessTab.tsx`, gist and collaborator calls in `repoService.ts`; `gist` added to `GITHUB_SCOPES`. No new dependencies.

## Step 23 — v0.19.0 Offline cache
`src/services/queryPersistence.ts`; `app/_layout.tsx` restores the cache before the first screen and saves while signed in; `offlineCache` preference and Settings controls. No new dependencies.
