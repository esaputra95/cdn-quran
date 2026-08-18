#!/usr/bin/env node

import { buildMushafAssets } from "../src/mushaf-builder.ts";
import { readCommonArgs } from "../src/cli.ts";

const args = readCommonArgs();

try {
  const result = await buildMushafAssets({
    version: args.version,
    rawDir: args.rawDir,
    distDir: args.distDir,
    pages: args.pages,
    forceDownload: args.force,
    concurrency: args.concurrency,
    optimizeSvg: args.optimizeSvg,
    onProgress: ({ page, completed, total }) => {
      console.log(`[${completed}/${total}] built page ${page.toString().padStart(3, "0")}`);
    },
  });

  console.log("");
  console.log(`Generated ${result.pages.length} page(s).`);
  console.log(`Output: ${result.versionDir}`);
  console.log(`Manifest: ${result.manifestPath}`);
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
