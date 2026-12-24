#!/usr/bin/env node
/**
 * After a static client build (`dist/client`):
 * - write a real `__grok/manifest.webmanifest` (the Nitro/dev servers generate
 *   this dynamically; GitHub Pages and Capacitor only have files)
 * - copy `index.html` to `404.html` so GitHub Pages reloads stay in the SPA
 * - drop `.nojekyll` so `__grok/` is published
 */
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { renderWebManifest } from "./grok-pwa-shared.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const clientDir = join(root, "dist/client");
const indexHtml = join(clientDir, "index.html");

if (!existsSync(indexHtml)) {
  console.error("[finalize-static-client] missing dist/client/index.html");
  process.exit(1);
}

function normalizeBase(raw) {
  const value = String(raw ?? "").trim();
  if (!value || value === "/") return "/";
  const withLeading = value.startsWith("/") ? value : `/${value}`;
  return withLeading.endsWith("/") ? withLeading : `${withLeading}/`;
}

const pages = process.env.GITHUB_PAGES === "1";
const base = pages ? normalizeBase(process.env.VITE_BASE_PATH || "/paomian-stock-school/") : "/";

mkdirSync(join(clientDir, "__grok"), { recursive: true });
writeFileSync(join(clientDir, "__grok/manifest.webmanifest"), `${renderWebManifest("", base)}\n`);
writeFileSync(join(clientDir, ".nojekyll"), "");

if (pages) {
  // App Store 1.1.0 still ships public/privacy.html and public/support.html.
  // Those files stay in the repo, but Pages must not publish the old Facebook
  // and grok.me URLs. The web cover links to web-privacy.html / web-support.html.
  for (const name of ["privacy.html", "support.html"]) {
    const stale = join(clientDir, name);
    if (existsSync(stale)) unlinkSync(stale);
  }

  // Unknown paths on GitHub Pages serve this file. Send the browser back to
  // the project root so a reload never lands on the router "Not Found" view.
  writeFileSync(
    join(clientDir, "404.html"),
    `<!DOCTYPE html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8" />
    <title>泡麵家族股市小學堂</title>
    <script>
      location.replace(${JSON.stringify(base)});
    </script>
  </head>
  <body>
    <p><a href="${base}">回遊戲</a></p>
  </body>
</html>
`,
  );
}

console.log(`[finalize-static-client] base=${base} pages=${pages ? "yes" : "no"}`);
