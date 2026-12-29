import path from "node:path";
import { safeReadJson } from "../detect-project.mjs";
import { findLineNumber, readTextSafe, rel } from "./common.mjs";

const JS_EXTS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"]);

export function auditDesktop(ctx) {
  const { root, files, checkPlatform, add } = ctx;
  if (!checkPlatform("desktop")) return;

  // Electron BrowserWindow security baseline checks
  const electronRules = [
    {
      regex: /\bnodeIntegration\s*:\s*true\b/,
      severity: "BLOCKER",
      message: "Electron nodeIntegration: true exposes Node.js APIs directly to renderer content",
      fix: "Set nodeIntegration: false and expose only strictly validated APIs through a preload contextBridge.",
    },
    {
      regex: /\bcontextIsolation\s*:\s*false\b/,
      severity: "BLOCKER",
      message: "Electron contextIsolation: false allows untrusted scripts to tamper with preload globals",
      fix: "Set contextIsolation: true on all BrowserWindow instances.",
    },
    {
      regex: /\bwebSecurity\s*:\s*false\b/,
      severity: "BLOCKER",
      message: "Electron webSecurity: false disables same-origin policy and security protections",
      fix: "Remove webSecurity: false and serve local assets safely over custom protocols or HTTPS.",
    },
    {
      regex: /\bsandbox\s*:\s*false\b/,
      severity: "WARNING",
      message: "Electron sandbox: false disables Chromium renderer sandboxing",
      fix: "Enable sandbox: true on BrowserWindow webPreferences unless a verified native requirement prevents it.",
    },
  ];

  for (const f of files) {
    const ext = path.extname(f).toLowerCase();
    if (!JS_EXTS.has(ext)) continue;
    const rPath = rel(root, f);
    if (/(^|\/)(__tests__|tests?|spec|mocks?|fixtures?)\//i.test(rPath) || /\.(test|spec)\.[jt]sx?$/i.test(rPath)) {
      continue;
    }
    const content = readTextSafe(f);
    if (!content) continue;

    for (const rule of electronRules) {
      const match = rule.regex.exec(content);
      if (match) {
        add(
          rule.severity,
          "desktop-security",
          rule.message,
          rPath,
          findLineNumber(content, match.index),
          rule.fix,
          "Desktop Security"
        );
      }
    }
  }

  // Tauri configuration security checks
  const tauriConfigs = files.filter((f) => path.basename(f) === "tauri.conf.json");
  for (const cfgFile of tauriConfigs) {
    const rPath = rel(root, cfgFile);
    const cfg = safeReadJson(cfgFile);
    if (!cfg) continue;

    const cspDisabled = cfg.app?.security?.csp === null || cfg.tauri?.security?.csp === null;
    if (cspDisabled) {
      add(
        "BLOCKER",
        "desktop-security",
        "Tauri Content-Security-Policy (csp) is explicitly disabled (null)",
        rPath,
        null,
        "Configure a strict Content-Security-Policy in tauri.conf.json before shipping.",
        "Desktop Security"
      );
    }

    const allowlist = cfg.tauri?.allowlist;
    if (allowlist && typeof allowlist === "object") {
      const serialized = JSON.stringify(allowlist);
      if (/"scope"\s*:\s*\[\s*"\*{1,2}"\s*\]/.test(serialized) || /"all"\s*:\s*true/.test(serialized)) {
        add(
          "WARNING",
          "desktop-security",
          "Tauri allowlist contains overly broad wildcard scope or all: true permissions",
          rPath,
          null,
          "Scope filesystem and shell permissions strictly to the minimum required paths/commands.",
          "Desktop Security"
        );
      }
    }
  }
}
