# GitHub Manager — v0.19.0

**v0.19.0 adds an offline cache: your lists open instantly and stay visible without a connection.**

**v0.18.0 adds a Gists manager and a collaborators/access tab (reconnect once to grant the `gist` permission).**

**v0.17.0: pick several ZIP versions of a project and upload them to GitHub in order, one commit per version (Overview > Upload ZIP versions).**

**v0.16.0 keeps you signed in between launches (verified, retrying secure storage with a private-storage fallback) and adds a richer Create repository wizard.**

**v0.15.0 adds repository (ZIP) and single-file download to the phone.**

**v0.14.0 adds a GitHub Actions tab: watch runs, run workflows, re-run and cancel (great for the APK build).**

**v0.13.0 adds branch comparison with pull request creation, fork, and repository insights.**

**v0.12.0 adds move/rename for files and folders, a notifications inbox and a starred list.**

**v0.11.0 adds code search and a Releases & tags manager.**

**v0.10.0: fixes uploading hidden folders such as `.github/workflows` (needs a one-time reconnect to grant the `workflow` permission), fixes the bottom bar vs. Android navigation buttons, and adds issue/PR comments.**

**v0.9.0 adds single-file upload to a chosen path and a GitHub Actions workflow that builds the release APK** — see `BUILD_APK.md`.

**v0.8.0 adds commit diffs and pull request review/merge** — tap a commit or a pull request in the repository tabs.

**v0.7.0: Full repository management** — files, commits, branches, issues & PRs, repo settings, favorites and upload history, on top of the v0.6.0 folder/ZIP upload.

## What's new in v0.7.0
Open any repository and use the tabs:
- **Overview** — stats, languages, topics, Star / Favorite / Share / Upload.
- **Files** — browse folders on any branch, read files and the README, create, edit and delete files (each is one commit).
- **Commits** — branch history, paged.
- **Branches** — switch, create from the current branch, delete.
- **Issues & PRs** — list, create and close/reopen issues; view pull requests.
- **Settings** (admins) — rename, description, topics, visibility, default branch, archive, delete.

Also: favorites, sorting and Forks/Favorites filters on the Repositories tab, upload history (Overview and Settings), default commit message, confirm-before-delete switch, API rate-limit check.

Deleting a repository needs GitHub's `delete_repo` scope, which is **not** requested by default. To enable it add `'delete_repo'` to `GITHUB_SCOPES` in `src/config/github.ts` and reconnect in Settings.

## Quick start
```bash
cp .env.example .env     # then put your GitHub OAuth App Client ID in it
npm install
npx expo install --fix
npm run typecheck
npx expo start -c        # Expo Go: everything except ZIP upload
```
ZIP upload needs the development build (`npm run build:dev`, then `npm run start:dev`).

---

## v0.6.0 — Folder & ZIP upload to GitHub (Android)

This release builds on v0.4.0 and preserves GitHub Device Flow authentication and the live repository manager. It adds Android folder selection, recursive file inspection, search, and safe file-exclusion controls.

## Requirements
- Node.js and npm in Termux
- Android device with network access
- GitHub OAuth App Client ID with Device Flow enabled

## 1. Configure GitHub authentication

If v0.3.3 is already connecting successfully, keep the same OAuth App and Client ID. Device Flow must remain enabled. The app uses the existing `repo` scope for private repository access and repository creation.

Never put an OAuth client secret or personal access token in this project.

## 2. Configure the project

Copy `.env.example` to `.env` if you have not already done so, then set:

```env
EXPO_PUBLIC_GITHUB_CLIENT_ID=your_actual_client_id
```

## 3. Install and run

```bash
npm install
npm run typecheck
npx expo start -c
```

If you already have the v0.3.3 dependencies installed, you can usually skip `npm install` because this phase adds no new package dependencies.

## v0.6.0 — Upload a folder or ZIP to GitHub

Open **Overview → Prepare an upload**.

1. **Upload Folder** — pick a folder with the Android folder picker. Every nested file keeps its path relative to that folder (`MyProject/src/App.tsx` → `src/App.tsx`).
   **Upload ZIP File** — pick a `.zip`. It is copied into the app cache and extracted on the phone; a single wrapper folder such as `my-repo-main/` is removed automatically. The ZIP itself is never uploaded, and the extracted copy is deleted afterwards.
