# Subagent Orchestration & Parallel Execution Protocol

Use this protocol **only** for heavy, multi-module tasks where splitting work across focused subagents improves quality and speed without wasting tokens.

---

## 1. Complexity Triage (Strict Token Guard)

Before spawning any subagent, classify the task:

- **Light / Medium Task** (1–3 files, single screen/component, targeted bug fix, or quick audit):
  - **Do NOT spawn subagents.** Execute directly in the main agent to avoid multi-agent token overhead.
- **Heavy / Multi-Stream Task** (3+ independent features/screens, parallel Frontend + Backend + Tests, large cross-cutting refactor, or deep codebase investigation + implementation):
  - **Enter Orchestration Mode** as the **Main Agent (Orchestrator & Integrator)**.

---

## 2. Plan, Shared Contracts & Disjoint File Ownership

Before delegating, the main agent must:
1. **Define shared contracts first**: Agree on core data models, TypeScript/API interfaces, route names, and design tokens so subagents build compatible pieces.
2. **Share a concise 3–4 line delegation plan** with the user (who owns what, and that the main agent will integrate and verify at the end).
3. **Enforce strict disjoint file ownership**:
   - Assign **2–4** focused subagents maximum.
   - Give every subagent an explicit, non-overlapping directory/file boundary (e.g., Worker A → `src/features/paywall/*`, Worker B → `src/features/settings/*`, Worker C → `tests/*`).
   - Reserve shared wiring files (`App.tsx`, root router, `package.json`, `Info.plist`, `AndroidManifest.xml`) exclusively for the **main agent** during integration.

---

## 3. Role-Scoped Minimal Context (Low-Token Workers)

Give each subagent a crisp brief containing: **exact goal, owned file paths, shared contract, and definition of done**. Instruct each worker to load **only** its role's reference files:

- **UI / Design Worker**: `references/design/universal-taste.md`, `references/design/component-recipes.md`, `references/design/ui-states-and-a11y.md`
- **Logic / API / Security Worker**: `references/engineering/code-craft.md`, `references/engineering/security-baseline.md`
- **Audit / Verification Worker**: Run `scripts/preflight-audit.mjs --compact` + relevant `references/audit/*.md`

---

## 4. Integration, Verification & Review Gate

When subagents report completion, the main agent must **never** accept outputs blindly:

1. **Review & Wire**: Inspect changed files for contract alignment, visual consistency, and missing edge cases; wire routes, navigation, and shared entrypoints.
2. **Verify Deterministically**: Run the project's typechecker, linter, build, relevant tests, and `node <skill-dir>/scripts/preflight-audit.mjs [project-root] --compact`.
3. **Bounded Revision (Max 1 Round)**:
   - Fix minor integration or formatting issues directly in the main agent.
   - If a worker left a major defect, send **at most 1** focused revision request with exact error output (never enter infinite retry loops).
4. **Unified Summary**: Deliver a single concise summary of what was built, verified, and any manual next steps.

---

## 5. Graceful Fallback (Cross-Agent Compatibility)

This protocol is tool-agnostic across **Claude Code**, **Codex**, **Antigravity**, and **GitHub Copilot**:
- If the active agent environment supports spawning subagents, delegate independent streams in parallel.
- If the active environment does **not** support subagents, execute the exact same modular plan sequentially in clean, isolated phases—keeping the same contract-first discipline and final verification gate.
