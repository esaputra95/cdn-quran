#!/usr/bin/env node

import { readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { PROJECT_ROOT } from "../src/paths.ts";
import { resolveMaybeRelative } from "../src/utils.ts";

const { values } = parseArgs({
  options: {
    "dist-dir": { type: "string" },
    output: { type: "string" },
  },
});

const distDir = resolveMaybeRelative(
  PROJECT_ROOT,
  values["dist-dir"] ?? path.join("dist", "tafsir"),
);
const outputPath = resolveMaybeRelative(
  PROJECT_ROOT,
  values.output ?? path.join("dist", "tafsir-r2-upload.json"),
);
const files = (await walk(distDir)).sort();
const entries = files.map((file) => ({
  key: path
    .relative(path.dirname(distDir), file)
    .split(path.sep)
    .join("/"),
  file,
}));

await writeFile(outputPath, `${JSON.stringify(entries, null, 2)}\n`, "utf8");
console.log(`Prepared ${entries.length} R2 upload entries in ${outputPath}`);

async function walk(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map(async (entry) => {
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return walk(entryPath);
      if (entry.isFile()) return [entryPath];
      return [];
    }),
  );
  return nested.flat();
}
