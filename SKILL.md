---
name: zedev-skill
description: Full-lifecycle product craft skill for design, engineering, and pre-release store/web launch auditing. Automatically refines brief or rough user prompts with smart defaults and turns them into production-grade UI/UX, clean code, and rejection-free Apple App Store, Google Play, and web launches across mobile (iOS, Android, React Native, Expo, Flutter), web, desktop, and backend apps.
---

# zedev-skill — Design, Build & Ship Without Rejections

`zedev-skill` is a universal product craft and release-readiness skill. It elevates AI coding agents from generating generic output to shipping production-grade software that looks intentional, behaves reliably, and passes Apple App Store, Google Play, and web launch reviews on the first try.

---

## Step 0: Refine Rough Prompts & Apply Smart Defaults

If the user's request is brief, casual, non-technical, or underspecified (e.g., *"add a paywall"*, *"make a clean dashboard"*, *"fix my settings page"*), read `references/prompt-refinement.md` first:
- Silently expand the request into a complete product, UI state, security, and store-compliance brief using high-craft smart defaults.
- Ask **at most 2–3 short questions** only when a genuine business/product blocker cannot be inferred; otherwise state your key assumptions briefly and proceed.

---

## Step 1: Identify the Mode & Detect the Project

Determine which mode(s) the user's request requires. Multiple modes can be combined when building end-to-end.

1. **Design Mode (Taste & UX)** — Triggered when creating, styling, reviewing, or improving interfaces, layouts, design systems, animations, or user flows.
2. **Engineering Mode (Craft & Security)** — Triggered when writing, refactoring, architecting, debugging, or optimizing application code, APIs, state, or data flows.
3. **Pre-Flight Audit Mode (Ship & Store Review)** — Triggered when preparing an app for App Store, Google Play, or web launch, checking for missing requirements, scanning for rejection risks, or fixing audit findings.

When working inside an existing codebase, detect the project stack first:

```bash
node <skill-dir>/scripts/detect-project.mjs [project-root]
```

Use the detected platforms (`ios`, `android`, `react-native`, `expo`, `flutter`, `web`, `backend`, `desktop`) to load **only** the relevant reference modules below. Do not load unrelated platform files.

