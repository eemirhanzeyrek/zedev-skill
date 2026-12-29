#!/usr/bin/env node
/**
 * zedev-skill — Deterministic Pre-Flight Store & Web Launch Auditor
 * Zero-dependency static scanner that flags Apple App Store, Google Play,
 * Web launch, security, and compliance rejection blockers before submission.
 */

import path from "node:path";
import { fileURLToPath } from "node:url";
import { detectProject } from "./detect-project.mjs";
import { hasPngAlpha, isLineSuppressed, loadConfig, loadIgnorePatterns, readTextSafe, walkFiles } from "./audits/common.mjs";
import { auditSourceAndSecrets } from "./audits/source-scan.mjs";
import { auditIos } from "./audits/ios.mjs";
import { auditAndroid } from "./audits/android.mjs";
import { auditMobileCompliance } from "./audits/mobile-compliance.mjs";
import { auditWeb } from "./audits/web.mjs";
import { auditDesktop } from "./audits/desktop.mjs";

export { hasPngAlpha };

export function runAudit(rootDir, options = {}) {
  const detection = detectProject(rootDir);
  const root = detection.root;
  const platforms = new Set(detection.platforms);
  const filter = options.platformsFilter && options.platformsFilter.size > 0 ? options.platformsFilter : null;
  const checkPlatform = (name) => platforms.has(name) && (!filter || filter.has(name));
  const ignorePatterns = loadIgnorePatterns(root);
  const config = loadConfig(root);
  const files = walkFiles(root, root, ignorePatterns);
  const fileTextCache = new Map();
  const findings = [];

  const add = (severity, category, message, file = null, line = null, fix = null, rule = null) => {
    if (rule && config.disabledRules.has(rule.toLowerCase())) return;
    if (file && line) {
      const fullPath = path.join(root, file);
      if (!fileTextCache.has(fullPath)) {
        fileTextCache.set(fullPath, readTextSafe(fullPath));
      }
      if (isLineSuppressed(fileTextCache.get(fullPath), line, rule)) return;
    }
    findings.push({ severity, category, rule, message, file, line, fix });
  };

  const ctx = {
    root,
    detection,
    platforms,
    filter,
    checkPlatform,
    files,
    add,
    signals: {
      hasSocialLogin: false,
      hasAppleSignIn: false,
      hasAuthSignals: false,
      hasDeleteAccount: false,
      hasIAP: false,
      hasRestorePurchases: false,
      hasTermsOfUse: false,
      hasPrivacyPolicy: false,
      usesCamera: false,
      usesLocation: false,
      usesPhotos: false,
      usesFaceID: false,
      usesMicrophone: false,
      usesBluetooth: false,
      usesContacts: false,
      usesTrackingAds: false,
      hasATTRequest: false,
      hasExternalPayments: false,
      externalPaymentLoc: null,
      hasUGC: false,
      hasReportContent: false,
      hasBlockUser: false,
      hasStartForeground: false,
      usesAndroidAds: false,
    },
  };

  auditSourceAndSecrets(ctx);
  auditIos(ctx);
  auditAndroid(ctx);
  auditMobileCompliance(ctx);
  auditWeb(ctx);
  auditDesktop(ctx);

  const order = { BLOCKER: 0, WARNING: 1, POLISH: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  const summary = {
    blockers: findings.filter((f) => f.severity === "BLOCKER").length,
    warnings: findings.filter((f) => f.severity === "WARNING").length,
    polish: findings.filter((f) => f.severity === "POLISH").length,
  };

  return { detection, summary, findings };
}

export function formatMarkdownReport(report) {
  const lines = [
    `## zedev-skill Pre-Flight Audit`,
    ``,
    `- **Platforms:** ${report.detection.platforms.join(", ") || "none detected"}`,
    `- **Frameworks:** ${report.detection.frameworks.join(", ") || "none detected"}`,
    `- **Summary:** **${report.summary.blockers} BLOCKER** · **${report.summary.warnings} WARNING** · **${report.summary.polish} POLISH**`,
    ``,
  ];

  if (report.findings.length === 0) {
    lines.push("No static issues detected. Proceed with manual runtime & checklist verification.");
    return lines.join("\n");
  }

  lines.push("| Severity | Category | Rule | Finding | Location |");
  lines.push("| :--- | :--- | :--- | :--- | :--- |");
  for (const f of report.findings) {
    const loc = f.file ? `\`${f.file}${f.line ? `:${f.line}` : ""}\`` : "—";
    const rule = f.rule ? `\`${f.rule}\`` : "—";
    lines.push(`| **${f.severity}** | \`${f.category}\` | ${rule} | ${f.message.replace(/\|/g, "\\|")} | ${loc} |`);
  }
  lines.push("");
  return lines.join("\n");
}

export function formatCompactReport(report) {
  const header = `PLATFORMS:${report.detection.platforms.join(",") || "none"} | BLOCKERS:${report.summary.blockers} WARNINGS:${report.summary.warnings} POLISH:${report.summary.polish}`;
  if (report.findings.length === 0) {
    return `${header}\nCLEAN: No static issues detected.`;
  }
  const rows = report.findings.map((f) => {
    const loc = f.file ? `${f.file}${f.line ? `:${f.line}` : ""} ` : "";
    const rule = f.rule ? `[${f.rule}] ` : "";
    return `${f.severity} [${f.category}] ${rule}${loc}${f.message}`;
  });
  return [header, ...rows].join("\n");
}

export function formatSarifReport(report) {
  const levelMap = { BLOCKER: "error", WARNING: "warning", POLISH: "note" };
  const rulesMap = new Map();
  const results = report.findings.map((f) => {
    const ruleId = f.rule || f.category;
    if (!rulesMap.has(ruleId)) {
      rulesMap.set(ruleId, {
        id: ruleId,
        shortDescription: { text: f.rule ? `${f.rule} (${f.category})` : f.category },
      });
    }
    const result = {
      ruleId,
      level: levelMap[f.severity] || "warning",
      message: { text: f.fix ? `${f.message} — Fix: ${f.fix}` : f.message },
    };
    if (f.file) {
      const physicalLocation = {
        artifactLocation: { uri: f.file.split(path.sep).join("/") },
      };
      if (f.line) {
        physicalLocation.region = { startLine: f.line };
      }
      result.locations = [{ physicalLocation }];
    }
    return result;
  });

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "zedev-skill",
            informationUri: "https://github.com/eemirhanzeyrek/zedev-skill",
            rules: [...rulesMap.values()],
          },
        },
        results,
      },
    ],
  };
}

