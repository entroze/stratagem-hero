# Stratagem Hero for Android

Native Android WebView shell for the existing site. The web files are read
directly from the project root during the Android build, so the app does not
keep a second copy of the site.

- Minimum Android version: Android 13 (API 33)
- Compile/target SDK: 35
- Network permission: none; site assets are bundled for offline use
- Build requirements: Android Studio, JDK 17, and Android SDK Platform 35

Open `android-app` in Android Studio, let Gradle sync, then run the `app`
configuration on an Android 13+ device or emulator. Or build a debug APK from
PowerShell with:

```powershell
.\gradlew.bat assembleDebug
```

The APK is written to `app\build\outputs\apk\debug\app-debug.apk`.
