import path from "node:path";
import { readTextSafe, rel } from "./common.mjs";

export function auditWeb(ctx) {
  const { root, files, detection, checkPlatform, add } = ctx;
  if (!checkPlatform("web")) return;

  const robotsFile = files.find((f) => /^robots\.(txt|ts|js)$/i.test(path.basename(f)));
  const sitemapFile = files.find((f) => /^sitemap\.(xml|ts|js)$/i.test(path.basename(f)));
  const faviconFile = files.find((f) => /^(favicon\.|icon\.(svg|png|ico))/i.test(path.basename(f)));
  const notFoundFile = files.find((f) =>
    /^(not-found|404)\.(tsx|jsx|ts|js|vue|svelte|astro|html)$/i.test(path.basename(f))
  );
  const indexHtml = files.find((f) => /^(public\/)?index\.html$/i.test(rel(root, f).split(path.sep).join("/")));

  if (!robotsFile) {
    add(
      "WARNING",
      "web-launch",
      "No robots.txt (or robots.ts) found",
      null,
      null,
      "Add robots.txt to control search engine indexing.",
      "Web SEO"
    );
  } else if (robotsFile.endsWith(".txt")) {
    const robotsContent = readTextSafe(robotsFile) || "";
    if (/User-agent:\s*\*\s*\r?\n\s*Disallow:\s*\/\s*($|\r?\n)/i.test(robotsContent)) {
      add(
        "BLOCKER",
        "web-launch",
        "robots.txt currently blocks all crawlers (Disallow: /)",
        rel(root, robotsFile),
        null,
        "Allow indexing in production unless this site is intentionally private.",
        "Web SEO"
      );
    }
  }

  if (detection.frameworks.includes("Next.js")) {
    const nextLayout = files.find((f) =>
      /(^|\/)(src\/)?app\/layout\.(tsx|jsx|ts|js)$/i.test(rel(root, f).split(path.sep).join("/"))
    );
    if (nextLayout) {
      const layoutContent = readTextSafe(nextLayout) || "";
      const rLayout = rel(root, nextLayout);
      if (!/\b(export\s+const\s+metadata|export\s+(?:async\s+)?function\s+generateMetadata)\b/.test(layoutContent)) {
        add(
          "WARNING",
          "web-launch",
          "Next.js root layout does not export metadata or generateMetadata",
          rLayout,
          null,
          "Export a Next.js Metadata object (title, description, openGraph) in your root layout."
        );
      }
      if (/<html(?![^>]*\blang\s*=)/i.test(layoutContent)) {
        add(
          "WARNING",
          "web-launch",
          "Missing lang attribute on <html> in Next.js root layout",
          rLayout,
          null,
          'Add lang="en" (or your primary locale) to <html>.'
        );
      }
    }
  } else if (indexHtml) {
    const htmlContent = readTextSafe(indexHtml) || "";
    const rHtml = rel(root, indexHtml);
    if (/<html(?![^>]*\blang\s*=)/i.test(htmlContent)) {
      add(
        "WARNING",
        "web-launch",
        "Missing lang attribute on <html> element",
        rHtml,
        null,
        'Add lang="en" (or your primary locale) to <html> for accessibility and SEO.'
      );
    }
    if (!/<meta[^>]+name=["']description["']/i.test(htmlContent)) {
      add(
        "WARNING",
        "web-launch",
        'Missing <meta name="description"> in index.html',
        rHtml,
        null,
        "Add a concise 120–160 character meta description."
      );
    }
    if (!/<meta[^>]+property=["']og:image["']/i.test(htmlContent)) {
      add(
        "POLISH",
        "web-launch",
        'Missing Open Graph <meta property="og:image"> in index.html',
        rHtml,
        null,
        "Add an absolute 1200x630 og:image URL for crisp social link previews."
      );
    }
  }

  if (!sitemapFile) {
    add(
      "WARNING",
      "web-launch",
      "No sitemap.xml (or sitemap.ts) found",
      null,
      null,
      "Add a sitemap for discoverability on public web apps.",
      "Web SEO"
    );
  }
  if (!faviconFile) {
    add("POLISH", "web-launch", "No favicon / app icon detected", null, null, "Add favicon.ico / SVG icon and apple-touch-icon.png.");
  }
  if (!notFoundFile) {
    add(
      "WARNING",
      "web-launch",
      "No custom 404 / not-found page detected",
      null,
      null,
      "Add a styled 404 page with a clear navigation link home."
    );
  }

  // Security headers check for Next.js / Vercel configs
  const webConfigFile = files.find((f) => {
    const r = rel(root, f).split(path.sep).join("/");
    return /^(next\.config\.(js|mjs|ts|cjs)|vercel\.json)$/i.test(r);
  });
  if (webConfigFile) {
    const cfgContent = readTextSafe(webConfigFile) || "";
    const hasSecurityHeader =
      /Strict-Transport-Security|Content-Security-Policy|X-Frame-Options|X-Content-Type-Options/i.test(cfgContent);
    if (!hasSecurityHeader) {
      add(
        "WARNING",
        "web-launch",
        `No baseline security headers configured in ${rel(root, webConfigFile)}`,
        rel(root, webConfigFile),
        null,
        "Configure Strict-Transport-Security, X-Content-Type-Options, X-Frame-Options, and Content-Security-Policy headers.",
        "Web Security"
      );
    }
  }
}
