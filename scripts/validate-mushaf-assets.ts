#!/usr/bin/env node

import { readCommonArgs } from "../src/cli.ts";
import { validateMushafAssets } from "../src/validator.ts";

const args = readCommonArgs();

try {
  const result = await validateMushafAssets({
    version: args.version,
    rawDir: args.rawDir,
    distDir: args.distDir,
    pages: args.pages,
    allowPartial: args.allowPartial,
    validateWebp: args.validateWebp,
  });

  for (const warning of result.warnings) {
    console.warn(`warning: ${warning}`);
  }

  if (!result.ok) {
    for (const error of result.errors) {
      console.error(`error: ${error}`);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `Validated ${result.stats.checkedPages} page(s): ${result.stats.svgBytes} SVG bytes, ${result.stats.layoutBytes} layout bytes, ${result.stats.webpBytes} WebP bytes.`,
    );
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
