#!/usr/bin/env node

import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { readCommonArgs } from "../src/cli.ts";
import { resolveAssetPaths } from "../src/paths.ts";
import { validateMushafAssets } from "../src/validator.ts";

const args = readCommonArgs();

if (!args.targetDir) {
  console.error("Missing --target-dir. Example: npm run publish:mushaf-assets -- --target-dir ../static-root");
  process.exit(1);
}

const paths = resolveAssetPaths({
  version: args.version,
  rawDir: args.rawDir,
  distDir: args.distDir,
});

const validation = await validateMushafAssets({
  version: args.version,
  rawDir: args.rawDir,
  distDir: args.distDir,
  pages: args.pages,
  allowPartial: args.allowPartial,
  validateWebp: args.validateWebp,
});

for (const warning of validation.warnings) {
  console.warn(`warning: ${warning}`);
}

if (!validation.ok) {
  for (const error of validation.errors) {
    console.error(`error: ${error}`);
  }
  process.exit(1);
}

const targetRoot = path.isAbsolute(args.targetDir)
  ? args.targetDir
  : path.resolve(paths.projectRoot, args.targetDir);
const targetVersionDir = path.join(targetRoot, "quran-mushaf", paths.version);

if (args.dryRun) {
  console.log(`Would publish manifest.json, pages/, layouts/, and webp/ from ${paths.versionDir} -> ${targetVersionDir}`);
  process.exit(0);
}

await mkdir(path.dirname(targetVersionDir), { recursive: true });
await rm(targetVersionDir, { recursive: true, force: true });
await mkdir(targetVersionDir, { recursive: true });
await cp(paths.manifestPath, path.join(targetVersionDir, "manifest.json"));
await cp(paths.pagesDir, path.join(targetVersionDir, "pages"), {
  recursive: true,
  force: true,
  errorOnExist: false,
});
await cp(paths.layoutsDir, path.join(targetVersionDir, "layouts"), {
  recursive: true,
  force: true,
  errorOnExist: false,
});
await cp(paths.webpDir, path.join(targetVersionDir, "webp"), {
  recursive: true,
  force: true,
  errorOnExist: false,
});

await writeFile(
  path.join(targetVersionDir, "cache-headers.example.txt"),
  "Cache-Control: public, max-age=31536000, immutable\n",
  "utf8",
);

console.log(`Published local static asset folder: ${targetVersionDir}`);
