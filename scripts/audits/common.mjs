import fs from "node:fs";
import path from "node:path";

export const SKIP_DIRS = new Set([
  "node_modules",
  ".git",
  "Pods",
  "build",
  "dist",
  "out",
  ".next",
  ".nuxt",
  ".turbo",
  ".gradle",
  ".dart_tool",
  "DerivedData",
  "coverage",
  "vendor",
  ".venv",
  "venv",
  "__pycache__",
]);

export const SOURCE_EXTS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".swift",
  ".m",
  ".mm",
  ".kt",
  ".java",
  ".dart",
  ".vue",
  ".svelte",
  ".astro",
  ".html",
  ".xml",
  ".xib",
  ".storyboard",
  ".py",
  ".rb",
  ".go",
  ".rs",
]);

export const MAX_FILE_BYTES = 512 * 1024; // 512 KB per source file

export function loadPatternsFile(filePath) {
  if (!fs.existsSync(filePath)) return [];
  try {
    return fs
      .readFileSync(filePath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#") && !line.startsWith("!"));
  } catch {
    return [];
  }
}

export function loadIgnorePatterns(root) {
  return loadPatternsFile(path.join(root, ".zedevignore"));
}

export function isIgnored(relPath, patterns) {
  if (!patterns.length) return false;
  const normalized = relPath.split(path.sep).join("/");
  const base = path.basename(normalized);
  for (const pat of patterns) {
    const clean = pat.replace(/^\/+/, "").replace(/\/+$/, "");
    if (!clean) continue;
    if (normalized === clean || base === clean || normalized.startsWith(`${clean}/`)) return true;
    if (clean.includes("*")) {
      const escaped = clean.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
      if (new RegExp(`^${escaped}$`).test(normalized) || new RegExp(`^${escaped}$`).test(base)) {
        return true;
      }
    }
  }
  return false;
}

export function walkFiles(dir, root, ignorePatterns, collector = []) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return collector;
  }
  for (const entry of entries) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    const relPath = path.relative(root, full);
    if (isIgnored(relPath, ignorePatterns)) continue;
    if (entry.isDirectory()) {
      walkFiles(full, root, ignorePatterns, collector);
    } else if (entry.isFile()) {
      collector.push(full);
    }
  }
  return collector;
}

export function rel(root, filePath) {
  return path.relative(root, filePath) || filePath;
}

export function readTextSafe(filePath) {
  try {
    const stat = fs.statSync(filePath);
    if (stat.size > MAX_FILE_BYTES) return null;
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

export function findLineNumber(content, index) {
  return content.slice(0, index).split("\n").length;
}

export function loadConfig(root) {
  const cfgPath = path.join(root, ".zedevrc.json");
  if (!fs.existsSync(cfgPath)) return { disabledRules: new Set() };
  try {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, "utf8"));
    const disabled = Array.isArray(parsed?.disabledRules)
      ? parsed.disabledRules.map((r) => String(r).trim().toLowerCase()).filter(Boolean)
      : [];
    return { disabledRules: new Set(disabled) };
  } catch {
    return { disabledRules: new Set() };
  }
}

export function isLineSuppressed(content, lineNumber, rule) {
  if (!content || !lineNumber || lineNumber < 1) return false;
  const lines = content.split(/\r?\n/);
  const candidates = [lines[lineNumber - 1]];
  if (lineNumber > 1) candidates.push(lines[lineNumber - 2]);

  for (const lineText of candidates) {
    if (!lineText) continue;
    const match = /zedev-ignore(?:\s*:\s*([^*\r\n]+))?/i.exec(lineText);
    if (!match) continue;
    const rawRules = match[1] ? match[1].replace(/-->$/, "").trim() : "";
    if (!rawRules) return true;
    if (!rule) continue;
    const allowed = rawRules
      .split(",")
      .map((r) => r.trim().toLowerCase())
      .filter(Boolean);
    if (allowed.includes(rule.toLowerCase())) return true;
  }
  return false;
}

/**
 * Zero-dependency PNG binary header check for alpha channel (colorType 4 or 6).
 * Apple App Store Connect auto-rejects 1024x1024 AppIcons with alpha (ITMS-90717).
 */
export function hasPngAlpha(filePath) {
  try {
    const fd = fs.openSync(filePath, "r");
    const buf = Buffer.alloc(26);
    const bytesRead = fs.readSync(fd, buf, 0, 26, 0);
    fs.closeSync(fd);
    if (bytesRead < 26) return false;
    // PNG signature: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] !== 0x89 ||
      buf[1] !== 0x50 ||
      buf[2] !== 0x4e ||
      buf[3] !== 0x47 ||
      buf[4] !== 0x0d ||
      buf[5] !== 0x0a ||
      buf[6] !== 0x1a ||
      buf[7] !== 0x0a
    ) {
      return false;
    }
    const colorType = buf[25];
    return colorType === 4 || colorType === 6;
  } catch {
    return false;
  }
}
