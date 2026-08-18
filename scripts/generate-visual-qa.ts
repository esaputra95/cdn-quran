#!/usr/bin/env node

import { readFile } from "node:fs/promises";
import path from "node:path";

import { readCommonArgs } from "../src/cli.ts";
import { REQUIRED_VISUAL_QA_PAGES } from "../src/constants.ts";
import { resolveAssetPaths } from "../src/paths.ts";
import type { MushafPageLayout } from "../src/types.ts";
import { ensureDirectory, padPage, writeTextFileAtomic } from "../src/utils.ts";

const args = readCommonArgs();
const pages = args.pages ?? [...REQUIRED_VISUAL_QA_PAGES];
const paths = resolveAssetPaths({
  version: args.version,
  rawDir: args.rawDir,
  distDir: args.distDir,
});

const escapeHtml = (value: string | number) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const readLayout = async (page: number) =>
  JSON.parse(await readFile(paths.layoutPath(page), "utf8")) as MushafPageLayout;

const cards = await Promise.all(
  pages.map(async (page) => {
    const layout = await readLayout(page);
    const pageId = padPage(page);
    const { width, height, x, y } = layout.contentViewBox;

    return `
      <article class="sample">
        <header>
          <h2>Page ${pageId}</h2>
          <p>${layout.verseBoxes.length} verse boxes, ${layout.sectionHeaderBoxes.length} header boxes</p>
          <code>viewBox="${escapeHtml(`${x} ${y} ${width} ${height}`)}"</code>
        </header>
        <div class="frame" style="aspect-ratio: ${width} / ${height}">
          <img src="./webp/${pageId}.webp" alt="Mushaf page ${pageId}">
        </div>
        <p><a href="./layouts/${pageId}.json">layout JSON</a> · <a href="./webp/${pageId}.webp">WebP</a> · <a href="./pages/${pageId}.svg">ready SVG</a></p>
      </article>
    `;
  }),
);

const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Quran Mushaf Visual QA</title>
    <style>
      body {
        margin: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        background: #f7f7f4;
        color: #171717;
      }

      main {
        max-width: 1180px;
        margin: 0 auto;
        padding: 32px 20px 48px;
      }

      h1 {
        margin: 0 0 6px;
        font-size: 28px;
      }

      .meta {
        margin: 0 0 24px;
        color: #555;
      }

      .grid {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
        gap: 20px;
      }

      .sample {
        background: #fff;
        border: 1px solid #ddd8ce;
        border-radius: 8px;
        padding: 16px;
      }

      .sample h2 {
        margin: 0 0 4px;
        font-size: 18px;
      }

      .sample p {
        margin: 4px 0 10px;
        color: #555;
        font-size: 13px;
      }

      code {
        display: block;
        white-space: normal;
        word-break: break-word;
        color: #444;
        font-size: 12px;
      }

      .frame {
        width: 100%;
        margin-top: 12px;
        background: #fff;
        border: 1px solid #eee8dc;
        overflow: hidden;
      }

      object,
      img {
        display: block;
        width: 100%;
        height: 100%;
      }

      img {
        object-fit: fill;
      }

      a {
        color: #1b5f82;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>Quran Mushaf Visual QA</h1>
      <p class="meta">Version ${escapeHtml(paths.version)} · generated ${escapeHtml(new Date().toISOString())}</p>
      <section class="grid">
        ${cards.join("\n")}
      </section>
    </main>
  </body>
</html>
`;

await ensureDirectory(paths.versionDir);
const outputPath = path.join(paths.versionDir, "visual-qa.html");
await writeTextFileAtomic(outputPath, html);

const previewHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Quran Mushaf Page Preview</title>
    <style>
      html,
      body {
        margin: 0;
        min-height: 100%;
        background: #fff;
      }

      body {
        display: flex;
        justify-content: center;
        align-items: flex-start;
      }

      .page {
        width: min(100vw, 820px);
        background: #fff;
      }

      object,
      img {
        display: block;
        width: 100%;
        height: 100%;
      }

      img {
        object-fit: fill;
      }

      .error {
        margin: 24px;
        font: 14px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        color: #9a3412;
      }
    </style>
  </head>
  <body>
    <main id="page" class="page"></main>
    <script>
      const params = new URLSearchParams(window.location.search);
      const page = String(Number(params.get("page") || "3")).padStart(3, "0");
      const format = params.get("format") === "svg" ? "svg" : "webp";
      const container = document.getElementById("page");

      fetch(\`./layouts/\${page}.json\`)
        .then((response) => {
          if (!response.ok) throw new Error(\`Layout \${page} tidak ditemukan\`);
          return response.json();
        })
        .then((layout) => {
          const box = layout.contentViewBox;
          container.style.aspectRatio = \`\${box.width} / \${box.height}\`;
          if (format === "svg") {
            container.innerHTML = \`<object data="./pages/\${page}.svg" type="image/svg+xml" aria-label="Mushaf page \${page}"></object>\`;
            return;
          }
          container.innerHTML = \`<img src="./webp/\${page}.webp" alt="Mushaf page \${page}" onerror="this.replaceWith(Object.assign(document.createElement('object'), { data: './pages/\${page}.svg', type: 'image/svg+xml', ariaLabel: 'Mushaf page \${page}' }))">\`;
        })
        .catch((error) => {
          container.className = "error";
          container.textContent = error.message;
        });
    </script>
  </body>
</html>
`;

const previewPath = path.join(paths.versionDir, "page-preview.html");
await writeTextFileAtomic(previewPath, previewHtml);

console.log(`Generated ${outputPath}`);
console.log(`Generated ${previewPath}`);
