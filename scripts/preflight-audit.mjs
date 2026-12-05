#!/usr/bin/env node
/**
 * zedev-skill — Deterministic Pre-Flight Store & Web Launch Auditor
 * Zero-dependency static scanner that flags Apple App Store, Google Play,
 * Web launch, security, and compliance rejection blockers before submission.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProject, safeReadJson } from "./detect-project.mjs";

const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "Pods",
  "build",
  "dist",
  "out",
  ".next",
  ".nuxt",
  ".turbo",
  ".gradle",
  ".dart_tool",
  "DerivedData",
  "coverage",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
]);

const SOURCE_EXTS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".swift",
  ".m",
  ".mm",
  ".kt",
  ".java",
  ".dart",
  ".vue",
  ".svelte",
  ".astro",
  ".html",
  ".xml",
  ".xib",
  ".storyboard",
  ".py",
  ".rb",
  ".go",
  ".rs",
]);

const MAX_FILE_BYTES = 512 * 1024; // 512 KB per source file

function loadPatternsFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    return fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && !line.startsWith("!"));
  } catch {
    return [];
  }
}

function loadIgnorePatterns(root) {
  return loadPatternsFile(path.join(root, ".zedevignore"));
}

function isIgnored(relPath, patterns) {
  if (!patterns.length) return false;
  const normalized = relPath.split(path.sep).join("/");
  const base = path.basename(normalized);
  for (const pat of patterns) {
    const clean = pat.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!clean) continue;
    if (normalized === clean || base === clean || normalized.startsWith(`${clean}/`)) return true;
    if (clean.includes("*")) {
      const escaped = clean.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      if (new RegExp(`^${escaped}$`).test(normalized) || new RegExp(`^${escaped}$`).test(base)) {
        return true;
      }
    }
  }
  return false;
}

function walkFiles(dir, root, ignorePatterns, collector = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return collector;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const relPath = path.relative(root, full);
    if (isIgnored(relPath, ignorePatterns)) continue;
    if (entry.isDirectory()) {
      walkFiles(full, root, ignorePatterns, collector);
    } else if (entry.isFile()) {
      collector.push(full);
    }
  }
  return collector;
}

function rel(root, filePath) {
  return path.relative(root, filePath) || filePath;
}

function readTextSafe(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) return null;
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function findLineNumber(content, index) {
  return content.slice(0, index).split("\n").length;
}

/**
 * Zero-dependency PNG binary header check for alpha channel (colorType 4 or 6).
 * Apple App Store Connect auto-rejects 1024x1024 AppIcons with alpha (ITMS-90717).
 */
export function hasPngAlpha(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(26);
    const bytesRead = fs.readSync(fd, buf, 0, 26, 0);
    fs.closeSync(fd);
    if (bytesRead < 26) return false;
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47 ||
      buf[4] !== 0x0d ||
      buf[5] !== 0x0a ||
      buf[6] !== 0x1a ||
      buf[7] !== 0x0a
    ) {
      return false;
    }
    const colorType = buf[25];
    return colorType === 4 || colorType === 6;
  } catch {
    return false;
  }
}

