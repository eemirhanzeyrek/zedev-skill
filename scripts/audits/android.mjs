import path from "node:path";
import { safeReadJson } from "../detect-project.mjs";
import { findLineNumber, readTextSafe, rel } from "./common.mjs";

export function auditAndroid(ctx) {
  const { root, files, checkPlatform, signals, add } = ctx;
  if (!checkPlatform("android")) return;

  const manifests = files.filter(
    (f) => path.basename(f) === "AndroidManifest.xml" && !/debug|test|androidTest/i.test(rel(root, f))
  );

  let manifestHasAdId = false;

  for (const mf of manifests) {
    const content = readTextSafe(mf);
    if (!content) continue;
    const rPath = rel(root, mf);

    if (/com\.google\.android\.gms\.permission\.AD_ID/.test(content)) {
      manifestHasAdId = true;
    }

    if (/android:debuggable\s*=\s*"true"/i.test(content)) {
      add(
        "BLOCKER",
        "google-play",
        'android:debuggable="true" found in AndroidManifest.xml',
        rPath,
        null,
        "Remove android:debuggable from the manifest; Gradle sets it automatically for debug builds.",
        "Play Release"
      );
    }

    if (/android:usesCleartextTraffic\s*=\s*"true"/i.test(content)) {
      add(
        "BLOCKER",
        "google-play",
        'android:usesCleartextTraffic="true" enabled in main AndroidManifest.xml',
        rPath,
        null,
        "Disable cleartext traffic in release builds and use HTTPS endpoints.",
        "Play Security"
      );
    }

    if (signals.hasAuthSignals && /android:allowBackup\s*=\s*"true"/i.test(content)) {
      add(
        "WARNING",
        "google-play",
        'android:allowBackup="true" enabled in an app with user authentication',
        rPath,
        null,
        'Set android:allowBackup="false" or configure android:dataExtractionRules to exclude tokens and sensitive files.',
        "Play Security"
      );
    }

    if (/android:resizeableActivity\s*=\s*"false"/i.test(content)) {
      add(
        "WARNING",
        "google-play",
        'android:resizeableActivity="false" restricts large-screen / foldable support',
        rPath,
        null,
        "Allow resizable layouts on tablets and foldables to meet Google Play large-screen quality guidelines.",
        "Play Large Screen"
      );
    }

    // Android 12+ requires android:exported on components with <intent-filter>
    const componentRegex = /<(activity|service|receiver)\b([^>]*)>([\s\S]*?)<\/\1>/gi;
    let compMatch;
    while ((compMatch = componentRegex.exec(content)) !== null) {
      const [, tagName, attrs, inner] = compMatch;
      if (/<intent-filter\b/i.test(inner) && !/android:exported\s*=/i.test(attrs)) {
        add(
          "BLOCKER",
          "google-play",
          `<${tagName}> with <intent-filter> is missing android:exported attribute (Android 12+ requirement)`,
          rPath,
          findLineNumber(content, compMatch.index),
          `Explicitly declare android:exported="true" (for launchers/deep links) or android:exported="false" on <${tagName}>.`,
          "Play Android 12+"
        );
      }
    }

    // Android 14+ Foreground Service Type requirement
    if (
      (/android\.permission\.FOREGROUND_SERVICE\b/.test(content) || signals.hasStartForeground) &&
      !/android:foregroundServiceType\s*=/i.test(content)
    ) {
      add(
        "BLOCKER",
        "google-play",
        "Foreground service usage detected without android:foregroundServiceType declared in AndroidManifest.xml (Android 14+ requirement)",
        rPath,
        null,
        "Declare a specific FOREGROUND_SERVICE_* permission and matching android:foregroundServiceType on your <service> tag, plus complete the Play Console FGS declaration.",
        "Play FGS"
      );
    }

    const highRiskPerms = [
      "READ_MEDIA_IMAGES",
      "READ_MEDIA_VIDEO",
      "ACCESS_BACKGROUND_LOCATION",
      "QUERY_ALL_PACKAGES",
      "READ_SMS",
      "MANAGE_EXTERNAL_STORAGE",
    ];
    for (const perm of highRiskPerms) {
      if (content.includes(perm)) {
        add(
          "WARNING",
          "google-play",
          `High-risk Android permission '${perm}' declared in AndroidManifest.xml`,
          rPath,
          null,
          "Verify this permission is strictly required (prefer Android Photo Picker for media) and prepare Play Console policy declarations.",
          "Play Permissions"
        );
      }
    }
  }

  if (signals.usesAndroidAds && manifests.length > 0 && !manifestHasAdId) {
    add(
      "WARNING",
      "google-play",
      "Android Ad SDK detected without explicit com.google.android.gms.permission.AD_ID declaration",
      null,
      null,
      "Verify AD_ID usage in Play Console Data Safety & Advertising ID declarations (and remove AD_ID if targeting children/families).",
      "Play Data Safety"
    );
  }

  // Gradle targetSdk, applicationId, and release signing checks
  const gradleFiles = files.filter((f) => /^build\.gradle(\.kts)?$/.test(path.basename(f)));
  let hasNativeBuild = false;
  for (const gf of gradleFiles) {
    const content = readTextSafe(gf);
    if (!content) continue;
    const rPath = rel(root, gf);

    if (/externalNativeBuild|CMakeLists\.txt/i.test(content)) {
      hasNativeBuild = true;
    }

    const targetMatch = content.match(/targetSdk(?:Version)?\s*(?:=|\s)\s*(\d+)/);
    if (targetMatch) {
      const sdk = parseInt(targetMatch[1], 10);
      if (sdk < 34) {
        add(
          "BLOCKER",
          "google-play",
          `Android targetSdk is ${sdk} (below Google Play minimum requirements)`,
          rPath,
          findLineNumber(content, targetMatch.index),
          "Update targetSdk to API 35 (Android 15) or newer and verify edge-to-edge behavior.",
          "Play API 35"
        );
      } else if (sdk === 34) {
        add(
          "WARNING",
          "google-play",
          `Android targetSdk is ${sdk}; Google Play requires API 35+ for new releases/updates`,
          rPath,
          findLineNumber(content, targetMatch.index),
          "Upgrade targetSdk to 35+ and test edge-to-edge WindowInsets.",
          "Play API 35"
        );
      }
    }

    const appIdMatch = content.match(/applicationId\s*(?:=|\s)\s*["'](com\.(?:example|anonymous)\.[^"']+)["']/i);
    if (appIdMatch) {
      add(
        "BLOCKER",
        "google-play",
        `Placeholder Android applicationId '${appIdMatch[1]}' is rejected by Google Play`,
        rPath,
        findLineNumber(content, appIdMatch.index),
        "Replace applicationId with your own unique reverse-DNS package name before uploading to Play Console.",
        "Play Package ID"
      );
    }

    const releaseBlockMatch = content.match(
      /release\s*\{[\s\S]{0,600}signingConfig\s*(?:=|\s)\s*signingConfigs(?:\.getByName\(["']debug["']\)|\.debug)/
    );
    if (releaseBlockMatch) {
      add(
        "BLOCKER",
        "google-play",
        "Android release buildType is configured with the debug signingConfig",
        rPath,
        findLineNumber(content, releaseBlockMatch.index),
        "Configure a proper release keystore (loaded from environment variables / local.properties, never committed to git).",
        "Play Signing"
      );
    }

    const minifyFalseMatch = content.match(
      /release\s*\{[\s\S]{0,600}(?:isMinifyEnabled|minifyEnabled)\s*(?:=|\s)\s*false/
    );
    if (minifyFalseMatch) {
      add(
        "POLISH",
        "google-play",
        "Code shrinking / R8 (minifyEnabled) is disabled in Android release buildType",
        rPath,
        findLineNumber(content, minifyFalseMatch.index),
        "Enable minifyEnabled / isMinifyEnabled = true (with tested ProGuard rules) to shrink .aab size and harden release code.",
        "Play Release"
      );
    }
  }

  // 16 KB page size compatibility reminder for native .so / NDK projects
  const nativeSoFile = files.find((f) => f.endsWith(".so") && /jniLibs/i.test(rel(root, f)));
  if (nativeSoFile || hasNativeBuild) {
    add(
      "WARNING",
      "google-play",
      "Native C/C++ (.so / NDK) code detected — verify 16 KB ELF page size alignment",
      nativeSoFile ? rel(root, nativeSoFile) : null,
      null,
      "Rebuild native libraries with NDK r27+ / AGP 8.5.1+ to ensure 16 KB page size compatibility required by Google Play for Android 15+ devices.",
      "Play 16KB"
    );
  }

  // Expo app.json check for Android
  const appJson = safeReadJson(path.join(root, "app.json"));
  if (appJson?.expo) {
    const androidPkg = appJson.expo.android?.package;
    if (!androidPkg) {
      add(
        "BLOCKER",
        "google-play",
        "Missing expo.android.package in app.json",
        "app.json",
        null,
        "Set a unique Android package name (e.g., com.company.appname) in app.json.",
        "Play Package ID"
      );
    } else if (/^com\.(example|anonymous)\./i.test(androidPkg)) {
      add(
        "BLOCKER",
        "google-play",
        `Placeholder expo.android.package '${androidPkg}' is rejected by Google Play`,
        "app.json",
        null,
        "Replace with your own unique Android package name.",
        "Play Package ID"
      );
    }
  }
}
