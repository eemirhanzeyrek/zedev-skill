import path from "node:path";
import {
  SOURCE_EXTS,
  findLineNumber,
  isIgnored,
  loadPatternsFile,
  readTextSafe,
  rel,
} from "./common.mjs";

export function auditSourceAndSecrets(ctx) {
  const { root, files, platforms, filter, add } = ctx;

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
  let dangerousHtmlHits = 0;
  const signals = ctx.signals;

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

    // Disabled TLS certificate verification
    const tlsOffMatch = /\brejectUnauthorized\s*:\s*false\b|\bNODE_TLS_REJECT_UNAUTHORIZED\s*=\s*['"`]?0['"`]?/.exec(content);
    if (tlsOffMatch) {
      add(
        "BLOCKER",
        "security",
        "TLS certificate verification is disabled",
        rPath,
        findLineNumber(content, tlsOffMatch.index),
        "Remove rejectUnauthorized: false / NODE_TLS_REJECT_UNAUTHORIZED=0 so HTTPS connections verify server certificates.",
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
      signals.hasSocialLogin = true;
    }
    if (/ASAuthorizationAppleIDProvider|AppleAuthentication|SignInWithApple|sign_in_with_apple|apple\.com\/auth/i.test(content)) {
      signals.hasAppleSignIn = true;
    }
    if (/signUp|createUser|registerAccount|createAccount|auth\.signIn|login/i.test(content)) {
      signals.hasAuthSignals = true;
    }
    if (/deleteAccount|delete_account|delete-account|Delete Account|removeAccount|permanently delete/i.test(content)) {
      signals.hasDeleteAccount = true;
    }
    if (/StoreKit|RevenueCat|react-native-iap|react-native-purchases|in_app_purchase|SKPaymentQueue|Purchases\.purchase/i.test(content)) {
      signals.hasIAP = true;
    }
    if (/restorePurchases|restoreCompletedTransactions|restore_purchases|Restore Purchases/i.test(content)) {
      signals.hasRestorePurchases = true;
    }
    if (/terms[-_\s]?of[-_\s]?(use|service)|Terms of Use|Terms of Service|\bEULA\b/i.test(content)) {
      signals.hasTermsOfUse = true;
    }
    if (/privacy[-_\s]?policy|Privacy Policy/i.test(content)) {
      signals.hasPrivacyPolicy = true;
    }

    // Permission API usage signals (ITMS-90683)
    if (/\bAVCaptureDevice\b|expo-camera|react-native-vision-camera|react-native-camera|ImageSource\.camera|UIImagePickerController\.SourceType\.camera/.test(content)) {
      signals.usesCamera = true;
    }
    if (/\bCLLocationManager\b|expo-location|requestWhenInUseAuthorization|Geolocation\.getCurrentPosition|\bgeolocator\b/.test(content)) {
      signals.usesLocation = true;
    }
    if (/\bPHPhotoLibrary\b|expo-image-picker|launchImageLibrary|ImageSource\.gallery/.test(content)) {
      signals.usesPhotos = true;
    }
    if (/\bLAContext\b|LocalAuthentication|expo-local-authentication|\blocal_auth\b/.test(content)) {
      signals.usesFaceID = true;
    }
    if (/requestRecordPermission|\bAVAudioRecorder\b|expo-av|expo-audio|react-native-audio-recorder|Audio\.requestPermissionsAsync/.test(content)) {
      signals.usesMicrophone = true;
    }
    if (/\bCBCentralManager\b|\bCBPeripheralManager\b|react-native-ble-plx|\bflutter_blue_plus\b/.test(content)) {
      signals.usesBluetooth = true;
    }
    if (/\bCNContactStore\b|expo-contacts|react-native-contacts|\bflutter_contacts\b/.test(content)) {
      signals.usesContacts = true;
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

      const weakRandMatch = /[^\n]*(?:token|secret|otp|password|session|nonce|key)[^\n]*Math\.random\s*\(|Math\.random\s*\([^\n]*(?:token|secret|otp|password|session|nonce|key)/i.exec(content);
      if (weakRandMatch) {
        add(
          "WARNING",
          "backend-security",
          "Insecure Math.random() used for security-sensitive value",
          rPath,
          findLineNumber(content, weakRandMatch.index),
          "Use crypto.randomBytes() or crypto.randomUUID() for tokens, OTPs, secrets, and nonces.",
          "Backend Auth"
        );
      }
    }

    // ATT / Ad Tracking signals (Apple 5.1.2)
    if (/\bASIdentifierManager\b|advertisingIdentifier|react-native-google-mobile-ads|\bGADMobileAds\b|FBSDKCoreKit|expo-tracking-transparency/.test(content)) {
      signals.usesTrackingAds = true;
    }
    if (/requestTrackingAuthorization|requestTrackingPermissionsAsync/.test(content)) {
      signals.hasATTRequest = true;
    }

    // External checkout URLs (Apple 3.1.1)
    const extPayMatch = /(checkout\.stripe\.com|stripe\.com\/pay|paypal\.com\/checkout|checkout\.paddle\.com|lemonsqueezy\.com\/checkout)/i.exec(content);
    if (extPayMatch) {
      signals.hasExternalPayments = true;
      if (!signals.externalPaymentLoc) {
        signals.externalPaymentLoc = { file: rPath, line: findLineNumber(content, extPayMatch.index), provider: extPayMatch[1] };
      }
    }

    // UGC signals (Apple 1.2 / Play UGC)
    if (/\b(createPost|submitComment|publishPost|uploadPost|communityFeed|postComment|addComment)\b/.test(content)) {
      signals.hasUGC = true;
    }
    if (/\b(reportContent|reportPost|reportUser|flagContent)\b|Report (Content|Post|User|Abuse)/i.test(content)) {
      signals.hasReportContent = true;
    }
    if (/\b(blockUser|blockedUsers|muteUser)\b|Block User/i.test(content)) {
      signals.hasBlockUser = true;
    }

    // Android runtime signals
    if (/\bstartForeground\s*\(/.test(content)) {
      signals.hasStartForeground = true;
    }
    if (/AdvertisingIdClient|react-native-google-mobile-ads|com\.google\.android\.gms\.ads|\bGADMobileAds\b/.test(content)) {
      signals.usesAndroidAds = true;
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
}
