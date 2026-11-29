# Build and test the Android APK with GitHub Actions

The workflow `.github/workflows/android-release.yml` builds a **release APK** in the cloud, so you do
not need Android Studio or a PC. It runs `expo prebuild` + Gradle `assembleRelease`.

> **Important:** pushing `.github/workflows/android-release.yml` from this app needs GitHub's `workflow` permission.
> Update to v0.10.0, then in **Settings** disconnect and connect GitHub again and approve it. (Uploading the same
> file from github.com or git works without this.)

## One-time setup
1. Create a GitHub repository and upload **the contents of this project folder** to its root
   (so `.github/workflows/android-release.yml` and `package.json` are at the top level).
   You can do that with this very app: **Overview > Prepare an upload** (folder or ZIP).
2. In the repository open **Settings > Secrets and variables > Actions > New repository secret** and add:
   - `EXPO_PUBLIC_GITHUB_CLIENT_ID` — your GitHub OAuth App Client ID (Device Flow enabled). **Required.**
3. Done. Optional signing secrets are described at the end.

## Build
**Option A — manual build:** repository > **Actions** > *Build Android release APK* > **Run workflow**.
When it finishes (about 10-20 minutes) open the run and download the artifact `github-manager-v…apk`
(it is a ZIP containing the APK; unzip it on the phone or PC).

**Option B — tag build (easiest to install):** create a tag that starts with `v`, for example `v0.9.0`
(GitHub > Releases > *Draft a new release* > create tag). The workflow runs and attaches the APK to that
release, so you can download the `.apk` directly on your phone.

## Install and test
1. Copy/download the `.apk` to the phone and open it.
2. Android asks to allow installs from your browser or file manager — allow it once.
3. Open **Github Manager**, go to **Settings > Continue with GitHub**, and approve the code on github.com.

Release builds start with the app's default debug-key signature. That installs fine for testing, but you
can only update an installed app with an APK signed by the **same** key. If you later switch to your own
keystore, uninstall the old build first.

## Faster/larger builds
Run the workflow manually and set *architectures* to `arm64-v8a,armeabi-v7a,x86_64` to also cover old 32-bit
phones and emulators (bigger APK, longer build). The default `arm64-v8a` fits almost every phone made after 2016.

## Optional: sign with your own keystore
Create a keystore once (on any machine with Java):
```bash
keytool -genkeypair -v -storetype PKCS12 -keystore release.keystore -alias githubmanager \
  -keyalg RSA -keysize 2048 -validity 10000
base64 -w 0 release.keystore      # copy this output
```
Add these repository secrets: `ANDROID_KEYSTORE_BASE64` (the output above), `ANDROID_KEYSTORE_PASSWORD`,
`ANDROID_KEY_ALIAS` (`githubmanager`), `ANDROID_KEY_PASSWORD`. The workflow detects them automatically and
`plugins/withReleaseSigning.js` signs the release APK with your key. Keep the keystore backed up; never commit it.

## Troubleshooting
- **"Secret EXPO_PUBLIC_GITHUB_CLIENT_ID is missing"** — add the secret (step 2) and re-run.
- **Type check step shows red but build continues** — it only reports problems; fix them when convenient.
- **Gradle out-of-memory** — re-run; the workflow already gives Gradle 4 GB.
- **App says the Client ID is not configured** — the APK was built without the secret; add it and rebuild.
- **ZIP upload inside the app** — works in this release APK (the native ZIP module is included).