export function runAudit(rootDir, options = {}) {
  const detection = detectProject(rootDir);
  const root = detection.root;
  const platforms = new Set(detection.platforms);
  const filter = options.platformsFilter && options.platformsFilter.size > 0 ? options.platformsFilter : null;
  const checkPlatform = (name) => platforms.has(name) && (!filter || filter.has(name));
  const ignorePatterns = loadIgnorePatterns(root);
  const files = walkFiles(root, root, ignorePatterns);
  const findings = [];

  const add = (severity, category, message, file = null, line = null, fix = null, rule = null) => {
    findings.push({ severity, category, rule, message, file, line, fix });
  };

  // 1. Committed / unignored sensitive files check
  const gitignorePatterns = loadPatternsFile(path.join(root, ".gitignore"));
  const sensitiveFileRegex = /^(\.env(\..+)?|.*\.(p12|p8|jks|keystore|mobileprovision|pem|key))$/i;
  for (const f of files) {
    const base = path.basename(f);
    const rPath = rel(root, f);
    if (sensitiveFileRegex.test(base) && !base.endsWith(".example") && !base.endsWith(".sample")) {
      if (!isIgnored(rPath, gitignorePatterns)) {
        add(
          "BLOCKER",
          "security",
          `Sensitive file '${base}' is not excluded by .gitignore`,
          rPath,
          null,
          "Add this file pattern to .gitignore and ensure it is never committed to source control.",
          "Security"
        );
      }
    }
  }

  // 2. Source code scan (secrets, insecure http, placeholders, store compliance signals)
  const secretPatterns = [
    { name: "Stripe Live Secret Key", regex: /\bsk_live_[0-9a-zA-Z]{16,}\b/g, severity: "BLOCKER" },
    { name: "AWS Access Key ID", regex: /\bAKIA[0-9A-Z]{16}\b/g, severity: "BLOCKER" },
    { name: "GitHub Personal Access Token", regex: /\bghp_[0-9a-zA-Z]{30,}\b/g, severity: "BLOCKER" },
    { name: "GitHub Fine-Grained Token", regex: /\bgithub_pat_[0-9a-zA-Z_]{20,}\b/g, severity: "BLOCKER" },
    { name: "Slack Token", regex: /\bxox[bp]-[0-9a-zA-Z-]{20,}\b/g, severity: "BLOCKER" },
    { name: "Private Key Block", regex: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g, severity: "BLOCKER" },
    { name: "OpenAI / Anthropic Secret Key", regex: /\b(?:sk-ant-[a-zA-Z0-9\-_]{20,}|sk-proj-[a-zA-Z0-9\-_]{20,})\b/g, severity: "BLOCKER" },
    { name: "Hardcoded Google API Key", regex: /\bAIza[0-9A-Za-z\-_]{35}\b/g, severity: "WARNING" },
  ];

  const httpRegex = /['"`](http:\/\/(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b|10\.0\.2\.2\b|schemas\.android\.com|www\.w3\.org|ns\.adobe\.com|example\.com)[^'"`\s]+)['"`]/g;
  const loremRegex = /\blorem ipsum\b/i;
  const placeholderCopyRegex = /['"`](?:coming soon!?|under construction!?|demo version|test mode only)['"`]/i;

  let totalConsoleLogs = 0;
  let hasSocialLogin = false;
  let hasAppleSignIn = false;
  let hasAuthSignals = false;
  let hasDeleteAccount = false;
  let hasIAP = false;
  let hasRestorePurchases = false;
  let hasTermsOfUse = false;
  let hasPrivacyPolicy = false;
  let dangerousHtmlHits = 0;

  // Store rejection static signals
  let usesCamera = false;
  let usesLocation = false;
  let usesPhotos = false;
  let usesFaceID = false;
  let usesMicrophone = false;
  let usesBluetooth = false;
  let usesContacts = false;
  let usesTrackingAds = false;
  let hasATTRequest = false;
  let hasExternalPayments = false;
  let externalPaymentLoc = null;
  let hasUGC = false;
  let hasReportContent = false;
  let hasBlockUser = false;
  let hasStartForeground = false;
  let usesAndroidAds = false;

  for (const f of files) {
    const ext = path.extname(f).toLowerCase();
    if (!SOURCE_EXTS.has(ext)) continue;
    const rPath = rel(root, f);
    if (/(^|\/)(__tests__|tests?|spec|mocks?|fixtures?)\//i.test(rPath) || /\.(test|spec)\.[jt]sx?$/i.test(rPath)) {
      continue;
    }

    const content = readTextSafe(f);
    if (!content) continue;

    // Secrets
    for (const sp of secretPatterns) {
      sp.regex.lastIndex = 0;
      const match = sp.regex.exec(content);
      if (match) {
        add(
          sp.severity,
          "security",
          `Potential ${sp.name} hardcoded in source`,
          rPath,
          findLineNumber(content, match.index),
          "Move secret to server-side environment variables and rotate the exposed credential immediately.",
          "Security"
        );
      }
    }

    // Insecure HTTP
    httpRegex.lastIndex = 0;
    const httpMatch = httpRegex.exec(content);
    if (httpMatch) {
      add(
        "WARNING",
        "security",
        `Plaintext HTTP URL detected (${httpMatch[1].slice(0, 60)})`,
        rPath,
        findLineNumber(content, httpMatch.index),
        "Upgrade endpoint to HTTPS to satisfy iOS ATS, Android cleartext restrictions, and browser mixed-content rules.",
        "TLS"
      );
    }

    // Lorem ipsum placeholder
    const loremMatch = loremRegex.exec(content);
    if (loremMatch) {
      add(
        "BLOCKER",
        "completeness",
        "Placeholder 'Lorem ipsum' copy found in source",
        rPath,
        findLineNumber(content, loremMatch.index),
        "Replace placeholder copy with real production copy before submission.",
        "Apple 2.1"
      );
    }

    // Unfinished UI placeholder copy
    const placeholderMatch = placeholderCopyRegex.exec(content);
    if (placeholderMatch) {
      add(
        "BLOCKER",
        "completeness",
        `Unfinished placeholder UI copy detected (${placeholderMatch[0]})`,
        rPath,
        findLineNumber(content, placeholderMatch.index),
        "Remove 'Coming soon' / 'Under construction' / 'Demo version' copy; Apple rejects incomplete apps under Guideline 2.1.",
        "Apple 2.1"
      );
    }

    // Cross-platform brand references in platform-specific UI files
    if ([".swift", ".m", ".mm", ".xib", ".storyboard"].includes(ext)) {
      const androidMention = /['"`][^'"`\n]*\b(Google Play|Play Store|Android)\b[^'"`\n]*['"`]/i.exec(content);
      if (androidMention) {
        add(
          "BLOCKER",
          "ios-app-store",
          `Reference to '${androidMention[1]}' found in iOS-specific file`,
          rPath,
          findLineNumber(content, androidMention.index),
          "Remove Android/Google Play references from iOS UI and metadata (Apple Guideline 2.3.10).",
          "Apple 2.3.10"
        );
      }
    }
    if ([".kt", ".java"].includes(ext) || path.basename(f) === "strings.xml") {
      const iosMention = /['"`>][^'"`<\n]*\b(App Store|iPhone)\b[^'"`<\n]*['"`<]/i.exec(content);
      if (iosMention) {
        add(
          "WARNING",
          "google-play",
          `Reference to '${iosMention[1]}' found in Android-specific file`,
          rPath,
          findLineNumber(content, iosMention.index),
          "Remove App Store / iPhone references from Android UI strings and store metadata.",
          "Play Metadata"
        );
      }
    }

    // Debug logs count
    const logMatches = content.match(/\bconsole\.log\s*\(/g);
    if (logMatches) totalConsoleLogs += logMatches.length;

    // Dangerous web patterns
    if (/\bdangerouslySetInnerHTML\b|\beval\s*\(/.test(content)) {
      dangerousHtmlHits++;
    }

    // Compliance & Store heuristic signals
    if (/GoogleSignin|GIDSignIn|GoogleAuthProvider|signInWithGoogle|LoginManager|FBSDKLogin|oauth.*google|sign_in_with_google/i.test(content)) {
      hasSocialLogin = true;
    }
    if (/ASAuthorizationAppleIDProvider|AppleAuthentication|SignInWithApple|sign_in_with_apple|apple\.com\/auth/i.test(content)) {
      hasAppleSignIn = true;
    }
    if (/signUp|createUser|registerAccount|createAccount|auth\.signIn|login/i.test(content)) {
      hasAuthSignals = true;
    }
    if (/deleteAccount|delete_account|delete-account|Delete Account|removeAccount|permanently delete/i.test(content)) {
      hasDeleteAccount = true;
    }
    if (/StoreKit|RevenueCat|react-native-iap|react-native-purchases|in_app_purchase|SKPaymentQueue|Purchases\.purchase/i.test(content)) {
      hasIAP = true;
    }
    if (/restorePurchases|restoreCompletedTransactions|restore_purchases|Restore Purchases/i.test(content)) {
      hasRestorePurchases = true;
    }
    if (/terms[-_\s]?of[-_\s]?(use|service)|Terms of Use|Terms of Service|\bEULA\b/i.test(content)) {
      hasTermsOfUse = true;
    }
    if (/privacy[-_\s]?policy|Privacy Policy/i.test(content)) {
      hasPrivacyPolicy = true;
    }

    // Permission API usage signals (ITMS-90683)
    if (/\bAVCaptureDevice\b|expo-camera|react-native-vision-camera|react-native-camera|ImageSource\.camera|UIImagePickerController\.SourceType\.camera/.test(content)) {
      usesCamera = true;
    }
    if (/\bCLLocationManager\b|expo-location|requestWhenInUseAuthorization|Geolocation\.getCurrentPosition|\bgeolocator\b/.test(content)) {
      usesLocation = true;
    }
    if (/\bPHPhotoLibrary\b|expo-image-picker|launchImageLibrary|ImageSource\.gallery/.test(content)) {
      usesPhotos = true;
    }
    if (/\bLAContext\b|LocalAuthentication|expo-local-authentication|\blocal_auth\b/.test(content)) {
      usesFaceID = true;
    }
    if (/requestRecordPermission|\bAVAudioRecorder\b|expo-av|expo-audio|react-native-audio-recorder|Audio\.requestPermissionsAsync/.test(content)) {
      usesMicrophone = true;
    }
    if (/\bCBCentralManager\b|\bCBPeripheralManager\b|react-native-ble-plx|\bflutter_blue_plus\b/.test(content)) {
      usesBluetooth = true;
    }
    if (/\bCNContactStore\b|expo-contacts|react-native-contacts|\bflutter_contacts\b/.test(content)) {
      usesContacts = true;
    }

    // Backend / API security checks
    if (!filter || filter.has("backend")) {
      const corsMatch = /origin\s*:\s*['"]\*['"][\s\S]{0,120}credentials\s*:\s*true|credentials\s*:\s*true[\s\S]{0,120}origin\s*:\s*['"]\*['"]/i.exec(content);
      if (corsMatch) {
        add(
          "BLOCKER",
          "backend-security",
          "Insecure CORS configuration: wildcard origin '*' combined with credentials: true",
          rPath,
          findLineNumber(content, corsMatch.index),
          "Specify an explicit allowlist of trusted origins when credentials: true is enabled.",
          "Backend CORS"
        );
      }

      const weakJwtMatch = /jwt\.sign\s*\([^,]+,\s*['"`](?:secret|jwt[-_]?secret|my[-_]?secret|dev[-_]?secret|test[-_]?secret|changeme|password|123456)['"`]/i.exec(content);
      if (weakJwtMatch) {
        add(
          "BLOCKER",
          "backend-security",
          "Hardcoded weak JWT signing secret detected",
          rPath,
          findLineNumber(content, weakJwtMatch.index),
          "Load a strong, high-entropy signing secret from server environment variables.",
          "Backend Auth"
        );
      }

      const sqliMatch = /(?<!sql)`[^`\n]{0,120}\b(?:SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM)\b[^`\n]*\$\{/i.exec(content);
      if (sqliMatch) {
        add(
          "WARNING",
          "backend-security",
          "Potential raw SQL string interpolation detected",
          rPath,
          findLineNumber(content, sqliMatch.index),
          "Use parameterized queries or ORM bindings instead of template-literal interpolation to prevent SQL injection.",
          "Backend SQLi"
        );
      }
    }

    // ATT / Ad Tracking signals (Apple 5.1.2)
    if (/\bASIdentifierManager\b|advertisingIdentifier|react-native-google-mobile-ads|\bGADMobileAds\b|FBSDKCoreKit|expo-tracking-transparency/.test(content)) {
      usesTrackingAds = true;
    }
    if (/requestTrackingAuthorization|requestTrackingPermissionsAsync/.test(content)) {
      hasATTRequest = true;
    }

    // External checkout URLs (Apple 3.1.1)
    const extPayMatch = /(checkout\.stripe\.com|stripe\.com\/pay|paypal\.com\/checkout|checkout\.paddle\.com|lemonsqueezy\.com\/checkout)/i.exec(content);
    if (extPayMatch) {
      hasExternalPayments = true;
      if (!externalPaymentLoc) {
        externalPaymentLoc = { file: rPath, line: findLineNumber(content, extPayMatch.index), provider: extPayMatch[1] };
      }
    }

    // UGC signals (Apple 1.2 / Play UGC)
    if (/\b(createPost|submitComment|publishPost|uploadPost|communityFeed|postComment|addComment)\b/.test(content)) {
      hasUGC = true;
    }
    if (/\b(reportContent|reportPost|reportUser|flagContent)\b|Report (Content|Post|User|Abuse)/i.test(content)) {
      hasReportContent = true;
    }
    if (/\b(blockUser|blockedUsers|muteUser)\b|Block User/i.test(content)) {
      hasBlockUser = true;
    }

    // Android runtime signals
    if (/\bstartForeground\s*\(/.test(content)) {
      hasStartForeground = true;
    }
    if (/AdvertisingIdClient|react-native-google-mobile-ads|com\.google\.android\.gms\.ads|\bGADMobileAds\b/.test(content)) {
      usesAndroidAds = true;
    }
  }

  if (totalConsoleLogs > 15) {
    add(
      "POLISH",
      "hygiene",
      `Found ${totalConsoleLogs} console.log() calls in source files`,
      null,
      null,
      "Strip or gate debug logs behind a development flag to avoid leaking data and slowing down release builds."
    );
  }

  if (platforms.has("web") && dangerousHtmlHits > 0) {
    add(
      "WARNING",
      "security",
      `Found ${dangerousHtmlHits} file(s) using dangerouslySetInnerHTML or eval()`,
      null,
      null,
      "Verify strict sanitization (e.g., DOMPurify) or replace with safe rendering to prevent XSS.",
      "XSS"
    );
  }

  // 3. iOS-specific checks
  if (checkPlatform("ios")) {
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
    const appIconContents = files.find((f) => /AppIcon\.appiconset\/Contents\.json$/i.test(rel(root, f).split(path.sep).join("/")));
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
      if (usesCamera && !declaredPlistKeys.has("NSCameraUsageDescription")) {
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
      if (usesLocation && !declaredPlistKeys.has("NSLocationWhenInUseUsageDescription") && !declaredPlistKeys.has("NSLocationAlwaysAndWhenInUseUsageDescription")) {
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
      if (usesPhotos && !declaredPlistKeys.has("NSPhotoLibraryUsageDescription")) {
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
      if (usesFaceID && !declaredPlistKeys.has("NSFaceIDUsageDescription")) {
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
      if (usesMicrophone && !declaredPlistKeys.has("NSMicrophoneUsageDescription")) {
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
      if (usesBluetooth && !declaredPlistKeys.has("NSBluetoothAlwaysUsageDescription")) {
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
      if (usesContacts && !declaredPlistKeys.has("NSContactsUsageDescription")) {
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
    if (usesTrackingAds && (!declaredPlistKeys.has("NSUserTrackingUsageDescription") || !hasATTRequest)) {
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
    if (hasExternalPayments && externalPaymentLoc) {
      add(
        "WARNING",
        "ios-app-store",
        `External payment checkout URL (${externalPaymentLoc.provider}) detected in iOS project`,
        externalPaymentLoc.file,
        externalPaymentLoc.line,
        "Digital goods and app unlocks on iOS must use Apple StoreKit In-App Purchase unless selling physical goods/services or using an approved regional entitlement (Apple Guideline 3.1.1).",
        "Apple 3.1.1"
      );
    }

    // Cross-checks for iOS compliance
    if (hasSocialLogin && !hasAppleSignIn) {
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

    if (hasIAP && !hasRestorePurchases) {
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

    if (hasIAP && !hasTermsOfUse) {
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

  // 4. Android-specific checks
  if (checkPlatform("android")) {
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

      if (hasAuthSignals && /android:allowBackup\s*=\s*"true"/i.test(content)) {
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
      if ((/android\.permission\.FOREGROUND_SERVICE\b/.test(content) || hasStartForeground) && !/android:foregroundServiceType\s*=/i.test(content)) {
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

    if (usesAndroidAds && manifests.length > 0 && !manifestHasAdId) {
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
    for (const gf of gradleFiles) {
      const content = readTextSafe(gf);
      if (!content) continue;
      const rPath = rel(root, gf);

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

      const releaseBlockMatch = content.match(/release\s*\{[\s\S]{0,600}signingConfig\s*(?:=|\s)\s*signingConfigs(?:\.getByName\(["']debug["']\)|\.debug)/);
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

      const minifyFalseMatch = content.match(/release\s*\{[\s\S]{0,600}(?:isMinifyEnabled|minifyEnabled)\s*(?:=|\s)\s*false/);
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

  // 5. Mobile cross-platform compliance checks (Account Deletion, Privacy Policy, UGC Safety)
  if (checkPlatform("ios") || checkPlatform("android")) {
    if (hasAuthSignals && !hasDeleteAccount) {
      add(
        "WARNING",
        "compliance",
        "Account authentication detected, but no in-app Account Deletion flow was found in source",
        null,
        null,
        "Both Apple (Guideline 5.1.1(v)) and Google Play require an in-app Account Deletion option if users can create accounts.",
        "Apple 5.1.1(v)"
      );
    }
    if (!hasPrivacyPolicy) {
      add(
        "WARNING",
        "compliance",
        "No Privacy Policy reference found in application source",
        null,
        null,
        "Link a live HTTPS Privacy Policy inside Settings and on Sign-up / Paywall screens.",
        "Apple 5.1.1"
      );
    }
    if (hasUGC && (!hasReportContent || !hasBlockUser)) {
      const missing = [
        !hasReportContent ? "Report Content" : null,
        !hasBlockUser ? "Block User" : null,
      ].filter(Boolean).join(" & ");
      add(
        "BLOCKER",
        "compliance",
        `User-Generated Content (UGC) detected without ${missing} mechanism(s)`,
        null,
        null,
        "Apple (Guideline 1.2) and Google Play strictly require Report Content and Block User flows whenever users can post content visible to others.",
        "Apple 1.2"
      );
    }
  }

  // 5.5. Flutter pubspec.yaml check
  if (platforms.has("flutter")) {
    const pubspecPath = path.join(root, "pubspec.yaml");
    const pubspecContent = readTextSafe(pubspecPath);
    if (pubspecContent && /description:\s*["']?A new Flutter project\.?["']?/i.test(pubspecContent)) {
      add(
        "WARNING",
        "completeness",
        'Default Flutter placeholder description ("A new Flutter project.") found in pubspec.yaml',
        "pubspec.yaml",
        null,
        "Replace the default Flutter description with a real description of your application."
      );
    }
  }

  // 6. Web launch checks
  if (checkPlatform("web")) {
    const robotsFile = files.find((f) => /^robots\.(txt|ts|js)$/i.test(path.basename(f)));
    const sitemapFile = files.find((f) => /^sitemap\.(xml|ts|js)$/i.test(path.basename(f)));
    const faviconFile = files.find((f) => /^(favicon\.|icon\.(svg|png|ico))/i.test(path.basename(f)));
    const notFoundFile = files.find((f) => /^(not-found|404)\.(tsx|jsx|ts|js|vue|svelte|astro|html)$/i.test(path.basename(f)));
    const indexHtml = files.find((f) => /^(public\/)?index\.html$/i.test(rel(root, f).split(path.sep).join("/")));

    if (!robotsFile) {
      add("WARNING", "web-launch", "No robots.txt (or robots.ts) found", null, null, "Add robots.txt to control search engine indexing.");
    } else if (robotsFile.endsWith(".txt")) {
      const robotsContent = readTextSafe(robotsFile) || "";
      if (/User-agent:\s*\*\s*\r?\n\s*Disallow:\s*\/\s*($|\r?\n)/i.test(robotsContent)) {
        add(
          "BLOCKER",
          "web-launch",
          "robots.txt currently blocks all crawlers (Disallow: /)",
          rel(root, robotsFile),
          null,
          "Allow indexing in production unless this site is intentionally private."
        );
      }
    }

    if (detection.frameworks.includes("Next.js")) {
      const nextLayout = files.find((f) => /(^|\/)(src\/)?app\/layout\.(tsx|jsx|ts|js)$/i.test(rel(root, f).split(path.sep).join("/")));
      if (nextLayout) {
        const layoutContent = readTextSafe(nextLayout) || "";
        const rLayout = rel(root, nextLayout);
        if (!/\b(export\s+const\s+metadata|export\s+(?:async\s+)?function\s+generateMetadata)\b/.test(layoutContent)) {
          add("WARNING", "web-launch", "Next.js root layout does not export metadata or generateMetadata", rLayout, null, "Export a Next.js Metadata object (title, description, openGraph) in your root layout.");
        }
        if (/<html(?![^>]*\blang\s*=)/i.test(layoutContent)) {
          add("WARNING", "web-launch", "Missing lang attribute on <html> in Next.js root layout", rLayout, null, 'Add lang="en" (or your primary locale) to <html>.');
        }
      }
    } else if (indexHtml) {
      const htmlContent = readTextSafe(indexHtml) || "";
      const rHtml = rel(root, indexHtml);
      if (/<html(?![^>]*\blang\s*=)/i.test(htmlContent)) {
        add("WARNING", "web-launch", "Missing lang attribute on <html> element", rHtml, null, 'Add lang="en" (or your primary locale) to <html> for accessibility and SEO.');
      }
      if (!/<meta[^>]+name=["']description["']/i.test(htmlContent)) {
        add("WARNING", "web-launch", 'Missing <meta name="description"> in index.html', rHtml, null, "Add a concise 120–160 character meta description.");
      }
      if (!/<meta[^>]+property=["']og:image["']/i.test(htmlContent)) {
        add("POLISH", "web-launch", 'Missing Open Graph <meta property="og:image"> in index.html', rHtml, null, "Add an absolute 1200x630 og:image URL for crisp social link previews.");
      }
    }

    if (!sitemapFile) {
      add("WARNING", "web-launch", "No sitemap.xml (or sitemap.ts) found", null, null, "Add a sitemap for discoverability on public web apps.");
    }
    if (!faviconFile) {
      add("POLISH", "web-launch", "No favicon / app icon detected", null, null, "Add favicon.ico / SVG icon and apple-touch-icon.png.");
    }
    if (!notFoundFile) {
      add("WARNING", "web-launch", "No custom 404 / not-found page detected", null, null, "Add a styled 404 page with a clear navigation link home.");
    }
  }

  const order = { BLOCKER: 0, WARNING: 1, POLISH: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  const summary = {
    blockers: findings.filter((f) => f.severity === "BLOCKER").length,
    warnings: findings.filter((f) => f.severity === "WARNING").length,
    polish: findings.filter((f) => f.severity === "POLISH").length,
  };

  return { detection, summary, findings };
}

export function formatMarkdownReport(report) {
  const lines = [
    `## zedev-skill Pre-Flight Audit`,
    ``,
    `- **Platforms:** ${report.detection.platforms.join(", ") || "none detected"}`,
    `- **Frameworks:** ${report.detection.frameworks.join(", ") || "none detected"}`,
    `- **Summary:** **${report.summary.blockers} BLOCKER** · **${report.summary.warnings} WARNING** · **${report.summary.polish} POLISH**`,
    ``,
  ];

  if (report.findings.length === 0) {
    lines.push("No static issues detected. Proceed with manual runtime & checklist verification.");
    return lines.join("\n");
  }

  lines.push("| Severity | Category | Rule | Finding | Location |");
  lines.push("| :--- | :--- | :--- | :--- | :--- |");
  for (const f of report.findings) {
    const loc = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ""}\`` : "—";
    const rule = f.rule ? `\`${f.rule}\`` : "—";
    lines.push(`| **${f.severity}** | \`${f.category}\` | ${rule} | ${f.message.replace(/\|/g, "\\|")} | ${loc} |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function formatCompactReport(report) {
  const header = `PLATFORMS:${report.detection.platforms.join(",") || "none"} | BLOCKERS:${report.summary.blockers} WARNINGS:${report.summary.warnings} POLISH:${report.summary.polish}`;
  if (report.findings.length === 0) {
    return `${header}\nCLEAN: No static issues detected.`;
  }
  const rows = report.findings.map((f) => {
    const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ""} ` : "";
    const rule = f.rule ? `[${f.rule}] ` : "";
    return `${f.severity} [${f.category}] ${rule}${loc}${f.message}`;
  });
  return [header, ...rows].join("\n");
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes("--json");
  const mdFlag = args.includes("--markdown") || args.includes("--md");
  const compactFlag = args.includes("--compact");
  const strictFlag = args.includes("--strict");

  let platformsFilter = null;
  let targetDir = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--platform" && args[i + 1]) {
      platformsFilter = new Set(args[++i].split(",").map((p) => p.trim().toLowerCase()).filter(Boolean));
    } else if (a.startsWith("--platform=")) {
      platformsFilter = new Set(a.slice("--platform=".length).split(",").map((p) => p.trim().toLowerCase()).filter(Boolean));
    } else if (!a.startsWith("-") && !targetDir) {
      targetDir = a;
    }
  }

  const report = runAudit(targetDir || process.cwd(), { platformsFilter });

  if (jsonFlag) {
    console.log(JSON.stringify(report, null, 2));
  } else if (mdFlag) {
    console.log(formatMarkdownReport(report));
  } else if (compactFlag) {
    console.log(formatCompactReport(report));
  } else {
    console.log(`\n=== zedev-skill Pre-Flight Audit ===`);
    console.log(`Project:    ${report.detection.root}`);
    console.log(`Platforms:  ${report.detection.platforms.join(", ") || "none detected"}`);
    console.log(`Frameworks: ${report.detection.frameworks.join(", ") || "none detected"}`);
    if (platformsFilter) {
      console.log(`Filter:     ${[...platformsFilter].join(", ")}`);
    }
    console.log(
      `Summary:    ${report.summary.blockers} BLOCKER | ${report.summary.warnings} WARNING | ${report.summary.polish} POLISH\n`
    );

    if (report.findings.length === 0) {
      console.log("No static issues detected. Proceed with manual runtime & checklist verification.");
    } else {
      for (const f of report.findings) {
        const loc = f.file ? ` (${f.file}${f.line ? `:${f.line}` : ""})` : "";
        const rule = f.rule ? ` [${f.rule}]` : "";
        console.log(`[${f.severity}] [${f.category}]${rule} ${f.message}${loc}`);
        if (f.fix) console.log(`   -> Fix: ${f.fix}`);
      }
    }
    console.log("");
  }

  const shouldFail = report.summary.blockers > 0 || (strictFlag && report.summary.warnings > 0);
  process.exit(shouldFail ? 1 : 0);
}
