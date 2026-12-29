#!/usr/bin/env node
/**
 * zedev-skill — Zero-Token Session Handoff Summary
 * Outputs a crisp git-based snapshot so users can compact or start a fresh
 * AI chat session without paying to re-send long conversation history.
 */

import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runAudit } from "./preflight-audit.mjs";

function runGit(root, args) {
  try {
    return execFileSync("git", args, {
      cwd: root,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "";
  }
}

export function generateHandoff(rootDir = process.cwd(), options = {}) {
  const root = path.resolve(rootDir);
  const note = options.note || null;
  const auditSummary = options.includeAudit ? runAudit(root).summary : null;
  const branch = runGit(root, ["rev-parse", "--abbrev-ref", "HEAD"]);
  const isGit = Boolean(branch);

  if (!isGit) {
    return {
      root,
      isGit: false,
      branch: null,
      status: [],
      diffStat: "",
      recentCommits: [],
      note,
      auditSummary,
    };
  }

  const statusRaw = runGit(root, ["status", "--short"]);
  const status = statusRaw ? statusRaw.split(/\r?\n/).slice(0, 20) : [];
  const diffStat = runGit(root, ["diff", "--stat"]);
  const commitsRaw = runGit(root, ["log", "-n", "5", "--oneline"]);
  const recentCommits = commitsRaw ? commitsRaw.split(/\r?\n/) : [];

  return {
    root,
    isGit: true,
    branch,
    status,
    diffStat,
    recentCommits,
    note,
    auditSummary,
  };
}

export function formatHandoff(info) {
  const extras = [];
  if (info.note) extras.push(`- Note: ${info.note}`);
  if (info.auditSummary) {
    extras.push(
      `- Audit: ${info.auditSummary.blockers} BLOCKER · ${info.auditSummary.warnings} WARNING · ${info.auditSummary.polish} POLISH`
    );
  }

  if (!info.isGit) {
    return [
      `HANDOFF (${path.basename(info.root)})`,
      ...extras,
      "Git repository not detected. Summarize your goal, edited files, and next step in 3 bullets.",
    ].join("\n");
  }

  const lines = [
    `# Session Handoff — ${path.basename(info.root)}`,
    `- Branch: ${info.branch}`,
    `- Modified/Untracked: ${info.status.length === 0 ? "clean" : info.status.length}`,
    ...extras,
  ];

  if (info.status.length) {
    lines.push("", "## Working Tree");
    for (const s of info.status) lines.push(`- \`${s}\``);
  }

  if (info.diffStat) {
    lines.push("", "## Diff Stat", "```text", info.diffStat, "```");
  }

  if (info.recentCommits.length) {
    lines.push("", "## Recent Commits");
    for (const c of info.recentCommits) lines.push(`- ${c}`);
  }

  lines.push(
    "",
    "## Next Session Prompt",
    "Continue from the branch and working tree state above. Only open the files listed in Working Tree / needed for the next task."
  );

  return lines.join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes("--json");
  const auditFlag = args.includes("--audit");
  let note = null;
  let targetDir = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--note" && args[i + 1]) {
      note = args[++i];
    } else if (a.startsWith("--note=")) {
      note = a.slice("--note=".length);
    } else if (!a.startsWith("-") && !targetDir) {
      targetDir = a;
    }
  }
  const info = generateHandoff(targetDir || process.cwd(), { note, includeAudit: auditFlag });
  if (jsonFlag) {
    console.log(JSON.stringify(info, null, 2));
  } else {
    console.log(formatHandoff(info));
  }
}