// CLI execution
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isMain) {
  const args = process.argv.slice(2);
  const jsonFlag = args.includes("--json");
  const sarifFlag = args.includes("--sarif");
  const mdFlag = args.includes("--markdown") || args.includes("--md");
  const compactFlag = args.includes("--compact");
  const strictFlag = args.includes("--strict");

  let platformsFilter = null;
  let targetDir = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--platform" && args[i + 1]) {
      platformsFilter = new Set(args[++i].split(",").map((p) => p.trim().toLowerCase()).filter(Boolean));
    } else if (a.startsWith("--platform=")) {
      platformsFilter = new Set(a.slice("--platform=".length).split(",").map((p) => p.trim().toLowerCase()).filter(Boolean));
    } else if (!a.startsWith("-") && !targetDir) {
      targetDir = a;
    }
  }

  const report = runAudit(targetDir || process.cwd(), { platformsFilter });

  if (jsonFlag) {
    console.log(JSON.stringify(report, null, 2));
  } else if (sarifFlag) {
    console.log(JSON.stringify(formatSarifReport(report), null, 2));
  } else if (mdFlag) {
    console.log(formatMarkdownReport(report));
  } else if (compactFlag) {
    console.log(formatCompactReport(report));
  } else {
    console.log(`\n=== zedev-skill Pre-Flight Audit ===`);
    console.log(`Project:    ${report.detection.root}`);
    console.log(`Platforms:  ${report.detection.platforms.join(", ") || "none detected"}`);
    console.log(`Frameworks: ${report.detection.frameworks.join(", ") || "none detected"}`);
    if (platformsFilter) {
      console.log(`Filter:     ${[...platformsFilter].join(", ")}`);
    }
    console.log(
      `Summary:    ${report.summary.blockers} BLOCKER | ${report.summary.warnings} WARNING | ${report.summary.polish} POLISH\n`
    );

    if (report.findings.length === 0) {
      console.log("No static issues detected. Proceed with manual runtime & checklist verification.");
    } else {
      for (const f of report.findings) {
        const loc = f.file ? ` (${f.file}${f.line ? `:${f.line}` : ""})` : "";
        const rule = f.rule ? ` [${f.rule}]` : "";
        console.log(`[${f.severity}] [${f.category}]${rule} ${f.message}${loc}`);
        if (f.fix) console.log(`   -> Fix: ${f.fix}`);
      }
    }
    console.log("");
  }

  const shouldFail = report.summary.blockers > 0 || (strictFlag && report.summary.warnings > 0);
  process.exit(shouldFail ? 1 : 0);
}
