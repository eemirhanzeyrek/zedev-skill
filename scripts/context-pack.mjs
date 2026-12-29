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

function parseNonJsManifest(root) {
  // Flutter: pubspec.yaml
  const pubspecPath = path.join(root, "pubspec.yaml");
  if (fs.existsSync(pubspecPath)) {
    const content = fs.readFileSync(pubspecPath, "utf8");
    const nameMatch = content.match(/^name:\s*([^\s#]+)/m);
    const deps = [];
    const depBlock = content.match(/^dependencies:\s*\n((?:[ \t]+.*\n?)*)/m);
    if (depBlock) {
      for (const line of depBlock[1].split(/\r?\n/)) {
        const m = line.match(/^  ([a-zA-Z0-9_]+)\s*:/);
        if (m && m[1] !== "flutter" && m[1] !== "sdk") deps.push(m[1]);
        if (deps.length >= 12) break;
      }
    }
    return { name: nameMatch?.[1] || null, deps };
  }

  // Rust: Cargo.toml
  const cargoPath = path.join(root, "Cargo.toml");
  if (fs.existsSync(cargoPath)) {
    const content = fs.readFileSync(cargoPath, "utf8");
    const pkgBlock = content.match(/\[package\]([\s\S]*?)(?:\n\[|$)/);
    const nameMatch = pkgBlock?.[1].match(/^name\s*=\s*"([^"]+)"/m);
    const deps = [];
    const depBlock = content.match(/\[dependencies\]([\s\S]*?)(?:\n\[|$)/);
    if (depBlock) {
      for (const line of depBlock[1].split(/\r?\n/)) {
        const m = line.match(/^([a-zA-Z0-9_-]+)\s*=/);
        if (m) deps.push(m[1]);
        if (deps.length >= 12) break;
      }
    }
    return { name: nameMatch?.[1] || null, deps };
  }

  // Python: pyproject.toml
  const pyPath = path.join(root, "pyproject.toml");
  if (fs.existsSync(pyPath)) {
    const content = fs.readFileSync(pyPath, "utf8");
    const nameMatch = content.match(/^name\s*=\s*["']([^"']+)["']/m);
    const deps = [];
    const depArr = content.match(/^dependencies\s*=\s*\[([\s\S]*?)\]/m);
    if (depArr) {
      const itemRe = /["']([a-zA-Z0-9_.-]+)/g;
      let m;
      while ((m = itemRe.exec(depArr[1])) !== null && deps.length < 12) {
        deps.push(m[1]);
      }
    }
    return { name: nameMatch?.[1] || null, deps };
  }

  // Go: go.mod
  const goPath = path.join(root, "go.mod");
  if (fs.existsSync(goPath)) {
    const content = fs.readFileSync(goPath, "utf8");
    const modMatch = content.match(/^module\s+(\S+)/m);
    const deps = [];
    const reqBlock = content.match(/^require\s*\(([\s\S]*?)\)/m);
    if (reqBlock) {
      for (const line of reqBlock[1].split(/\r?\n/)) {
        const m = line.trim().match(/^([^\s/]+(?:\/[^\s]+)?)\s+v/);
        if (m) deps.push(m[1]);
        if (deps.length >= 12) break;
      }
    }
    return { name: modMatch?.[1] || null, deps };
  }

  return { name: null, deps: [] };
}

export function generateContextPack(rootDir = process.cwd(), options = {}) {
  const maxDepth = options.maxDepth ?? 3;
  const maxEntries = options.maxEntries ?? 60;
  const detection = detectProject(rootDir);
  const root = detection.root;

  const pkg = safeReadJson(path.join(root, "package.json"));
  const fallback = !pkg ? parseNonJsManifest(root) : { name: null, deps: [] };
  const scripts = pkg?.scripts ? Object.keys(pkg.scripts).slice(0, 12) : [];
  const deps = [
    ...Object.keys(pkg?.dependencies || {}),
    ...Object.keys(pkg?.devDependencies || {}),
  ];

  const keyDeps = pkg
    ? deps
        .filter((d) =>
          /^(react|react-native|expo|next|vue|nuxt|svelte|astro|express|fastify|hono|nestjs|prisma|drizzle|supabase|firebase|tailwind|zod|typescript|vitest|jest)/i.test(
            d
          )
        )
        .slice(0, 12)
    : fallback.deps;

  const treeState = { count: 0, truncated: false };
  const treeLines = buildTree(root, root, 0, maxDepth, maxEntries, treeState);
  const entryPoints = collectEntryPoints(root, root, [], 20);

  return {
    root,
    platforms: detection.platforms,
    frameworks: detection.frameworks,
    packageName: pkg?.name || fallback.name || path.basename(root),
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
  let maxDepth = 3;
  let maxEntries = 60;
  let targetDir = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--max-depth" && args[i + 1]) {
      maxDepth = parseInt(args[++i], 10) || 3;
    } else if (a.startsWith("--max-depth=")) {
      maxDepth = parseInt(a.slice("--max-depth=".length), 10) || 3;
    } else if (a === "--max-entries" && args[i + 1]) {
      maxEntries = parseInt(args[++i], 10) || 60;
    } else if (a.startsWith("--max-entries=")) {
      maxEntries = parseInt(a.slice("--max-entries=".length), 10) || 60;
    } else if (!a.startsWith("-") && !targetDir) {
      targetDir = a;
    }
  }
  const pack = generateContextPack(targetDir || process.cwd(), { maxDepth, maxEntries });
  if (jsonFlag) {
    console.log(JSON.stringify(pack, null, 2));
  } else {
    console.log(formatContextPack(pack));
  }
}
