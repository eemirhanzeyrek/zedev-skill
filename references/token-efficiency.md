# Token Economy & Low-Cost Execution Protocol

AI coding agents re-send conversation history on every turn, and reading large files or verbose logs burns context rapidly. Follow these rules to keep quality maximum while minimizing token usage.

---

## 1. Script-First Over LLM Scanning (0-Token Static Analysis)

- Never ask the LLM to open and read 30–100 files just to check for secrets, `Info.plist` keys, `AndroidManifest.xml` flags, or web meta tags.
- Always run the local zero-dependency scripts first:
  ```bash
  node <skill-dir>/scripts/detect-project.mjs [project-root]
  node <skill-dir>/scripts/context-pack.mjs [project-root]
  node <skill-dir>/scripts/preflight-audit.mjs [project-root] --compact
  ```
- Run `context-pack.mjs` once at the start of an unfamiliar repo instead of reading 15–20 files just to learn the folder structure and entry points (~150–300 tokens).
- Only open the specific files and line ranges flagged by the scanner or repo map.

---

## 2. Progressive Loading & Targeted Reads

- **Load only what this task needs**: Do not read `references/audit/*.md` during a pure CSS tweak, and do not read `references/design/component-recipes.md` during a backend bug fix.
- **Search before reading**: Use `grep` / symbol search to locate the exact file and line range before opening large files (>300 lines).
- **Never re-read unchanged files**: Rely on what is already in context instead of reading the same file multiple times in one session.

---

## 3. Minimize Turns via Parallel Batching

- Every extra turn re-sends the entire conversation history.
- Batch all independent searches, file reads, and edits into a **single turn** whenever possible.
- Chain dependent shell checks (`lint && typecheck && test`) in one command rather than 4 sequential tool calls.

---

## 4. Keep Outputs & Logs Lean

- **Never paste full files in chat**: Apply targeted file edits directly and summarize only what changed (with file links).
- **Filter noisy command output**: Avoid dumping hundreds of lines of passing tests or verbose install logs into context—capture only errors, exit codes, and summary counts.
- **Skip filler prose**: Avoid repetitive introductions, restating the user's prompt verbatim, or re-explaining unchanged code.

---

## 5. Model & Effort Routing (Protect 5-Hour & Weekly Quotas)

- Match model weight to task complexity—do not spend heavy/reasoning quota on routine work:
  - **Light / fast model (low effort):** file search, repo summaries, small CSS/copy edits, boilerplate, running tests, formatting.
  - **Primary / strong model (medium–high effort):** architecture, tricky bugs, auth/security, payments/IAP, multi-file refactors.
- When delegating to subagents, assign read-only research/search workers to a lighter model.

---

## 6. Long-Session Context Hygiene (Zero-Token Handoff)

- Every new turn re-sends prior history—late-session messages can cost **5–10×** more quota than early ones.
- After completing an unrelated feature or when the thread gets long, run:
  ```bash
  node <skill-dir>/scripts/handoff.mjs [project-root]
  ```
  and proactively suggest compacting or starting a fresh session with that crisp snapshot so the user stretches their 5-hour and weekly quota without losing momentum.
- Prefer **diff-only inspection** (`git diff --stat`, targeted `git diff <file>`) and trim noisy command outputs (`| tail -n 30`) so passing test/install logs do not bloat context.
