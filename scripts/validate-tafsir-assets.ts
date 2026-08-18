#!/usr/bin/env node

import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { PROJECT_ROOT } from "../src/paths.ts";
import {
  QURAN_AYAH_COUNT,
  QURAN_AYAH_COUNTS,
  QURAN_SURAH_COUNT,
  TAFSIR_VERSION,
  validateTafsirAsset,
} from "../src/tafsir.ts";
import { resolveMaybeRelative } from "../src/utils.ts";

const { values } = parseArgs({
  options: {
    "dist-dir": { type: "string" },
  },
});

const distDir = resolveMaybeRelative(
  PROJECT_ROOT,
  values["dist-dir"] ?? path.join("dist", "tafsir"),
);

const errors: string[] = [];
let validatedAyahs = 0;

await validateManifest();

for (let surah = 1; surah <= QURAN_SURAH_COUNT; surah++) {
  const surahDir = path.join(distDir, String(surah));
  const expectedAyahs = QURAN_AYAH_COUNTS[surah - 1];

  try {
    const entries = await readdir(surahDir, { withFileTypes: true });
    const filenames = entries
      .filter((entry) => entry.isFile())
      .map((entry) => entry.name)
      .sort((a, b) => Number(a) - Number(b));
    const expectedNames = Array.from(
      { length: expectedAyahs },
      (_, index) => String(index + 1),
    );

    if (
      filenames.length !== expectedNames.length ||
      filenames.some((name, index) => name !== expectedNames[index])
    ) {
      errors.push(
        `Surah ${surah}: expected files 1-${expectedAyahs}, found ${filenames.length} file(s)`,
      );
      continue;
    }

    for (let ayah = 1; ayah <= expectedAyahs; ayah++) {
      try {
        const value = JSON.parse(
          await readFile(path.join(surahDir, String(ayah)), "utf8"),
        );
        validateTafsirAsset(value, surah, ayah);
        validatedAyahs++;
      } catch (error) {
        errors.push(
          error instanceof Error
            ? error.message
            : `Invalid tafsir asset ${surah}/${ayah}`,
        );
      }
    }
  } catch (error) {
    errors.push(
      `Surah ${surah}: ${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
}

if (errors.length > 0) {
  for (const error of errors.slice(0, 100)) {
    console.error(`error: ${error}`);
  }
  if (errors.length > 100) {
    console.error(`error: ${errors.length - 100} additional error(s) omitted`);
  }
  process.exit(1);
}

console.log(
  `Validated ${validatedAyahs} tafsir assets across ${QURAN_SURAH_COUNT} surahs`,
);

async function validateManifest() {
  try {
    const manifest = JSON.parse(
      await readFile(path.join(distDir, "manifest.json"), "utf8"),
    ) as Record<string, unknown>;

    if (
      manifest.version !== TAFSIR_VERSION ||
      manifest.basePath !== "tafsir" ||
      manifest.path !== "{surat}/{ayat}" ||
      manifest.surahs !== QURAN_SURAH_COUNT ||
      manifest.ayahs !== QURAN_AYAH_COUNT
    ) {
      errors.push("Invalid tafsir manifest metadata");
    }
  } catch (error) {
    errors.push(
      `Manifest: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}
