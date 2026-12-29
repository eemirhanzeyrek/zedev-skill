import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { detectProject } from "../scripts/detect-project.mjs";
import { generateContextPack, formatContextPack } from "../scripts/context-pack.mjs";
import { generateHandoff, formatHandoff } from "../scripts/handoff.mjs";
import { initProjectConfig } from "../scripts/init-config.mjs";
import { runAudit, hasPngAlpha, formatMarkdownReport, formatCompactReport, formatSarifReport } from "../scripts/preflight-audit.mjs";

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

test("hasPngAlpha and runAudit detect ITMS-90717 PNG alpha, mic/ble/contacts, backend security & --platform filter", () => {
  // Minimal 26-byte PNG headers: colorType 6 = RGBA (alpha), colorType 2 = RGB (no alpha)
  const makePngHeader = (colorType) => {
    const buf = Buffer.alloc(26, 0);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buf, 0);
    buf[25] = colorType;
    return buf;
  };

  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { expo: "52.0.0", express: "5.0.0" } }),
    "app.json": JSON.stringify({
      expo: {
        name: "AlphaDemo",
        icon: "./assets/icon.png",
        ios: { bundleIdentifier: "com.acme.alphademo" },
        android: { package: "com.acme.alphademo" },
      },
    }),
    "src/Perms.swift": `
      import AVFoundation
      import CoreBluetooth
      import Contacts
      let a = AVAudioRecorder.self
      let b = CBCentralManager()
      let c = CNContactStore()
    `,
    "android/app/src/main/AndroidManifest.xml": `<manifest><application android:resizeableActivity="false"></application></manifest>`,
    "android/app/build.gradle": `android { buildTypes { release { minifyEnabled false } } }`,
    "server/index.js": `
      app.use(cors({ origin: "*", credentials: true }));
      const token = jwt.sign({ id: 1 }, "secret");
      const q = \`SELECT * FROM users WHERE id = \${userId}\`;
      const gh = "${["github", "_pat_", "11ABCDEF0123456789_exampletokenvalue"].join("")}";
      const slack = "${["xoxb", "123456789012", "123456789012", "abcdefghijklmnop"].join("-")}";
    `,
  });

  const rgbaIcon = path.join(dir, "assets/icon.png");
  const rgbIcon = path.join(dir, "assets/icon-rgb.png");
  fs.mkdirSync(path.dirname(rgbaIcon), { recursive: true });
  fs.writeFileSync(rgbaIcon, makePngHeader(6));
  fs.writeFileSync(rgbIcon, makePngHeader(2));

  try {
    assert.equal(hasPngAlpha(rgbaIcon), true);
    assert.equal(hasPngAlpha(rgbIcon), false);

    const fullReport = runAudit(dir);
    const rules = new Set(fullReport.findings.map((f) => f.rule).filter(Boolean));
    const messages = fullReport.findings.map((f) => f.message);

    assert.ok(rules.has("ITMS-90717"), "Expected ITMS-90717 for RGBA PNG icon");
    assert.ok(messages.some((m) => m.includes("NSMicrophoneUsageDescription")));
    assert.ok(messages.some((m) => m.includes("NSBluetoothAlwaysUsageDescription")));
    assert.ok(messages.some((m) => m.includes("NSContactsUsageDescription")));
    assert.ok(rules.has("Play Large Screen"), "Expected Play Large Screen for resizeableActivity=false");
    assert.ok(rules.has("Backend CORS"), "Expected Backend CORS for wildcard + credentials");
    assert.ok(rules.has("Backend Auth"), "Expected Backend Auth for weak hardcoded JWT secret");
    assert.ok(rules.has("Backend SQLi"), "Expected Backend SQLi for raw SQL template interpolation");
    assert.ok(messages.some((m) => m.includes("GitHub Fine-Grained Token")));
    assert.ok(messages.some((m) => m.includes("Slack Token")));

    // Platform filter: android only should exclude iOS & backend-specific rules
    const androidOnly = runAudit(dir, { platformsFilter: new Set(["android"]) });
    const androidRules = new Set(androidOnly.findings.map((f) => f.rule).filter(Boolean));
    assert.ok(androidRules.has("Play Large Screen"));
    assert.ok(!androidRules.has("ITMS-90717"));
    assert.ok(!androidRules.has("Backend CORS"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runAudit detects Android cleartext/16KB native libs and Web security headers", () => {
  const androidDir = makeTempProject({
    "android/app/src/main/AndroidManifest.xml": `<manifest package="com.acme.app">
  <application android:usesCleartextTraffic="true"></application>
</manifest>`,
    "android/app/src/main/jniLibs/arm64-v8a/libnative.so": "ELF",
    "android/app/build.gradle": `android { defaultConfig { targetSdk 35 applicationId "com.acme.app" } }`,
  });

  const webBadDir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { next: "14.2.0", react: "18.2.0" } }),
    "next.config.mjs": `export default { reactStrictMode: true };`,
  });

  const webGoodDir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { next: "14.2.0", react: "18.2.0" } }),
    "vercel.json": JSON.stringify({
      headers: [{ source: "/(.*)", headers: [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] }],
    }),
    "public/robots.txt": "User-agent: *\nAllow: /\n",
    "public/sitemap.xml": "<urlset></urlset>",
  });

  try {
    const androidReport = runAudit(androidDir);
    const androidRules = new Set(androidReport.findings.map((f) => f.rule).filter(Boolean));
    assert.ok(androidRules.has("Play Security"), "Expected Play Security for usesCleartextTraffic=true");
    assert.ok(androidRules.has("Play 16KB"), "Expected Play 16KB for native .so in jniLibs");

    const webBadReport = runAudit(webBadDir);
    const webBadRules = new Set(webBadReport.findings.map((f) => f.rule).filter(Boolean));
    assert.ok(webBadRules.has("Web Security"), "Expected Web Security for next.config.mjs without headers");
    assert.ok(webBadRules.has("Web SEO"), "Expected Web SEO for missing robots.txt / sitemap.xml");

    const webGoodReport = runAudit(webGoodDir);
    const webGoodRules = new Set(webGoodReport.findings.map((f) => f.rule).filter(Boolean));
    assert.ok(!webGoodRules.has("Web Security"), "Did not expect Web Security when HSTS header is configured");
  } finally {
    fs.rmSync(androidDir, { recursive: true, force: true });
    fs.rmSync(webBadDir, { recursive: true, force: true });
    fs.rmSync(webGoodDir, { recursive: true, force: true });
  }
});

