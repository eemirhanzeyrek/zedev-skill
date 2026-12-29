# Changelog

All notable changes to `zedev-skill` will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.12.0] - 2026-12-29

### Added
- **Desktop Static Auditor (`scripts/audits/desktop.mjs`)**: Flags Electron (`nodeIntegration: true`, `contextIsolation: false`, `webSecurity: false`, `sandbox: false`) and Tauri (`csp: null`, wildcard allowlist scopes) security issues under `Desktop Security`.
- **TLS & Insecure Randomness Checks (`scripts/audits/source-scan.mjs`)**: Flags disabled TLS verification (`rejectUnauthorized: false` / `NODE_TLS_REJECT_UNAUTHORIZED=0`) as `BLOCKER` (`TLS`) and `Math.random()` used for security-sensitive values (`token`, `secret`, `otp`, `password`, `session`, `nonce`) as `WARNING` (`Backend Auth`).
- **Multi-Language `context-pack.mjs`**: Added zero-dependency manifest parsing for Flutter (`pubspec.yaml`), Rust (`Cargo.toml`), Python (`pyproject.toml`), and Go (`go.mod`), plus `--max-depth` and `--max-entries` flags.
- **`handoff.mjs` Context Flags**: Added `--note <text>` and `--audit` flags to include a concise task note and one-line audit summary in session handoff snapshots.
- **`zedev-skill init` (`scripts/init-config.mjs`)**: Generates clean `.zedevignore` and `.zedevrc.json` templates tailored to the detected project (supports `--force`).

## [1.11.0] - 2026-12-24

### Added
- **Zero-Token Repo Map (`scripts/context-pack.mjs` / `zedev-skill map`)**: Generates a compact ~150–300 token project overview (platforms, frameworks, scripts, key dependencies, entry points, and pruned directory tree) so AI agents stop reading dozens of files just to orient themselves.
- **Zero-Token Session Handoff (`scripts/handoff.mjs` / `zedev-skill handoff`)**: Outputs a crisp git-based snapshot (`branch`, working tree status, `diff --stat`, recent commits) so users can compact or start a fresh chat without re-sending long history.
- **Quota Protection Protocol (`references/token-efficiency.md`)**: Added **Model & Effort Routing** guidance (light/fast models for routine work vs. primary models for complex tasks), diff-only inspection, noisy-log trimming, and `handoff.mjs` session hygiene to stretch 5-hour and weekly AI quotas.

## [1.10.0] - 2026-12-17

### Added
- **Cursor & Windsurf Support (`install.sh`, `bin/zedev-skill`)**: Added `cursor` and `windsurf` targets to `install.sh` (`all`, `--global`, `--project`, `--uninstall`) and `zedev-skill doctor`.
- **Stale-Install Detection (`zedev-skill doctor`)**: `install.sh` now stamps `.zedev-version` into installed skill directories, and `zedev-skill doctor` flags `[STALE]` installations when the installed skill version differs from the CLI version.
- **False-Positive Protection Tests (`tests/audit.test.mjs`)**: Added unit tests verifying zero false positives for test/fixture directories, `.env.example`/`.env.sample`, safe `localhost`/`127.0.0.1`/XML namespace URLs, and parameterized `sql\`...\`` tagged templates.

## [1.9.0] - 2026-12-17

### Added
- **Rule-Level Suppression (`.zedevrc.json` & Inline `zedev-ignore`)**: Support `disabledRules` in `.zedevrc.json` and inline `// zedev-ignore: <RULE>` (or bare `zedev-ignore`) comments on the same or previous line.
- **SARIF 2.1.0 Output (`--sarif`)**: Added `--sarif` flag to `scripts/preflight-audit.mjs` and `zedev-skill audit` for GitHub Code Scanning and CI/CD integration.

## [1.8.0] - 2026-12-17

### Added
- **Android 16 KB Page Size Check (`Play 16KB`)**: Flags native `.so` (`jniLibs`) and `externalNativeBuild` / `CMakeLists.txt` projects to verify 16 KB ELF alignment (NDK r27+ / AGP 8.5.1+) for Android 15+ devices.
- **Web Security Headers Check (`Web Security`)**: Inspects `next.config.(js|mjs|ts|cjs)` and `vercel.json` for baseline security headers (`Strict-Transport-Security`, `Content-Security-Policy`, `X-Frame-Options`, `X-Content-Type-Options`).

### Changed
- **Modular Audit Engine (`scripts/audits/`)**: Split `scripts/preflight-audit.mjs` into cohesive platform/domain modules (`common.mjs`, `source-scan.mjs`, `ios.mjs`, `android.mjs`, `mobile-compliance.mjs`, `web.mjs`) with zero behavior regressions.

## [1.7.0] - 2026-12-17

