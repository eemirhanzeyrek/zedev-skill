import path from "node:path";
import { readTextSafe } from "./common.mjs";

export function auditMobileCompliance(ctx) {
  const { root, platforms, checkPlatform, signals, add } = ctx;

  // 5. Mobile cross-platform compliance checks (Account Deletion, Privacy Policy, UGC Safety)
  if (checkPlatform("ios") || checkPlatform("android")) {
    if (signals.hasAuthSignals && !signals.hasDeleteAccount) {
      add(
        "WARNING",
        "compliance",
        "Account authentication detected, but no in-app Account Deletion flow was found in source",
        null,
        null,
        "Both Apple (Guideline 5.1.1(v)) and Google Play require an in-app Account Deletion option if users can create accounts.",
        "Apple 5.1.1(v)"
      );
    }
    if (!signals.hasPrivacyPolicy) {
      add(
        "WARNING",
        "compliance",
        "No Privacy Policy reference found in application source",
        null,
        null,
        "Link a live HTTPS Privacy Policy inside Settings and on Sign-up / Paywall screens.",
        "Apple 5.1.1"
      );
    }
    if (signals.hasUGC && (!signals.hasReportContent || !signals.hasBlockUser)) {
      const missing = [
        !signals.hasReportContent ? "Report Content" : null,
        !signals.hasBlockUser ? "Block User" : null,
      ]
        .filter(Boolean)
        .join(" & ");
      add(
        "BLOCKER",
        "compliance",
        `User-Generated Content (UGC) detected without ${missing} mechanism(s)`,
        null,
        null,
        "Apple (Guideline 1.2) and Google Play strictly require Report Content and Block User flows whenever users can post content visible to others.",
        "Apple 1.2"
      );
    }
  }

  // 5.5. Flutter pubspec.yaml check
  if (platforms.has("flutter")) {
    const pubspecPath = path.join(root, "pubspec.yaml");
    const pubspecContent = readTextSafe(pubspecPath);
    if (pubspecContent && /description:\s*["']?A new Flutter project\.?["']?/i.test(pubspecContent)) {
      add(
        "WARNING",
        "completeness",
        'Default Flutter placeholder description ("A new Flutter project.") found in pubspec.yaml',
        "pubspec.yaml",
        null,
        "Replace the default Flutter description with a real description of your application."
      );
    }
  }
}