test("runAudit supports .zedevrc.json disabledRules, inline zedev-ignore, and --sarif output", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { next: "14.2.0", react: "18.2.0" } }),
    "next.config.mjs": `export default { reactStrictMode: true };`,
    ".zedevrc.json": JSON.stringify({ disabledRules: ["Web Security"] }),
    "src/db.js": [
      "// zedev-ignore: Backend SQLi",
      "const q1 = `SELECT * FROM users WHERE id = ${id}`;",
      "const url = 'http://insecure.example.org/api'; // zedev-ignore: TLS",
      "const secret = 'github_pat_1234567890abcdefghijklmnop';",
    ].join("\n"),
  });

  try {
    const report = runAudit(dir);
    const rules = new Set(report.findings.map((f) => f.rule).filter(Boolean));
    assert.ok(!rules.has("Web Security"), "Expected Web Security to be disabled via .zedevrc.json");
    assert.ok(!rules.has("Backend SQLi"), "Expected Backend SQLi to be suppressed via previous-line zedev-ignore");
    assert.ok(!rules.has("TLS"), "Expected TLS to be suppressed via same-line zedev-ignore");
    assert.ok(rules.has("Security"), "Expected unsuppressed Security finding to remain");

    const sarif = formatSarifReport(report);
    assert.equal(sarif.version, "2.1.0");
    assert.equal(sarif.runs[0].tool.driver.name, "zedev-skill");
    const secResult = sarif.runs[0].results.find((r) => r.ruleId === "Security");
    assert.ok(secResult, "Expected Security result in SARIF output");
    assert.equal(secResult.level, "error");
    assert.equal(secResult.locations[0].physicalLocation.artifactLocation.uri, "src/db.js");
    assert.equal(secResult.locations[0].physicalLocation.region.startLine, 4);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("runAudit avoids false positives on test/fixture files, .env.example, safe URLs, and tagged sql", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { express: "4.19.0" } }),
    ".env.example": "STRIPE_SECRET_KEY=sk_live_example\n",
    ".env.sample": "DATABASE_URL=postgres://localhost/app\n",
    "__tests__/secrets.js": "const key = 'ghp_123456789012345678901234567890123456';\nconst copy = 'Lorem ipsum';\n",
    "tests/fixture.js": "const pat = 'github_pat_1234567890abcdefghijklmnop';\n",
    "src/app.test.ts": `const slack = '${["xoxb", "123456789012", "123456789012", "abcdefghijklmnop"].join("-")}';\n`,
    "src/api.js": [
      "const devUrl = 'http://localhost:3000/api';",
      "const loopUrl = 'http://127.0.0.1:8080/health';",
      "const ns = 'http://schemas.android.com/apk/res/android';",
      "const svg = 'http://www.w3.org/2000/svg';",
      "const rows = sql`SELECT * FROM users WHERE id = ${userId}`;",
    ].join("\n"),
  });

  try {
    const report = runAudit(dir);
    assert.equal(report.summary.blockers, 0, `Unexpected blockers: ${JSON.stringify(report.findings)}`);
    assert.equal(report.summary.warnings, 0, `Unexpected warnings: ${JSON.stringify(report.findings)}`);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("generateContextPack and generateHandoff produce compact zero-token summaries", () => {
  const dir = makeTempProject({
    "package.json": JSON.stringify({
      name: "demo-saas",
      scripts: { dev: "next dev", test: "vitest" },
      dependencies: { next: "14.2.0", react: "18.2.0", zod: "3.23.0" },
    }),
    "src/app/layout.tsx": "export default function Layout() { return null; }",
    "src/app/page.tsx": "export default function Page() { return null; }",
    "node_modules/ignored/index.js": "module.exports = {};",
  });

  try {
    const pack = generateContextPack(dir);
    assert.equal(pack.packageName, "demo-saas");
    assert.ok(pack.scripts.includes("dev"));
    assert.ok(pack.keyDeps.includes("next"));
    assert.ok(pack.entryPoints.includes("src/app/page.tsx"));
    const formattedPack = formatContextPack(pack);
    assert.ok(formattedPack.includes("PROJECT: demo-saas"));
    assert.ok(!formattedPack.includes("node_modules"));

    const handoff = generateHandoff(dir);
    assert.equal(handoff.isGit, false);
    const formattedHandoff = formatHandoff(handoff);
    assert.ok(formattedHandoff.includes("HANDOFF"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("v1.12.0: desktop auditor, TLS/randomness, multi-lang context-pack, handoff flags & init-config", () => {
  // Desktop Electron + Tauri
  const desktopDir = makeTempProject({
    "package.json": JSON.stringify({ devDependencies: { electron: "^31.0.0" } }),
    "main.js": `const win = new BrowserWindow({ webPreferences: { nodeIntegration: true, contextIsolation: false, webSecurity: false, sandbox: false } });`,
    "src-tauri/tauri.conf.json": JSON.stringify({ app: { security: { csp: null } } }),
  });

  // Backend TLS + Math.random
  const backendDir = makeTempProject({
    "package.json": JSON.stringify({ dependencies: { express: "^4.19.0" } }),
    "src/server.js": [
      "const agent = new https.Agent({ rejectUnauthorized: false });",
      "const otpToken = String(Math.random()).slice(2, 8);",
    ].join("\n"),
  });

  // Non-JS manifests for context-pack
  const flutterDir = makeTempProject({
    "pubspec.yaml": "name: my_flutter_app\ndependencies:\n  flutter:\n    sdk: flutter\n  provider: ^6.1.0\n  http: ^1.2.0\n",
  });
  const rustDir = makeTempProject({
    "Cargo.toml": '[package]\nname = "my_rust_app"\n\n[dependencies]\ntokio = "1"\nserde = "1"\n',
  });

  try {
    const desktopReport = runAudit(desktopDir);
    const desktopMsgs = desktopReport.findings.map((f) => f.message);
    assert.ok(desktopMsgs.some((m) => m.includes("nodeIntegration: true")));
    assert.ok(desktopMsgs.some((m) => m.includes("contextIsolation: false")));
    assert.ok(desktopMsgs.some((m) => m.includes("webSecurity: false")));
    assert.ok(desktopMsgs.some((m) => m.includes("sandbox: false")));
    assert.ok(desktopMsgs.some((m) => m.includes("Tauri Content-Security-Policy")));

    const backendReport = runAudit(backendDir);
    const backendMsgs = backendReport.findings.map((f) => f.message);
    assert.ok(backendMsgs.some((m) => m.includes("TLS certificate verification is disabled")));
    assert.ok(backendMsgs.some((m) => m.includes("Insecure Math.random()")));

    const flutterPack = generateContextPack(flutterDir);
    assert.equal(flutterPack.packageName, "my_flutter_app");
    assert.ok(flutterPack.keyDeps.includes("provider"));
    assert.ok(flutterPack.keyDeps.includes("http"));

    const rustPack = generateContextPack(rustDir);
    assert.equal(rustPack.packageName, "my_rust_app");
    assert.ok(rustPack.keyDeps.includes("tokio"));
    assert.ok(rustPack.keyDeps.includes("serde"));

    const handoff = generateHandoff(backendDir, { note: "auth in progress", includeAudit: true });
    const handoffText = formatHandoff(handoff);
    assert.ok(handoffText.includes("Note: auth in progress"));
    assert.ok(handoffText.includes("Audit:"));

    const init1 = initProjectConfig(flutterDir);
    assert.deepEqual(init1.created.sort(), [".zedevignore", ".zedevrc.json"]);
    const init2 = initProjectConfig(flutterDir);
    assert.deepEqual(init2.skipped.sort(), [".zedevignore", ".zedevrc.json"]);
    const init3 = initProjectConfig(flutterDir, { force: true });
    assert.deepEqual(init3.created.sort(), [".zedevignore", ".zedevrc.json"]);
  } finally {
    fs.rmSync(desktopDir, { recursive: true, force: true });
    fs.rmSync(backendDir, { recursive: true, force: true });
    fs.rmSync(flutterDir, { recursive: true, force: true });
    fs.rmSync(rustDir, { recursive: true, force: true });
  }
});
