# Release signing

Release builds are signed with `wose-release.jks`. The signing setup is the Expo config plugin `plugins/withReleaseSigning.js` (listed in `app.json`), so it survives `expo prebuild`. It has already been applied to the current `android/app/build.gradle`.

A release build **fails** if the keystore is not configured. It will never fall back to the debug key.

## One-time: create the key (skip if you already have it)
```powershell
keytool -genkeypair -v -keystore wose-release.jks -alias wose -keyalg RSA -keysize 2048 -validity 10000
```
Back up the `.jks` file and both passwords somewhere safe. Losing them means you can never update the app. `*.jks` is git-ignored.

## Build
```powershell
$env:WOSE_KEYSTORE_PATH = "C:\keys\wose-release.jks"
$env:WOSE_KEYSTORE_PASSWORD = "..."
$env:WOSE_KEY_ALIAS = "wose"
$env:WOSE_KEY_PASSWORD = "..."
cd android
.\gradlew assembleRelease
```
You can put the same four names in `~/.gradle/gradle.properties` instead.

Output: `android/app/build/outputs/apk/release/app-release.apk`

## Verify
```powershell
apksigner verify --print-certs app\build\outputs\apk\release\app-release.apk
```
The certificate must be yours, not "Android Debug".

## Submit
Submit the same APK to the dApp Store and share it with testers, so both are the same app and can update each other.
