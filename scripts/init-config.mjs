#!/usr/bin/env node
/**
 * zedev-skill — Project Configuration Initializer (zedev-skill init)
 * Creates clean .zedevignore and .zedevrc.json templates tailored to the repo.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProject } from "./detect-project.mjs";

export function initProjectConfig(rootDir = process.cwd(), options = {}) {
  const force = Boolean(options.force);
  const detection = detectProject(rootDir);
  const root = detection.root;
  const created = [];
  const skipped = [];

  const ignorePath = path.join(root, ".zedevignore");
  if (!fs.existsSync(ignorePath) || force) {
    const lines = [
      "# zedev-skill — ignored paths for preflight-audit",
      "# Detected platforms: " + (detection.platforms.join(", ") || "none"),
      "*.fixture.*",
      "docs/examples/",
      "",
    ];
    fs.writeFileSync(ignorePath, lines.join("\n"), "utf8");
    created.push(".zedevignore");
  } else {
    skipped.push(".zedevignore");
  }

  const rcPath = path.join(root, ".zedevrc.json");
  if (!fs.existsSync(rcPath) || force) {
    const rc = { disabledRules: [] };
    fs.writeFileSync(rcPath, JSON.stringify(rc, null, 2) + "\n", "utf8");
    created.push(".zedevrc.json");
  } else {
    skipped.push(".zedevrc.json");
  }

  return { root, platforms: detection.platforms, created, skipped };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const force = args.includes("--force");
  const targetDir = args.find((a) => !a.startsWith("-")) || process.cwd();
  const result = initProjectConfig(targetDir, { force });

  console.log(`zedev-skill init (${result.root})`);
  console.log(`Platforms: ${result.platforms.join(", ") || "none detected"}`);
  if (result.created.length) {
    console.log(`Created:   ${result.created.join(", ")}`);
  }
  if (result.skipped.length) {
    console.log(`Skipped:   ${result.skipped.join(", ")} (already exists; use --force to overwrite)`);
  }
}