### Added
- **Desktop Launch Audit Checklist (`references/audit/desktop-launch.md`)**: Pre-release checklist for Electron & Tauri covering macOS Developer ID signing, Hardened Runtime & notarization, Windows Authenticode signing, Electron/Tauri security baselines, and signed HTTPS auto-updaters.
- **Backend Production Launch Checklist (`references/audit/backend-launch.md`)**: Production readiness checklist covering server-side authn/authz, rate limiting, `/health` & `/ready` endpoints, graceful shutdown, backward-compatible migrations, structured logging, and backups.
- **Verification Gates in `SKILL.md`**: Added mobile (`375px`) + desktop light/dark visual verification in Design Mode, a mandatory **Done Gate** (type-check, lint, build, tests, and preflight audit) in Engineering Mode, and wired `desktop-launch.md` and `backend-launch.md` into Mode 3 progressive disclosure.

## [1.6.1] - 2026-12-05

### Added
- Secret scanner detection for **GitHub Fine-Grained PATs** (`github_pat_...`) and **Slack Tokens** (`xoxb-` / `xoxp-`) in `scripts/preflight-audit.mjs` with unit test coverage.
- Documented `--platform` and `--strict` flags in `SKILL.md` so agents can run scoped audits on multi-platform projects.
- Added `.zedevignore` for clean self-auditing of the `zedev-skill` repository.

## [1.6.0] - 2026-12-04

### Added
- **Zero-Dependency PNG Binary Alpha Inspection (`ITMS-90717`)**: Reads the 26-byte PNG header of native iOS `AppIcon.appiconset` and Expo `expo.icon` files to catch transparent (RGBA / Grayscale+Alpha) icons before App Store Connect auto-rejects them.
- **Expanded `ITMS-90683` Permission Audits**: Added static cross-checks for Microphone (`NSMicrophoneUsageDescription`), Bluetooth (`NSBluetoothAlwaysUsageDescription`), and Contacts (`NSContactsUsageDescription`).
- **Android Large-Screen & Release Checks**: Flags `android:resizeableActivity="false"` (`Play Large Screen`) and `minifyEnabled false` in Android release buildTypes (`Play Release`).
- **Backend / API Security Audits**: Flags wildcard CORS with `credentials: true` (`Backend CORS`), hardcoded weak JWT signing secrets (`Backend Auth`), and potential raw SQL template interpolation (`Backend SQLi`).
- **CLI Power Features**: Added `--platform <ios|android|web|backend>` filtering and `--strict` CI mode to `scripts/preflight-audit.mjs`, plus `zedev-skill doctor` in `bin/zedev-skill` to inspect Node.js and global agent installations.

## [1.5.0] - 2026-12-04

### Added
- **App Store & Google Play Rejection Shield (`scripts/preflight-audit.mjs`)**:
  - **Exact store policy/rule codes** on findings (`ITMS-90683`, `Apple 1.2`, `Apple 2.1`, `Apple 2.3.10`, `Apple 3.1.1`, `Apple 3.1.2`, `Apple 4.8`, `Apple 5.1.1(v)`, `Apple 5.1.2`, `Play FGS`, `Play Package ID`, `Play Signing`, `Play API 35`, `Play Android 12+`, `Play Data Safety`, `Play Metadata`) across default, `--compact`, `--markdown`, and `--json` outputs.
  - **Apple App Store checks**: Code-vs-`Info.plist` missing permission purpose strings (`ITMS-90683` for Camera, Location, Photo Library, Face ID), App Tracking Transparency (`Apple 5.1.2` for AdMob/IDFA/Meta SDK), UGC safety (`Apple 1.2` Report Content + Block User), external checkout URLs (`Apple 3.1.1`), IAP Terms of Use/EULA (`Apple 3.1.2`), Android/Google Play references in iOS files (`Apple 2.3.10`), unfinished UI placeholder strings (`"Coming soon"`, `"Under construction"`, `"Demo version"`), native `AppIcon.appiconset` & `UILaunchScreen` checks, and placeholder `com.example.*` Expo bundle IDs.
  - **Google Play checks**: Android 14+ missing `android:foregroundServiceType` (`Play FGS`), forbidden `com.example.*` / `com.anonymous.*` `applicationId` & Expo package names (`Play Package ID`), debug `signingConfig` left in `release` buildType (`Play Signing`), `android:allowBackup="true"` with auth (`Play Security`), Android Ad SDK `AD_ID` check (`Play Data Safety`), and iOS/App Store mentions in Android files (`Play Metadata`).
- **Homebrew CLI & Automated Release Pipeline**: Added `bin/zedev-skill`, `.github/workflows/release.yml` (auto GitHub Release from `CHANGELOG.md` + auto `homebrew-tap` formula sync), `CONTRIBUTING.md`, README hero banner, and comprehensive `v1.5.0` store rejection unit tests in `tests/audit.test.mjs`.

## [1.4.0] - 2026-11-28

### Added
- **Smart Subagent Orchestration (`references/orchestration.md`)**: Tool-agnostic Orchestrator–Worker protocol for heavy multi-module tasks with complexity triage (staying single-agent on light/medium tasks to protect tokens), contract-first planning, disjoint file ownership, role-scoped minimal worker context, a mandatory main-agent review/verification gate (max 1 revision), and graceful sequential fallback across Codex, Claude Code, Antigravity, and GitHub Copilot.
- Wired orchestration triage into `SKILL.md` and updated `README.md`.

