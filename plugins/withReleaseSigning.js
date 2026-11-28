/**
 * Optional release signing for `expo prebuild`.
 * - When ANDROID_KEYSTORE_PATH is NOT set, nothing changes: Expo's default template signs the
 *   release APK with its debug key, which is installable and fine for testing.
 * - When it IS set (the GitHub workflow does this if you add the keystore secrets), the release
 *   build is signed with your own keystore read from environment variables at build time.
 */
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (!process.env.ANDROID_KEYSTORE_PATH) return cfg;
    let gradle = cfg.modResults.contents;
    if (gradle.includes('RELEASE_KEYSTORE_INJECTED')) return cfg;

    const releaseSigning = `
        release {
            // RELEASE_KEYSTORE_INJECTED
            storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }`;

    if (!/signingConfigs\s*\{/.test(gradle)) {
      console.warn('[withReleaseSigning] signingConfigs block not found; keeping default signing.');
      return cfg;
    }
    gradle = gradle.replace(/signingConfigs\s*\{/, (match) => `${match}${releaseSigning}`);

    const buildTypesIndex = gradle.search(/buildTypes\s*\{/);
    const releaseIndex = buildTypesIndex >= 0 ? gradle.indexOf('release {', buildTypesIndex) : -1;
    if (releaseIndex < 0) {
      console.warn('[withReleaseSigning] release buildType not found; keeping default signing.');
      return cfg;
    }
    const head = gradle.slice(0, releaseIndex);
    const tail = gradle.slice(releaseIndex).replace('signingConfig signingConfigs.debug', 'signingConfig signingConfigs.release');
    cfg.modResults.contents = head + tail;
    return cfg;
  });
};
