#!/usr/bin/env node
/**
 * zedev-skill — Zero-Token Compact Repo Map (context-pack)
 * Generates a dense ~150-300 token project overview so AI agents avoid reading
 * dozens of files just to understand structure, stack, and key entry points.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProject, safeReadJson } from "./detect-project.mjs";
import { SKIP_DIRS } from "./audits/common.mjs";

const ENTRY_POINT_RE =
  /^(index|main|app|layout|page|route|server|client|middleware|App|MainActivity|AppDelegate)\.(js|jsx|ts|tsx|mjs|cjs|swift|kt|java|dart|py|go|rs)$/i;

const KEY_DIR_RE =
  /^(app|pages|routes|screens|views|components|api|controllers|services|lib|src|scripts|packages|apps)$/i;

function buildTree(dir, root, depth = 0, maxDepth = 3, maxEntries = 60, state = { count: 0, truncated: false }) {
  if (depth > maxDepth || state.truncated) return [];
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }

  entries.sort((a, b) => {
    if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  const lines = [];
  for (const entry of entries) {
    if (entry.name.startsWith(".") && entry.name !== ".github") continue;
    if (SKIP_DIRS.has(entry.name)) continue;
    if (state.count >= maxEntries) {
      state.truncated = true;
      break;
    }

    const full = path.join(dir, entry.name);
    const indent = "  ".repeat(depth);
    state.count++;

    if (entry.isDirectory()) {
      lines.push(`${indent}${entry.name}/`);
      const nextMaxDepth = depth === 0 && KEY_DIR_RE.test(entry.name) ? maxDepth : Math.min(maxDepth, 2);
      lines.push(...buildTree(full, root, depth + 1, nextMaxDepth, maxEntries, state));
    } else if (entry.isFile()) {
      lines.push(`${indent}${entry.name}`);
    }
  }
  return lines;
}

function collectEntryPoints(dir, root, collector = [], maxItems = 25) {
  if (collector.length >= maxItems) return collector;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return collector;
  }
  for (const entry of entries) {
    if (collector.length >= maxItems) break;
    if (entry.name.startsWith(".") || SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectEntryPoints(full, root, collector, maxItems);
    } else if (entry.isFile() && ENTRY_POINT_RE.test(entry.name)) {
      const relPath = path.relative(root, full).split(path.sep).join("/");
      collector.push(relPath);
    }
  }
  return collector;
}

export function generateContextPack(rootDir = process.cwd(), options = {}) {
  const maxDepth = options.maxDepth ?? 3;
  const maxEntries = options.maxEntries ?? 60;
  const detection = detectProject(rootDir);
  const root = detection.root;

  const pkg = safeReadJson(path.join(root, "package.json"));
  const scripts = pkg?.scripts ? Object.keys(pkg.scripts).slice(0, 12) : [];
  const deps = [
    ...Object.keys(pkg?.dependencies || {}),
    ...Object.keys(pkg?.devDependencies || {}),
  ];

  const keyDeps = deps
    .filter((d) =>
      /^(react|react-native|expo|next|vue|nuxt|svelte|astro|express|fastify|hono|nestjs|prisma|drizzle|supabase|firebase|tailwind|zod|typescript|vitest|jest)/i.test(
        d
      )
    )
    .slice(0, 12);

  const treeState = { count: 0, truncated: false };
  const treeLines = buildTree(root, root, 0, maxDepth, maxEntries, treeState);
  const entryPoints = collectEntryPoints(root, root, [], 20);

  return {
    root,
    platforms: detection.platforms,
    frameworks: detection.frameworks,
    packageName: pkg?.name || path.basename(root),
    scripts,
    keyDeps,
    entryPoints,
    tree: treeLines,
    treeTruncated: treeState.truncated,
  };
}

export function formatContextPack(pack) {
  const lines = [
    `PROJECT: ${pack.packageName}`,
    `PLATFORMS: ${pack.platforms.join(", ") || "none"}`,
    `FRAMEWORKS: ${pack.frameworks.join(", ") || "none"}`,
  ];

  if (pack.scripts.length) {
    lines.push(`SCRIPTS: ${pack.scripts.join(", ")}`);
  }
  if (pack.keyDeps.length) {
    lines.push(`KEY_DEPS: ${pack.keyDeps.join(", ")}`);
  }
  if (pack.entryPoints.length) {
    lines.push(`ENTRY_POINTS: ${pack.entryPoints.join(", ")}`);
  }
  if (pack.tree.length) {
    lines.push("TREE:");
    lines.push(...pack.tree);
    if (pack.treeTruncated) lines.push("... (truncated)");
  }
  return lines.join("\n");
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes("--json");
  const targetDir = args.find((a) => !a.startsWith("-")) || process.cwd();
  const pack = generateContextPack(targetDir);
  if (jsonFlag) {
    console.log(JSON.stringify(pack, null, 2));
  } else {
    console.log(formatContextPack(pack));
  }
}