## [1.3.1] - 2026-11-28

### Fixed
- Fixed Next.js App Router root `layout` audit being skipped when a nested static `index.html` (e.g., `public/docs/index.html`) exists in the repository.

### Added
- Monorepo workspace detection in `scripts/detect-project.mjs` (`apps/*` and `packages/*`) so multi-app repositories automatically detect all mobile and web targets.
- Added a Windows installation tip in `README.md` and expanded `tests/audit.test.mjs` coverage.

## [1.3.0] - 2026-11-28

### Added
- **Token Economy & Low-Cost Execution (`references/token-efficiency.md`)**: Concrete rules for progressive loading, targeted reads, parallel turn batching, concise diffs/summaries, filtered logs, and 0-token script-first auditing.
- **`--compact` Audit Output Mode (`scripts/preflight-audit.mjs`)**: Dense single-line finding format that cuts audit output token usage by ~60–70% when fed into AI coding agents, with unit test coverage in `tests/audit.test.mjs`.
- Wired Token Economy principles into `SKILL.md` and updated `README.md`.

## [1.2.0] - 2026-11-28

### Added
- **Prompt Refinement & Smart Defaults (`references/prompt-refinement.md`)**: Automatically decodes brief, casual, or rough user prompts into structured product, UI state, security, and store-compliance briefs—applying high-craft smart defaults and asking at most 2–3 concise questions only for true product blockers.
- Added **Step 0: Refine Rough Prompts & Apply Smart Defaults** to `SKILL.md` and updated `README.md`.

## [1.1.0] - 2026-11-27

### Added
- **Component Design Recipes (`references/design/component-recipes.md`)**: Concrete, opinionated layout and density rules for Navigation (Topbar, Sidebar, Mobile Tab Bar), Hero sections, Cards, KPI Dashboards & Data Tables, Store-safe Paywalls, Forms, Settings, and Modals/Sheets.
- **Typography Pairings, Neutral Surface Ladders & 5-Second Visual Craft Self-Audit** in `references/design/universal-taste.md` to ensure consistent, high-craft UI across light and dark modes.
- Wired `component-recipes.md` into `SKILL.md` Design Mode progressive disclosure and updated `README.md`.

## [1.0.1] - 2026-11-27

### Fixed
- Fixed CLI entrypoint detection in `scripts/detect-project.mjs` and `scripts/preflight-audit.mjs` using `fileURLToPath(import.meta.url)` so paths with spaces, non-ASCII characters, or Windows drive letters work reliably.
- Eliminated false-positive `.env` / secret file blockers when those files are already excluded by `.gitignore`.

### Added
- Next.js App Router root `layout.(tsx|jsx|ts|js)` audit for `metadata` / `generateMetadata` exports and `<html lang>`.
- Flutter `pubspec.yaml` check for unmodified default `"A new Flutter project."` descriptions.
- Documented `--json` and `--markdown` audit flags in `SKILL.md` and expanded `tests/audit.test.mjs` coverage.

## [1.0.0] - 2026-11-27

### Added
- **Core Skill (`SKILL.md`)**: Progressive-disclosure router supporting Design, Engineering, and Pre-Flight Audit modes across Codex, Claude Code, Antigravity, and GitHub Copilot.
- **Universal Design Standards (`references/design/`)**: Visual hierarchy, spacing/typography/color rules, concrete Do/Don't examples, 5 required UI states, WCAG AA accessibility, and platform-native UX conventions (iOS HIG, Material 3, Web, Desktop).
- **Engineering & Security Craft (`references/engineering/`)**: Clean architecture, error boundaries, performance fundamentals, secret hygiene, secure storage, and release hardening.
- **Pre-Flight Store & Launch Checklists (`references/audit/`)**: Apple App Store Review Guidelines, Google Play policies, Web launch checklist, and cross-platform legal/compliance rules.
- **Zero-Dependency CLI Scripts (`scripts/`)**:
  - `detect-project.mjs` for automatic platform and framework detection.
  - `preflight-audit.mjs` for deterministic static scanning (`BLOCKER`, `WARNING`, `POLISH`) with `--json`, `--markdown`, and `.zedevignore` support.
- **Multi-Agent Installer (`install.sh`)**: Global and `--project` install/uninstall support for Claude Code, Codex, Antigravity, and GitHub Copilot.
- **Tests & CI (`tests/audit.test.mjs`, `.github/workflows/ci.yml`)**: Zero-dependency `node:test` verification suite and automated GitHub Actions CI.

[Unreleased]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.6.1...HEAD
[1.6.1]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.6.0...v1.6.1
[1.6.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.5.0...v1.6.0
[1.5.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.4.0...v1.5.0
[1.4.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.3.1...v1.4.0
[1.3.1]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.3.0...v1.3.1
[1.3.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.2.0...v1.3.0
[1.2.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.1.0...v1.2.0
[1.1.0]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/eemirhanzeyrek/zedev-skill/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/eemirhanzeyrek/zedev-skill/releases/tag/v1.0.0
