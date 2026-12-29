# zedev-skill

[![CI](https://github.com/eemirhanzeyrek/zedev-skill/actions/workflows/ci.yml/badge.svg)](https://github.com/eemirhanzeyrek/zedev-skill/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/eemirhanzeyrek/zedev-skill?label=release&color=orange)](https://github.com/eemirhanzeyrek/zedev-skill/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

![zedev-skill — Design, Build & Ship Without Rejections](assets/banner.jpg)

**Design, Build & Ship Without Rejections.**

`zedev-skill` is a cross-agent, full-lifecycle product craft skill for **Codex**, **Claude Code**, **Antigravity**, **GitHub Copilot**, **Cursor**, and **Windsurf**. It combines universal UI/UX design taste, clean engineering & security standards, and a deterministic **Pre-Flight Store & Web Launch Auditor** so you can catch App Store, Google Play, and web production blockers—and fix them—before shipping.

---

## What It Does

`zedev-skill` uses **progressive disclosure**, **automatic prompt refinement**, and **stack detection** so even brief or rough prompts turn into complete, production-ready execution—loading only the rules relevant to your project (iOS, Android, React Native / Expo, Flutter, Web/SaaS, Desktop, or Backend):

0. **Prompt Refinement & Smart Defaults**
   - Automatically decodes brief, casual, or non-technical prompts into a complete product, UX state, security, and store-compliance brief.
   - Applies high-craft smart defaults without interrogating the user, asking at most 2–3 concise questions only when a real business decision is ambiguous.
1. **Design Mode (Universal Taste & UX)**
   - Enforces strong visual hierarchy, disciplined spacing (4/8px), proven font pairings, neutral light/dark surface ladders, and a 5-second visual self-audit.
   - Provides concrete component recipes (navigation, heroes, cards, KPI dashboards, data tables, paywalls, forms, modals) and eliminates generic "AI template" clichés.
   - Ensures all 5 real UI states (default, loading, empty, error, offline), accessibility (WCAG AA, touch targets, screen readers), and platform-native conventions (iOS HIG, Material 3, Web).
2. **Engineering Mode (Craft & Security)**
   - Enforces cohesive architecture, explicit error boundaries, main-thread performance, and resource cleanup.
   - Guards against hardcoded secrets, insecure `http://`, unsafe storage, and client-side auth bypasses.
3. **Pre-Flight Audit Mode (App Store & Google Play Rejection Shield)**
   - Runs a zero-dependency Node.js scanner (`scripts/preflight-audit.mjs`) across your codebase (0 LLM tokens for static scanning).
   - Flags real store rejection triggers with exact policy codes: **Apple** (`ITMS-90683` missing permission usage descriptions vs. API usage, `ITMS-90717` PNG alpha, `Apple 1.2` UGC Report/Block, `Apple 2.1` placeholder copy / AppIcon / LaunchScreen, `Apple 2.3.10` Android/Play mentions, `Apple 3.1.1` external payment links & Restore Purchases, `Apple 3.1.2` EULA/Terms, `Apple 4.8` Sign in with Apple, `Apple 5.1.1(v)` Account Deletion, `Apple 5.1.2` ATT/IDFA, `PrivacyInfo.xcprivacy`), **Google Play** (`Play FGS` Android 14+ `foregroundServiceType`, `Play Package ID` `com.example.*`, `Play Signing` debug signing in release, `Play API 35`, `Play 16KB` native `.so` alignment, `Play Android 12+` `android:exported`, `AD_ID` & `allowBackup`), and **Web** (`robots.txt`, Next.js/HTML metadata, `Web Security` headers, secrets).
   - Groups findings into `BLOCKER`, `WARNING`, and `POLISH`, supports `--compact` (ultra-low-token output), `--markdown`, `--json`, `--sarif`, `.zedevignore`, `.zedevrc.json`, and inline `zedev-ignore` suppression, then helps fix issues and re-verifies.
4. **Token-Efficient Execution & Quota Protection (`references/token-efficiency.md`)**
   - Minimizes 5-hour and weekly quota burn via progressive disclosure, 0-token repo maps (`context-pack.mjs`), 0-token session handoffs (`handoff.mjs`), model & effort routing, parallel turn batching, diff-only reads, and script-first auditing (`--compact`).
5. **Smart Subagent Orchestration (`references/orchestration.md`)**
   - Automatically stays single-agent for light/medium tasks (saving tokens), and scales up to an **Orchestrator → 2–4 Parallel Workers → Main Agent Review & Integration Gate** for heavy multi-module tasks, with disjoint file ownership, role-scoped context, and graceful sequential fallback on agents without subagent support.

---

## Installation

### Homebrew (macOS & Linux)

```bash
brew install eemirhanzeyrek/tap/zedev-skill
zedev-skill install all
```

### Quick Install (Open Agent Skills CLI)

```bash
npx skills add eemirhanzeyrek/zedev-skill
```

> **Windows users:** Use `npx skills add eemirhanzeyrek/zedev-skill` directly in PowerShell/CMD, or run `./install.sh` via Git Bash / WSL.

### Manual / Multi-Agent Installer (`install.sh`)

Clone the repository and run `./install.sh`:

```bash
git clone https://github.com/eemirhanzeyrek/zedev-skill.git
cd zedev-skill
chmod +x install.sh
```

#### Install for All Agents (Global)

```bash
./install.sh all
```

#### Install for Specific Agents

```bash
./install.sh claude
./install.sh codex
./install.sh antigravity
./install.sh copilot
./install.sh cursor
./install.sh windsurf
```

#### Install Into a Specific Project Only

```bash
./install.sh --project /path/to/your-app all
```

#### Uninstall

```bash
./install.sh --uninstall all
./install.sh --uninstall --project /path/to/your-app all
```

| Agent | Global Install Path | Project-Local Path |
| :--- | :--- | :--- |
| **Claude Code** | `~/.claude/skills/zedev-skill` | `./.claude/skills/zedev-skill` |
| **OpenAI Codex** | `~/.agents/skills/zedev-skill` | `./.agents/skills/zedev-skill` |
| **Google Antigravity** | `~/.gemini/antigravity/skills/zedev-skill` | `./.agents/skills/zedev-skill` |
| **GitHub Copilot** | `~/.copilot/skills/zedev-skill` | `./.github/skills/zedev-skill` |
| **Cursor** | `~/.cursor/skills/zedev-skill` | `./.cursor/skills/zedev-skill` |
| **Windsurf** | `~/.codeium/windsurf/skills/zedev-skill` | `./.windsurf/skills/zedev-skill` |

---

## Usage Examples

Once installed, simply prompt your agent naturally:

- **Design:** *"Use zedev-skill to redesign the onboarding and paywall screens with clean visual hierarchy, dark mode parity, and proper empty/error states."*
- **Engineering:** *"Build the subscription checkout flow following zedev-skill engineering and security standards."*
- **Pre-Release Store Audit:** *"Run a zedev-skill pre-flight audit on this app before I submit it to the App Store and Google Play, list every blocker, and fix what can be fixed in code."*

### Running the Built-In CLI Scripts Directly

Both scripts require **Node.js 18+** and have **zero external dependencies**:

```bash
# Initialize .zedevignore and .zedevrc.json templates for your project
zedev-skill init

# Detect project platforms and recommended reference modules
node scripts/detect-project.mjs /path/to/your-app

# Generate a compact 0-token repo map (JS/TS, Flutter, Rust, Python, Go)
node scripts/context-pack.mjs /path/to/your-app

# Generate a 0-token git handoff snapshot before compacting / starting a new chat
node scripts/handoff.mjs /path/to/your-app --note "paywall done" --audit

# Run the deterministic pre-flight audit
node scripts/preflight-audit.mjs /path/to/your-app

# Export as ultra-compact (lowest token usage), Markdown (PRs), JSON, or SARIF (GitHub Code Scanning)
node scripts/preflight-audit.mjs /path/to/your-app --compact
node scripts/preflight-audit.mjs /path/to/your-app --markdown
node scripts/preflight-audit.mjs /path/to/your-app --json
node scripts/preflight-audit.mjs /path/to/your-app --sarif

# Filter by platform or enforce strict mode in CI (fail on warnings too)
node scripts/preflight-audit.mjs /path/to/your-app --platform ios,android --strict

# If installed via Homebrew, check Node & agent installation health:
zedev-skill doctor
```

#### Example Audit Output

```text
=== zedev-skill Pre-Flight Audit ===
Project:    /path/to/my-mobile-app
Platforms:  expo, ios, android, react-native
Frameworks: Expo, React Native
Summary:    3 BLOCKER | 2 WARNING | 1 POLISH

[BLOCKER] [ios-app-store] Info.plist permission 'NSCameraUsageDescription' has an empty or overly generic description ("App needs access") (ios/Info.plist:4)
   -> Fix: Write a clear, user-facing explanation of the exact feature that requires this permission (Apple Guideline 5.1.1).
[BLOCKER] [ios-app-store] Third-party social login detected without Sign in with Apple (Apple Guideline 4.8)
   -> Fix: Add Sign in with Apple as an equivalent login option alongside Google/Facebook/social login.
[BLOCKER] [google-play] <activity> with <intent-filter> is missing android:exported attribute (Android 12+ requirement) (android/app/src/main/AndroidManifest.xml:12)
   -> Fix: Explicitly declare android:exported="true" (for launchers/deep links) or android:exported="false" on <activity>.
[WARNING] [compliance] Account authentication detected, but no in-app Account Deletion flow was found in source
   -> Fix: Both Apple (Guideline 5.1.1(v)) and Google Play require an in-app Account Deletion option if users can create accounts.
```

#### Suppressing Paths & Rules (`.zedevignore`, `.zedevrc.json`, `zedev-ignore`)

Create a `.zedevignore` file in your project root (one path or wildcard pattern per line) to skip intentional demo/fixture files, `.zedevrc.json` to disable specific rules project-wide, or `// zedev-ignore: <RULE>` inline:

```gitignore
# .zedevignore — skip demo fixtures
src/demo/
*.fixture.ts
```

```json
// .zedevrc.json — disable specific rules
{ "disabledRules": ["Web Security"] }
```

---

## Repository Structure

```text
zedev-skill/
├── SKILL.md                        # Core router & execution rules (Agent Skills spec)
├── README.md                       # Documentation
├── CHANGELOG.md                    # Release history (Keep a Changelog)
├── CONTRIBUTING.md                 # Contribution guidelines & local verification
├── LICENSE                         # MIT License
├── .gitignore                      # Secret, OS, IDE & build artifact exclusions
├── install.sh                      # Multi-agent installer & uninstaller
├── assets/
│   └── banner.jpg                  # README hero & social preview graphic
├── bin/
│   └── zedev-skill                 # CLI entrypoint (installed via Homebrew)
├── .github/
│   └── workflows/
│       ├── ci.yml                  # Automated Node test & installer verification CI
│       └── release.yml             # Automated GitHub Release & Homebrew tap updater
├── references/
│   ├── prompt-refinement.md        # Intent decoding, smart defaults & rough-prompt expansion
│   ├── token-efficiency.md         # Low-token execution, batching & 0-token script-first rules
│   ├── orchestration.md            # Heavy-task subagent delegation, file ownership & review gate
│   ├── design/
│   │   ├── universal-taste.md      # Visual hierarchy, font/surface ladders, 5-sec craft audit
│   │   ├── component-recipes.md    # Concrete recipes for nav, hero, cards, tables, paywalls, modals
│   │   ├── ui-states-and-a11y.md   # 5 UI states, forms, responsiveness, WCAG accessibility
│   │   └── platform-ux.md          # iOS HIG, Material 3, Web & Desktop conventions
│   ├── engineering/
│   │   ├── code-craft.md           # Architecture, resilience, performance, testing
│   │   └── security-baseline.md    # Secrets, transport, storage, auth & binary hardening
│   └── audit/
│       ├── ios-app-store.md        # App Store Review Guidelines & rejection blockers
│       ├── google-play.md          # Google Play policy & technical requirements
│       ├── web-launch.md           # SEO, metadata, Core Web Vitals & security headers
│       ├── desktop-launch.md       # Electron/Tauri signing, notarization & security
│       ├── backend-launch.md       # Auth, rate limits, health checks & migrations
│       └── compliance-legal.md     # Account deletion, Privacy Policy, IAP, UGC & AI rules
├── scripts/
│   ├── detect-project.mjs          # Zero-dependency project/platform detector
│   ├── context-pack.mjs            # Zero-dependency compact repo map (~150-300 tokens)
│   ├── handoff.mjs                 # Zero-dependency git session handoff summary
│   ├── init-config.mjs             # Zero-dependency .zedevignore / .zedevrc.json initializer
│   ├── preflight-audit.mjs         # Zero-dependency static pre-flight scanner
│   └── audits/                     # Modular platform & security audit rules
└── tests/
    └── audit.test.mjs              # Zero-dependency node:test verification suite
```

---

## License

zedev-skill is available under the MIT license. See the [LICENSE](LICENSE) file for more info.

## Authors

[@eemirhanzeyrek](https://github.com/eemirhanzeyrek)