2. Review the file list. Generated folders (`node_modules`, `.git`, `dist`, `build`, `.expo`, …) are skipped; `.DS_Store`/`Thumbs.db` and likely secrets (`.env`, `*.pem`, `*.key`, …) are excluded but can be switched back on — secrets need an explicit confirmation. Files over 25 MB are blocked.
3. Choose repository, branch, commit message, and an optional target folder (`apps/mobile` → `apps/mobile/src/App.tsx`).
4. Choose the method: **Auto** (default), **Single commit** (Git Data API: blobs → tree → one commit → branch update) or **Per file** (Contents API, one commit per file; existing files are updated with their SHA).
5. Upload, watch progress, cancel if needed, then open the commit or retry only the failed files.

### Development build (required for ZIP extraction)
`react-native-zip-archive` is a native module, so ZIP upload does not work in Expo Go. Folder upload still works in Expo Go.

```bash
npm install
npx expo install --fix
npm run typecheck
npx eas-cli login          # first time only
npm run build:dev          # builds an Android development APK in the cloud
# install the APK from the link EAS prints, then:
npm run start:dev
```
Rebuild the development APK again only when native dependencies change.

## v0.5.0 features

### Android local project browser
- Select a folder using Android Storage Access Framework (SAF).
- Restore the last selected folder when the app is reopened.
- Recursively list folders and files, with a 600-entry and 12-level scan limit.
- Search by file name or relative path.
- Include or exclude individual files and whole folders.
- Show included/excluded file counts and estimated included file size.
- Exclude `.git`, `node_modules`, build output, caches, `.env` files, private keys, and common credential files by default. Default-excluded entries are locked to reduce accidental inclusion.
- The selected folder URI is stored locally with Expo SecureStore. File contents are not copied or uploaded.

### Android storage note
The system folder picker can access shared storage locations that Android exposes to other apps. Termux's private home directory (for example `~/work`) may not appear in the picker. If your project is in Termux private storage, copy it to a shared folder such as `~/storage/shared/GitHubProjects` after running `termux-setup-storage`, then select that shared folder in the app. Android does not allow this app to browse arbitrary private app folders.

## v0.4.0 features

### Live repository list
- Loads repositories accessible to the authenticated account, including owned, collaborator, and organization-member repositories.
- Displays repository name, owner, description, visibility, language, stars, forks, and last update.
- Search across repository name, full name, description, and primary language.
- Filter all, private, and public repositories.
- Pull-to-refresh equivalent refresh action and paginated “Load more” support.
- Loading, empty, offline/disconnected, and API error states.

### Repository details
- Live repository metadata.
- Public/private visibility, stars, forks, open issues.
- Default branch, primary language, size, created date and last update.
- Language statistics and topics when available.
- Open the repository on GitHub.

### Create repository
- Create public or private repositories in the connected account.
- Optional description.
- Optional initial README commit.
- Input validation and GitHub API error handling.
- Navigates to the new repository details after successful creation.

### Dashboard
- Live repository count for the first 100 repositories, with `+` when additional pages exist.
- Existing project and upload areas remain in place for later phases.

## Permissions and privacy

The repository list uses `GET /user/repos`. Repository creation uses `POST /user/repos`. The app sends requests directly to `api.github.com` using the access token stored by Expo SecureStore. Your token is not written to project files or logs.

The OAuth `repo` scope allows access to private repositories and repository creation. Only approve the permissions you intend to grant. The app does not create, delete, or modify an existing repository in this phase.

## Troubleshooting

- **401:** Reconnect GitHub in Settings.
- **403:** GitHub may be rate-limiting the account or the authorization may not permit the requested action.
- **404:** The repository may have moved, been deleted, or may not be accessible to the connected account.
- **422 while creating:** Check the repository name; it may already exist or contain invalid characters.
- **No repositories:** Confirm that the connected GitHub account has repositories and refresh the list.

## Verification

Run:

```bash
npm run typecheck
npx expo-doctor
```

A real API test requires the user's connected GitHub account and network access. The source ZIP does not include credentials.

## Version history
- v0.1.0 — Expo foundation and initial navigation
- v0.2.0 — Professional UI and sample workspace screens
- v0.2.1 — React / React DOM dependency compatibility fix
- v0.3.0 — Initial OAuth authorization-code + PKCE attempt
- v0.3.1 — React DOM dependency pin
- v0.3.3 — GitHub Device Flow authentication for Android-only setup
- v0.4.0 — Live repository manager, details, filters, pagination, and repository creation
- v0.5.0 — Android local project browser, SAF folder selection, file search, and safe exclusions

## Next phase
**v0.6.0 — Git Upload Engine:** read the selected and included files, choose a destination repository and branch, preview the commit, and publish files through the GitHub API.
