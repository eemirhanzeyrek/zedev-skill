import fs from "node:fs";
import path from "node:path";
import { safeReadJson } from "../detect-project.mjs";
import { findLineNumber, hasPngAlpha, readTextSafe, rel } from "./common.mjs";

export function auditIos(ctx) {
  const { root, files, platforms, checkPlatform, signals, add } = ctx;
  if (!checkPlatform("ios")) return;

  const infoPlists = files.filter(
    (f) => path.basename(f) === "Info.plist" && !/Tests?\//i.test(rel(root, f))
  );
  const hasPrivacyManifest = files.some((f) => path.basename(f) === "PrivacyInfo.xcprivacy");
  const declaredPlistKeys = new Set();

  if (infoPlists.length > 0 && !hasPrivacyManifest) {
    add(
      "WARNING",
      "ios-app-store",
      "No PrivacyInfo.xcprivacy manifest found in iOS project",
      null,
      null,
      "Add PrivacyInfo.xcprivacy declaring Required Reason APIs (e.g., NSUserDefaults, file timestamps) per Apple Guideline 5.1.",
      "Apple 5.1"
    );
  }

  for (const plist of infoPlists) {
    const content = readTextSafe(plist);
    if (!content) continue;
    const rPath = rel(root, plist);

    if (/<key>NSAllowsArbitraryLoads<\/key>\s*<true\s*\/>/i.test(content)) {
      add(
        "BLOCKER",
        "ios-app-store",
        "NSAllowsArbitraryLoads is enabled globally in Info.plist",
        rPath,
        null,
        "Remove NSAllowsArbitraryLoads or scope exceptions strictly to specific legacy domains.",
        "Apple ATS"
      );
    }

    if (!/<key>ITSAppUsesNonExemptEncryption<\/key>/i.test(content)) {
      add(
        "POLISH",
        "ios-app-store",
        "ITSAppUsesNonExemptEncryption key not set in Info.plist",
        rPath,
        null,
        "Add ITSAppUsesNonExemptEncryption (<false/> if using only standard HTTPS/TLS) to skip manual export compliance prompts on every build.",
        "App Store Connect"
      );
    }

    if (!/<key>(UILaunchStoryboardName|UILaunchScreen)<\/key>/i.test(content) && !platforms.has("expo")) {
      add(
        "WARNING",
        "ios-app-store",
        "Missing UILaunchStoryboardName or UILaunchScreen in Info.plist",
        rPath,
        null,
        "Configure a Launch Screen storyboard or UILaunchScreen dictionary so iOS renders full-screen on all devices.",
        "Apple 2.1"
      );
    }

    const usageRegex = /<key>(NS[A-Za-z]+UsageDescription)<\/key>\s*<string>([\s\S]*?)<\/string>/g;
    let m;
    while ((m = usageRegex.exec(content)) !== null) {
      const key = m[1];
      const desc = m[2].trim();
      declaredPlistKeys.add(key);
      if (desc.length < 15 || /needs access|permission|todo|placeholder/i.test(desc)) {
        add(
          "BLOCKER",
          "ios-app-store",
          `Info.plist permission '${key}' has an empty or overly generic description ("${desc}")`,
          rPath,
          findLineNumber(content, m.index),
          "Write a clear, user-facing explanation of the exact feature that requires this permission (Apple Guideline 5.1.1).",
          "Apple 5.1.1"
        );
      }
    }
  }

  // Native iOS AppIcon check (existence + PNG alpha channel ITMS-90717)
  const appIconContents = files.find((f) =>
    /AppIcon\.appiconset\/Contents\.json$/i.test(rel(root, f).split(path.sep).join("/"))
  );
  if (appIconContents) {
    const iconJson = safeReadJson(appIconContents);
    const namedIcons = Array.isArray(iconJson?.images) ? iconJson.images.filter((img) => Boolean(img?.filename)) : [];
    if (namedIcons.length === 0) {
      add(
        "BLOCKER",
        "ios-app-store",
        "AppIcon.appiconset/Contents.json has no assigned icon image files",
        rel(root, appIconContents),
        null,
        "Add a 1024x1024 PNG AppIcon (without transparency/alpha channel) to AppIcon.appiconset.",
        "Apple 2.1"
      );
    } else {
      const iconDir = path.dirname(appIconContents);
      const checkedIcons = new Set();
      for (const img of namedIcons) {
        if (checkedIcons.has(img.filename)) continue;
        checkedIcons.add(img.filename);
        const iconPath = path.join(iconDir, img.filename);
        if (iconPath.toLowerCase().endsWith(".png") && hasPngAlpha(iconPath)) {
          add(
            "BLOCKER",
            "ios-app-store",
            `iOS AppIcon '${img.filename}' contains an alpha channel (transparency)`,
            rel(root, iconPath),
            null,
            "Flatten the PNG to RGB without an alpha channel; App Store Connect auto-rejects transparent AppIcons (ITMS-90717).",
            "ITMS-90717"
          );
          break;
        }
      }
    }
  }

  // Expo app.json deep checks for iOS
  const appJson = safeReadJson(path.join(root, "app.json"));
  if (appJson?.expo) {
    const bundleId = appJson.expo.ios?.bundleIdentifier;
    if (!bundleId) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Missing expo.ios.bundleIdentifier in app.json",
        "app.json",
        null,
        "Set a unique reverse-DNS bundleIdentifier (e.g., com.company.appname) before building for iOS.",
        "Apple 2.1"
      );
    } else if (/^com\.(example|anonymous)\./i.test(bundleId)) {
      add(
        "BLOCKER",
        "ios-app-store",
        `Placeholder expo.ios.bundleIdentifier '${bundleId}' cannot be shipped to the App Store`,
        "app.json",
        null,
        "Replace with your own unique reverse-DNS bundle identifier.",
        "Apple 2.1"
      );
    }

    if (appJson.expo.icon) {
      const expoIconPath = path.join(root, appJson.expo.icon);
      if (!fs.existsSync(expoIconPath)) {
        add(
          "BLOCKER",
          "ios-app-store",
          `Expo icon path '${appJson.expo.icon}' does not exist on disk`,
          "app.json",
          null,
          "Provide a valid 1024x1024 PNG app icon (without transparency) at the configured path.",
          "Apple 2.1"
        );
      } else if (expoIconPath.toLowerCase().endsWith(".png") && hasPngAlpha(expoIconPath)) {
        add(
          "BLOCKER",
          "ios-app-store",
          `Expo iOS icon '${appJson.expo.icon}' contains an alpha channel (transparency)`,
          appJson.expo.icon,
          null,
          "Remove transparency from your 1024x1024 PNG icon (flatten to RGB); App Store Connect rejects transparent icons (ITMS-90717).",
          "ITMS-90717"
        );
      }
    }

    const expoPlist = appJson.expo.ios?.infoPlist;
    if (expoPlist && typeof expoPlist === "object") {
      for (const [key, val] of Object.entries(expoPlist)) {
        if (/^NS[A-Za-z]+UsageDescription$/.test(key)) {
          declaredPlistKeys.add(key);
          const desc = String(val || "").trim();
          if (desc.length < 15 || /needs access|permission|todo|placeholder/i.test(desc)) {
            add(
              "BLOCKER",
              "ios-app-store",
              `Expo ios.infoPlist '${key}' has an empty or generic description ("${desc}")`,
              "app.json",
              null,
              "Write a specific explanation of how the app uses this permission.",
              "Apple 5.1.1"
            );
          }
        }
      }
    }
  }

  // ITMS-90683: Permission APIs used in code without matching Info.plist UsageDescription
  const hasIosConfig = infoPlists.length > 0 || Boolean(appJson?.expo);
  if (hasIosConfig) {
    if (signals.usesCamera && !declaredPlistKeys.has("NSCameraUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Camera API usage detected in code, but NSCameraUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSCameraUsageDescription with a specific user-facing reason; App Store Connect auto-rejects missing purpose strings (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (
      signals.usesLocation &&
      !declaredPlistKeys.has("NSLocationWhenInUseUsageDescription") &&
      !declaredPlistKeys.has("NSLocationAlwaysAndWhenInUseUsageDescription")
    ) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Location API usage detected in code, but NSLocationWhenInUseUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSLocationWhenInUseUsageDescription explaining why the app needs location access (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (signals.usesPhotos && !declaredPlistKeys.has("NSPhotoLibraryUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Photo Library API usage detected in code, but NSPhotoLibraryUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSPhotoLibraryUsageDescription explaining why the app accesses photos (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (signals.usesFaceID && !declaredPlistKeys.has("NSFaceIDUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Face ID / LocalAuthentication usage detected in code, but NSFaceIDUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSFaceIDUsageDescription explaining how biometric unlock protects user data (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (signals.usesMicrophone && !declaredPlistKeys.has("NSMicrophoneUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Microphone / Audio recording API usage detected in code, but NSMicrophoneUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSMicrophoneUsageDescription explaining why the app records audio (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (signals.usesBluetooth && !declaredPlistKeys.has("NSBluetoothAlwaysUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Bluetooth API usage detected in code, but NSBluetoothAlwaysUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSBluetoothAlwaysUsageDescription explaining why the app uses Bluetooth (ITMS-90683).",
        "ITMS-90683"
      );
    }
    if (signals.usesContacts && !declaredPlistKeys.has("NSContactsUsageDescription")) {
      add(
        "BLOCKER",
        "ios-app-store",
        "Contacts API usage detected in code, but NSContactsUsageDescription is missing from Info.plist / app.json",
        null,
        null,
        "Add NSContactsUsageDescription explaining why the app accesses contacts (ITMS-90683).",
        "ITMS-90683"
      );
    }
  }

  // ATT check (Apple 5.1.2)
  if (signals.usesTrackingAds && (!declaredPlistKeys.has("NSUserTrackingUsageDescription") || !signals.hasATTRequest)) {
    add(
      "BLOCKER",
      "ios-app-store",
      "Ad/Tracking SDK (IDFA / AdMob / Meta) detected without complete App Tracking Transparency (NSUserTrackingUsageDescription + requestTrackingAuthorization)",
      null,
      null,
      "Add NSUserTrackingUsageDescription to Info.plist and request permission via ATTrackingManager before initializing tracking SDKs (Apple Guideline 5.1.2).",
      "Apple 5.1.2"
    );
  }

  // External payment links on iOS (Apple 3.1.1)
  if (signals.hasExternalPayments && signals.externalPaymentLoc) {
    add(
      "WARNING",
      "ios-app-store",
      `External payment checkout URL (${signals.externalPaymentLoc.provider}) detected in iOS project`,
      signals.externalPaymentLoc.file,
      signals.externalPaymentLoc.line,
      "Digital goods and app unlocks on iOS must use Apple StoreKit In-App Purchase unless selling physical goods/services or using an approved regional entitlement (Apple Guideline 3.1.1).",
      "Apple 3.1.1"
    );
  }

  // Cross-checks for iOS compliance
  if (signals.hasSocialLogin && !signals.hasAppleSignIn) {
    add(
      "BLOCKER",
      "ios-app-store",
      "Third-party social login detected without Sign in with Apple (Apple Guideline 4.8)",
      null,
      null,
      "Add Sign in with Apple as an equivalent login option alongside Google/Facebook/social login.",
      "Apple 4.8"
    );
  }

  if (signals.hasIAP && !signals.hasRestorePurchases) {
    add(
      "BLOCKER",
      "ios-app-store",
      "In-App Purchases / Subscriptions detected without a 'Restore Purchases' flow (Apple Guideline 3.1.1)",
      null,
      null,
      "Add a clearly visible, working 'Restore Purchases' button on your paywall and/or settings screen.",
      "Apple 3.1.1"
    );
  }

  if (signals.hasIAP && !signals.hasTermsOfUse) {
    add(
      "WARNING",
      "ios-app-store",
      "In-App Purchases / Subscriptions detected without a Terms of Use / EULA link",
      null,
      null,
      "Display a functional Terms of Use (EULA) link alongside Privacy Policy on your paywall and in App Store metadata (Apple Guideline 3.1.2).",
      "Apple 3.1.2"
    );
  }
}
