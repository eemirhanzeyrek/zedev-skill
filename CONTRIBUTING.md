# Contributing to zedev-skill

Thank you for your interest in improving `zedev-skill`! Contributions—bug fixes, new store/web audit checks, design & engineering refinements, and documentation improvements—are always welcome.

---

## Core Design Principles

Before making changes, please keep these project principles in mind:

1. **Zero external dependencies**: All scripts in `scripts/` and tests in `tests/` must run on plain **Node.js 18+** (ESM) and standard Bash with no `npm install` required.
2. **Progressive disclosure & token economy**: Keep `SKILL.md` concise (~100 lines). Put detailed domain guidance into focused modules under `references/` so agents only load what a task requires.
3. **Cross-agent compatibility**: Never hardcode rules or commands that only work in a single AI coding agent. Everything must work cleanly across **Codex**, **Claude Code**, **Antigravity**, and **GitHub Copilot**.
4. **High signal, low noise**: Every static check in `scripts/preflight-audit.mjs` should target real production or store-rejection risks with minimal false positives.

---

## Local Development & Verification

Clone and verify your changes locally before opening a pull request:

```bash
git clone https://github.com/eemirhanzeyrek/zedev-skill.git
cd zedev-skill

# 1. Syntax checks
node --check scripts/detect-project.mjs
node --check scripts/preflight-audit.mjs
bash -n install.sh
bash -n bin/zedev-skill

# 2. Run the zero-dependency test suite
node --test tests/audit.test.mjs

# 3. Test install & uninstall flow in a temporary directory
TMP_DIR="$(mktemp -d)"
./install.sh --project "$TMP_DIR" all
./install.sh --uninstall --project "$TMP_DIR" all
rm -rf "$TMP_DIR"
```

---

## Adding or Updating Audit Checks

When adding a new check to `scripts/preflight-audit.mjs`:

1. Choose the appropriate severity:
   - `BLOCKER` — Guaranteed or high-probability store rejection, crash, or security leak.
   - `WARNING` — Policy risk, missing metadata, or degraded UX.
   - `POLISH` — High-impact craft or discoverability improvement.
2. Include a clear, actionable `fix` message and cite the exact `file` (and `line` where applicable).
3. Add a focused test case in `tests/audit.test.mjs` covering both the failing case and a clean/ignored case.

---

## Pull Request Process

1. Fork the repository and create a descriptive branch (`feat/...`, `fix/...`, `docs/...`).
2. Keep commits focused and follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`).
3. Update `README.md` if you add new flags, commands, or files, and add a short entry under `## [Unreleased]` in `CHANGELOG.md` for user-facing changes.
4. Open a pull request explaining **what** changed and **why**, and ensure all GitHub Actions CI checks pass.

---

## Reporting Issues

When reporting a false positive or missed store-rejection check, please include:
- Target platform/framework (e.g., Expo, Native iOS, Next.js, Flutter)
- Minimal reproduction snippet or file structure
- Actual vs. expected audit output
