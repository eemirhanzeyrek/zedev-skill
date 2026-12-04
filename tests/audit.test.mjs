import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectProject } from "../scripts/detect-project.mjs";
import { runAudit, formatMarkdownReport, formatCompactReport } from "../scripts/preflight-audit.mjs";

function makeTempProject(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "zedev-skill-test-"));
  for (const [relPath, content] of Object.entries(files)) {
    const full = path.join(dir, relPath);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content, "utf8");
  }
  return dir;
}

test("detectProject identifies Expo / React Native mobile stack", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { expo: "52.0.0", "react-native": "0.76.0" } }),
    "app.json": JSON.stringify({ expo: { name: "Demo" } }),
  });

  try {
    const result = detectProject(dir);
    assert.ok(result.platforms.includes("expo"));
    assert.ok(result.platforms.includes("ios"));
    assert.ok(result.platforms.includes("android"));
    assert.ok(result.recommendedReferences.audit.includes("references/audit/ios-app-store.md"));
    assert.ok(result.recommendedReferences.audit.includes("references/audit/google-play.md"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runAudit flags iOS, Android, Expo, and compliance blockers", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { expo: "52.0.0", "react-native": "0.76.0" } }),
    "app.json": JSON.stringify({
      expo: {
        name: "Demo",
        icon: "./assets/missing-icon.png",
        ios: { infoPlist: { NSCameraUsageDescription: "App needs access" } },
      },
    }),
    "ios/Info.plist": `<plist><dict>
      <key>NSAllowsArbitraryLoads</key><true/>
      <key>NSPhotoLibraryUsageDescription</key><string>TODO</string>
    </dict></plist>`,
    "android/app/src/main/AndroidManifest.xml": `<manifest><application android:debuggable="true" android:usesCleartextTraffic="true">
      <activity android:name=".MainActivity">
        <intent-filter><action android:name="android.intent.action.MAIN"/></intent-filter>
      </activity>
    </application></manifest>`,
    "android/app/build.gradle": `android { defaultConfig { targetSdkVersion 33 } }`,
    "src/App.tsx": `
      import { GoogleSignin } from "google";
      import Purchases from "react-native-purchases";
      export const hero = "Lorem ipsum dolor sit amet";
      export const endpoint = "http://api.example-prod.io/v1";
    `,
  });

  try {
    const report = runAudit(dir);
    const messages = report.findings.map((f) => f.message);

    assert.ok(report.summary.blockers >= 8, `Expected >= 8 blockers, got ${report.summary.blockers}`);
    assert.ok(messages.some((m) => m.includes("NSAllowsArbitraryLoads")));
    assert.ok(messages.some((m) => m.includes("NSPhotoLibraryUsageDescription")));
    assert.ok(messages.some((m) => m.includes("missing-icon.png")));
    assert.ok(messages.some((m) => m.includes("Sign in with Apple")));
    assert.ok(messages.some((m) => m.includes("Restore Purchases")));
    assert.ok(messages.some((m) => m.includes('android:debuggable="true"')));
    assert.ok(messages.some((m) => m.includes("missing android:exported")));
    assert.ok(messages.some((m) => m.includes("targetSdk is 33")));
    assert.ok(messages.some((m) => m.includes("Lorem ipsum")));

    const md = formatMarkdownReport(report);
    assert.ok(md.includes("## zedev-skill Pre-Flight Audit"));
    assert.ok(md.includes("| **BLOCKER** |"));

    const compact = formatCompactReport(report);
    assert.ok(compact.startsWith("PLATFORMS:"));
    assert.ok(compact.includes("BLOCKER [ios-app-store]"));
    assert.ok(!compact.includes("-> Fix:"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runAudit respects .zedevignore and passes clean web project with zero blockers", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { vite: "6.0.0", react: "19.0.0", "react-dom": "19.0.0" } }),
    "index.html": `<!doctype html><html lang="en"><head>
      <meta name="description" content="A clean production web app." />
      <meta property="og:image" content="https://example.com/og.png" />
    </head><body></body></html>`,
    "public/robots.txt": "User-agent: *\nAllow: /\n",
    "public/sitemap.xml": "<urlset></urlset>",
    "public/favicon.ico": "ico",
    "src/404.tsx": "export default function NotFound() { return null; }",
    "src/ignored-demo.ts": 'export const sample = "Lorem ipsum";',
    ".zedevignore": "src/ignored-demo.ts\n",
  });

  try {
    const report = runAudit(dir);
    assert.equal(report.summary.blockers, 0, `Expected 0 blockers, got: ${JSON.stringify(report.findings)}`);
    assert.equal(report.summary.warnings, 0, `Expected 0 warnings, got: ${JSON.stringify(report.findings)}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runAudit only flags .env when not excluded by .gitignore", () => {
  const safeDir = makeTempProject({
    ".gitignore": ".env\n",
    ".env": "SECRET=local-only\n",
  });
  const unsafeDir = makeTempProject({
    ".env": "SECRET=exposed\n",
  });

  try {
    const safeReport = runAudit(safeDir);
    assert.equal(safeReport.summary.blockers, 0);

    const unsafeReport = runAudit(unsafeDir);
    assert.equal(unsafeReport.summary.blockers, 1);
    assert.ok(unsafeReport.findings[0].message.includes("not excluded by .gitignore"));
  } finally {
    fs.rmSync(safeDir, { recursive: true, force: true });
    fs.rmSync(unsafeDir, { recursive: true, force: true });
  }
});

test("runAudit checks Next.js App Router layout metadata (even with nested index.html) and Flutter default description", () => {
  const nextDir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { next: "15.0.0", react: "19.0.0" } }),
    "public/docs/index.html": "<!doctype html><html lang=\"en\"><head></head><body></body></html>",
    "app/layout.tsx": `export default function RootLayout({ children }) { return <html><body>{children}</body></html>; }`,
  });
  const flutterDir = makeTempProject({
    "pubspec.yaml": "name: my_app\ndescription: A new Flutter project.\n",
  });
  const monoDir = makeTempProject({
    "package.json": JSON.stringify({ name: "my-monorepo", private: true }),
    "apps/web/package.json": JSON.stringify({ dependencies: { next: "15.0.0" } }),
    "apps/mobile/package.json": JSON.stringify({ dependencies: { expo: "52.0.0", "react-native": "0.76.0" } }),
  });

  try {
    const nextReport = runAudit(nextDir);
    const nextMsgs = nextReport.findings.map((f) => f.message);
    assert.ok(nextMsgs.some((m) => m.includes("does not export metadata")));
    assert.ok(nextMsgs.some((m) => m.includes("Missing lang attribute")));

    const flutterReport = runAudit(flutterDir);
    assert.ok(flutterReport.findings.some((f) => f.message.includes("Default Flutter placeholder description")));

    const monoDetect = detectProject(monoDir);
    assert.ok(monoDetect.platforms.includes("web"));
    assert.ok(monoDetect.platforms.includes("expo"));
    assert.ok(monoDetect.platforms.includes("ios"));
    assert.ok(monoDetect.platforms.includes("android"));
  } finally {
    fs.rmSync(nextDir, { recursive: true, force: true });
    fs.rmSync(flutterDir, { recursive: true, force: true });
    fs.rmSync(monoDir, { recursive: true, force: true });
  }
});

test("runAudit catches deep App Store & Google Play rejection triggers (ITMS-90683, ATT, UGC, FGS, Signing, Package ID)", () => {
  const mobileDir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { "react-native": "0.76.0" } }),
    "ios/App/Info.plist": `<plist><dict>
      <key>CFBundleName</key><string>MyApp</string>
    </dict></plist>`,
    "ios/App/Assets.xcassets/AppIcon.appiconset/Contents.json": JSON.stringify({ images: [{ size: "1024x1024" }] }),
    "ios/App/HomeView.swift": `
      import AVFoundation
      import LocalAuthentication
      import GoogleMobileAds
      let msg = "Also available on Google Play"
      let tab = "Coming soon"
      let cam = AVCaptureDevice.self
      let auth = LAContext()
      let ads = GADMobileAds.sharedInstance()
    `,
    "src/Community.tsx": `
      export function createPost() { return true; }
      export const checkout = "https://checkout.stripe.com/c/pay/cs_123";
    `,
    "android/app/src/main/AndroidManifest.xml": `<manifest>
      <uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
      <application android:allowBackup="true">
        <service android:name=".SyncService" />
      </application>
    </manifest>`,
    "android/app/build.gradle": `
      android {
        defaultConfig {
          applicationId "com.example.myapp"
          targetSdkVersion 35
        }
        buildTypes {
          release {
            signingConfig signingConfigs.debug
          }
        }
      }
    `,
    "android/app/src/main/res/values/strings.xml": `<resources><string name="promo">Download on App Store</string></resources>`,
  });

  try {
    const report = runAudit(mobileDir);
    const rules = new Set(report.findings.map((f) => f.rule).filter(Boolean));
    const messages = report.findings.map((f) => f.message);

    assert.ok(rules.has("ITMS-90683"), "Expected ITMS-90683 for missing Camera/FaceID usage descriptions");
    assert.ok(messages.some((m) => m.includes("NSCameraUsageDescription")));
    assert.ok(messages.some((m) => m.includes("NSFaceIDUsageDescription")));
    assert.ok(rules.has("Apple 5.1.2"), "Expected Apple 5.1.2 for missing ATT");
    assert.ok(rules.has("Apple 2.3.10"), "Expected Apple 2.3.10 for Google Play reference in Swift");
    assert.ok(rules.has("Apple 2.1"), "Expected Apple 2.1 for Coming soon & empty AppIcon");
    assert.ok(rules.has("Apple 3.1.1"), "Expected Apple 3.1.1 for external Stripe checkout");
    assert.ok(rules.has("Apple 1.2"), "Expected Apple 1.2 for UGC without Report & Block");
    assert.ok(rules.has("Play FGS"), "Expected Play FGS for missing foregroundServiceType");
    assert.ok(rules.has("Play Package ID"), "Expected Play Package ID for com.example.*");
    assert.ok(rules.has("Play Signing"), "Expected Play Signing for debug signingConfig in release");
    assert.ok(rules.has("Play Metadata"), "Expected Play Metadata for App Store reference in strings.xml");

    const compact = formatCompactReport(report);
    assert.ok(compact.includes("[ITMS-90683]"));
    assert.ok(compact.includes("[Play FGS]"));
  } finally {
    fs.rmSync(mobileDir, { recursive: true, force: true });
  }
});
