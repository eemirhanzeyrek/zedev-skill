# Token Economy & Low-Cost Execution Protocol

AI coding agents re-send conversation history on every turn, and reading large files or verbose logs burns context rapidly. Follow these rules to keep quality maximum while minimizing token usage.

---

## 1. Script-First Over LLM Scanning (0-Token Static Analysis)

- Never ask the LLM to open and read 30–100 files just to check for secrets, `Info.plist` keys, `AndroidManifest.xml` flags, or web meta tags.
- Always run the local zero-dependency scripts first:
  ```bash
  node <skill-dir>/scripts/detect-project.mjs [project-root]
  node <skill-dir>/scripts/preflight-audit.mjs [project-root] --compact
  ```
- Only open the specific files and line ranges flagged by the scanner.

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

## 5. Long-Session Context Hygiene

- If a conversation grows very long across unrelated features, proactively offer a crisp **5-bullet handoff summary** (current state, key files, remaining tasks) so the user can compact or start a fresh low-token session without losing momentum.
