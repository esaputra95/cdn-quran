#!/usr/bin/env node

import { buildMushafWebpAssets } from "../src/raster-builder.ts";
import { readCommonArgs } from "../src/cli.ts";

const args = readCommonArgs();

try {
  const result = await buildMushafWebpAssets({
    version: args.version,
    rawDir: args.rawDir,
    distDir: args.distDir,
    pages: args.pages,
    force: args.force,
    quality: args.quality,
    targetLongEdge: args.targetLongEdge,
    concurrency: args.concurrency,
    onProgress: ({ page, completed, total, skipped, width, height, bytes }) => {
      const pageId = page.toString().padStart(3, "0");
      const state = skipped ? "skipped" : "built";
      const kb = Math.round(bytes / 1024);
      console.log(
        `[${completed}/${total}] ${state} WebP page ${pageId} (${width}x${height}, ${kb} KB)`,
      );
    },
  });

  console.log("");
  console.log(`Generated ${result.pages.length} WebP page(s).`);
  console.log(`Output: ${result.webpDir}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