**Heavy / Multi-Module Tasks**: If the request spans 3+ independent modules/screens or parallel streams (e.g., Frontend + Backend + Tests + Audit), read `references/orchestration.md` to plan, delegate to 2–4 role-scoped subagents with disjoint file ownership (or fall back to clean sequential phases if subagents aren't available), and verify/integrate all outputs in the main agent. For light/medium tasks, work directly in one agent to save tokens.

---

## Step 2: Load Only the Relevant Modules (Progressive Disclosure)

### Mode 1: Design (Taste & UX)
Read these before designing or modifying UI:
- Universal visual craft, typography/color ladders & anti-cliché rules: `references/design/universal-taste.md`
- Concrete component composition recipes (nav, hero, cards, tables, paywalls, modals): `references/design/component-recipes.md`
- Complete UI states, responsiveness & accessibility: `references/design/ui-states-and-a11y.md`
- Platform-native UX conventions (iOS HIG, Material 3, Web): `references/design/platform-ux.md`

### Mode 2: Engineering (Craft & Security)
Read these before writing or refactoring production code:
- Architecture, resilience, performance & code quality: `references/engineering/code-craft.md`
- Security, secrets, auth & data protection baseline: `references/engineering/security-baseline.md`

### Mode 3: Pre-Flight Audit (App Store, Google Play & Web Launch)
Run the automated scanner first (0 LLM tokens) to get deterministic, file-level findings:

```bash
node <skill-dir>/scripts/preflight-audit.mjs [project-root] --compact
# Formats: default (with fixes), --markdown, --json, --sarif | Filters: --platform ios,android | CI: --strict
```

Then read only the checklists matching the detected platform(s):
- Apple App Store Review Guidelines & rejection blockers: `references/audit/ios-app-store.md`
- Google Play policies & technical requirements: `references/audit/google-play.md`
- Web / SaaS production launch checklist (SEO, CWV, headers): `references/audit/web-launch.md`
- Desktop (Electron / Tauri) notarization, signing & security checklist: `references/audit/desktop-launch.md`
- Backend / API production launch checklist (auth, rate limits, health, migrations): `references/audit/backend-launch.md`
- Cross-platform legal, privacy, IAP & account deletion compliance: `references/audit/compliance-legal.md`

---

## Step 3: Execution Rules

### In Design Mode
- Establish a clear visual hierarchy, deliberate typography scale, disciplined spacing grid (4/8px), and restrained color palette before writing markup or styles.
- Avoid generic "AI template" aesthetics (gratuitous purple-blue gradients, neon glow cards, overcrowded bento grids, low-contrast text, placeholder copy).
- Implement **all** real UI states: default, loading (skeleton/progress), empty, error (with recovery action), and offline where applicable.
- Respect platform conventions: safe areas, dynamic type / font scaling, minimum touch targets (44pt iOS / 48dp Android), keyboard avoidance, and dark/light mode parity.
- When browser or preview tools are available, verify the rendered UI across mobile (`375px`) and desktop viewports in both light and dark modes to confirm zero overflow, clipped text, or contrast regressions.

### In Engineering Mode
- Keep modules cohesive, small, and easy to delete or replace. Avoid speculative abstractions.
- Handle failures explicitly at boundaries (network, storage, permissions, external APIs); never swallow errors silently.
- Never hardcode secrets, API keys, private tokens, or insecure `http://` endpoints.
- Optimize for perceived performance first: avoid blocking the main thread, paginate lists, clean up listeners/timers, and memoize only where measured or structurally necessary.
- **Done Gate**: Before declaring work complete, run the project's type-checker, linter, build, and relevant tests (plus `scripts/preflight-audit.mjs --compact` when touching release-sensitive code) and verify zero regressions.

### In Pre-Flight Audit Mode
1. **Scan deterministically** using `scripts/preflight-audit.mjs` and inspect the actual project manifests, configs, and source files.
2. **Cross-check** against the loaded `references/audit/*.md` guidelines (especially runtime behaviors the static script cannot verify, such as demo login credentials, account deletion flow, Restore Purchases, and paywall disclosures).
3. **Report findings** grouped strictly by severity:
   - `BLOCKER` — Guaranteed or high-probability store rejection, crash, or security leak. Must be fixed before submission.
   - `WARNING` — Policy risk, missing metadata, degraded UX, or technical debt that may trigger manual review delays.
   - `POLISH` — High-impact craft improvements (accessibility, performance, store metadata, visual polish).
4. **Propose & apply fixes**: For every finding, provide the exact file path, reason, and concrete fix. When the user asks to fix issues (or in an end-to-end audit-and-fix request), fix `BLOCKER` items first, then `WARNING`, re-run `scripts/preflight-audit.mjs` to verify zero remaining blockers, and summarize what was resolved vs. what requires manual portal action (e.g., App Store Connect / Play Console forms).

---

## Non-Negotiable Principles

- **Never fabricate compliance**: If a privacy policy URL, legal document, signing key, or store console setting does not exist, flag it clearly as a required user action instead of inventing fake URLs or dummy keys.
- **Zero placeholder shipping**: Flag and eliminate `Lorem ipsum`, `TODO` in user-facing strings, broken asset links, hardcoded test credentials, and debug flags left enabled in release configs.
- **Evidence-based auditing**: Every audit finding must cite a specific file, config key, or verified absence—never vague generic advice.
- **Token economy**: Load only the reference file(s) required for the active task, batch independent searches/reads/edits in one turn, avoid re-reading unchanged files, prefer local scripts (`context-pack.mjs`, `handoff.mjs`, `preflight-audit.mjs --compact`) over scanning whole repos via LLM context, route simple tasks to lighter models, and keep replies concise without pasting full unchanged files. For strict low-token sessions, follow `references/token-efficiency.md`.
