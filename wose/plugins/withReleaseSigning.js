// Expo config plugin: signs release builds with wose-release.jks instead of the debug key.
// Re-applied on every `expo prebuild`, so the generated /android folder stays correct.
const { withAppBuildGradle } = require('@expo/config-plugins');

const MARKER = '// wose-release-signing';

const SIGNING_BLOCK = `
        release {
            ${MARKER}
            def ksPath = System.getenv('WOSE_KEYSTORE_PATH') ?: findProperty('WOSE_KEYSTORE_PATH')
            if (ksPath) {
                storeFile file(ksPath)
                storePassword System.getenv('WOSE_KEYSTORE_PASSWORD') ?: findProperty('WOSE_KEYSTORE_PASSWORD')
                keyAlias System.getenv('WOSE_KEY_ALIAS') ?: findProperty('WOSE_KEY_ALIAS')
                keyPassword System.getenv('WOSE_KEY_PASSWORD') ?: findProperty('WOSE_KEY_PASSWORD')
            }
        }
`;

const GUARD = `
${MARKER}-guard
gradle.taskGraph.whenReady { graph ->
    if (graph.allTasks.any { it.name.toLowerCase().contains('release') } &&
            !(System.getenv('WOSE_KEYSTORE_PATH') ?: findProperty('WOSE_KEYSTORE_PATH'))) {
        throw new GradleException('Release build needs WOSE_KEYSTORE_PATH, WOSE_KEYSTORE_PASSWORD, WOSE_KEY_ALIAS and WOSE_KEY_PASSWORD (wose-release.jks). Refusing to sign with the debug key.')
    }
}
`;

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let src = cfg.modResults.contents;
    if (src.includes(MARKER)) return cfg;

    // Add a release signing config after the debug one.
    src = src.replace(
      /(signingConfigs\s*\{\s*debug\s*\{[\s\S]*?\n\s*\}\n)/,
      `$1${SIGNING_BLOCK}`
    );
    // Point the release build type at it.
    src = src.replace(
      /(release\s*\{[^}]*?)signingConfig signingConfigs\.debug/,
      '$1signingConfig signingConfigs.release'
    );
    src += GUARD;
    cfg.modResults.contents = src;
    return cfg;
  });
};
