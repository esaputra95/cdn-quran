#!/usr/bin/env node

import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";

import { PROJECT_ROOT } from "../src/paths.ts";
import {
  createTafsirAsset,
  QURAN_AYAH_COUNT,
  QURAN_AYAH_COUNTS,
  QURAN_SURAH_COUNT,
  sourceUrlFor,
  TAFSIR_SOURCE_BASE_URL,
  TAFSIR_VERSION,
  validateSourceResponse,
  type SourceTafsirResponse,
} from "../src/tafsir.ts";
import { resolveMaybeRelative } from "../src/utils.ts";

const { values } = parseArgs({
  options: {
    surahs: { type: "string" },
    "raw-dir": { type: "string" },
    "dist-dir": { type: "string" },
    concurrency: { type: "string" },
    force: { type: "boolean", default: false },
  },
});

const surahs = parseSurahList(values.surahs);
const rawDir = resolveMaybeRelative(
  PROJECT_ROOT,
  values["raw-dir"] ?? path.join("raw", "tafsir"),
);
const distDir = resolveMaybeRelative(
  PROJECT_ROOT,
  values["dist-dir"] ?? path.join("dist", "tafsir"),
);
const concurrency = Number(values.concurrency ?? 3);

if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > 12) {
  throw new Error("--concurrency must be an integer between 1 and 12");
}

await mkdir(rawDir, { recursive: true });
await mkdir(distDir, { recursive: true });

console.log(
  `Building tafsir for ${surahs.length} surah(s) with concurrency ${concurrency}`,
);

let completed = 0;
await runPool(surahs, concurrency, async (surah) => {
  const response = await loadSourceResponse(surah, values.force ?? false);
  await writeSurahAssets(response);
  completed++;
  console.log(
    `built ${completed}/${surahs.length}: surah ${surah} (${response.data.jumlahAyat} ayat)`,
  );
});

const isCompleteBuild =
  surahs.length === QURAN_SURAH_COUNT &&
  surahs.every((surah, index) => surah === index + 1);

if (isCompleteBuild) {
  await writeManifest();
}

console.log(
  isCompleteBuild
    ? `Built ${QURAN_AYAH_COUNT} tafsir assets in ${distDir}`
    : `Partial build complete. Manifest was not replaced.`,
);

async function loadSourceResponse(
  surah: number,
  force: boolean,
): Promise<SourceTafsirResponse> {
  const cachePath = path.join(rawDir, `${surah}.json`);

  if (!force) {
    try {
      const cached = JSON.parse(await readFile(cachePath, "utf8"));
      return validateSourceResponse(cached, surah);
    } catch (error) {
      if (!isMissingFile(error)) {
        console.warn(`Ignoring invalid cache for surah ${surah}`);
      }
    }
  }

  const response = await fetchWithRetry(surah);
  await writeJsonAtomic(cachePath, response, true);
  return response;
}

async function fetchWithRetry(surah: number): Promise<SourceTafsirResponse> {
  const url = sourceUrlFor(surah);
  let lastError: unknown;

  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      const response = await fetch(url, {
        headers: {
          accept: "application/json",
          "user-agent": "Ashiil-Quran-CDN/1.0",
        },
        signal: AbortSignal.timeout(60_000),
      });

      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }

      return validateSourceResponse(await response.json(), surah);
    } catch (error) {
      lastError = error;
      if (attempt < 5) {
        await sleep(attempt * 1_000);
      }
    }
  }

  throw new Error(
    `Failed to download ${url}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
}

async function writeSurahAssets(response: SourceTafsirResponse) {
  const surahDir = path.join(distDir, String(response.data.nomor));
  const stagingDir = path.join(
    distDir,
    `.surah-${response.data.nomor}-${process.pid}-${Date.now()}`,
  );

  await mkdir(stagingDir, { recursive: true });

  try {
    await Promise.all(
      response.data.tafsir.map((entry) =>
        writeJsonAtomic(
          path.join(stagingDir, String(entry.ayat)),
          createTafsirAsset(response.data, entry),
          false,
        ),
      ),
    );

    await rm(surahDir, { recursive: true, force: true });
    await rename(stagingDir, surahDir);
  } catch (error) {
    await rm(stagingDir, { recursive: true, force: true });
    throw error;
  }
}

async function writeManifest() {
  const generatedAt = new Date().toISOString();
  const manifest = {
    version: TAFSIR_VERSION,
    source: {
      name: "EQuran.id",
      api: TAFSIR_SOURCE_BASE_URL,
      dataOrigin: "Kementerian Agama Republik Indonesia",
      attributionUrl: "https://equran.id",
      termsUrl: "https://equran.id/terms",
      fetchedAt: generatedAt,
    },
    basePath: "tafsir",
    path: "{surat}/{ayat}",
    contentType: "application/json; charset=utf-8",
    surahs: QURAN_SURAH_COUNT,
    ayahs: QURAN_AYAH_COUNT,
    ayahCounts: QURAN_AYAH_COUNTS,
    generatedAt,
  };

  await writeJsonAtomic(path.join(distDir, "manifest.json"), manifest, true);
}

async function writeJsonAtomic(
  filePath: string,
  value: unknown,
  pretty: boolean,
) {
  const temporaryPath = `${filePath}.tmp-${process.pid}-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`;
  const json = pretty
    ? `${JSON.stringify(value, null, 2)}\n`
    : JSON.stringify(value);

  await writeFile(temporaryPath, json, "utf8");
  await rename(temporaryPath, filePath);
}

function parseSurahList(value: string | undefined) {
  if (!value) {
    return Array.from({ length: QURAN_SURAH_COUNT }, (_, index) => index + 1);
  }

  const parsed = new Set<number>();

  for (const item of value.split(",")) {
    const part = item.trim();
    const range = part.match(/^(\d+)-(\d+)$/);

    if (range) {
      const start = Number(range[1]);
      const end = Number(range[2]);
      const step = start <= end ? 1 : -1;
      for (let surah = start; surah !== end + step; surah += step) {
        parsed.add(surah);
      }
    } else if (part) {
      parsed.add(Number(part));
    }
  }

  const result = [...parsed].sort((a, b) => a - b);
  if (
    result.length === 0 ||
    result.some(
      (surah) =>
        !Number.isInteger(surah) ||
        surah < 1 ||
        surah > QURAN_SURAH_COUNT,
    )
  ) {
    throw new Error(`Invalid --surahs value: ${value}`);
  }

  return result;
}

async function runPool<T>(
  items: T[],
  size: number,
  worker: (item: T) => Promise<void>,
) {
  let next = 0;
  const workers = Array.from(
    { length: Math.min(size, items.length) },
    async () => {
      while (next < items.length) {
        await worker(items[next++]);
      }
    },
  );
  await Promise.all(workers);
}

function isMissingFile(error: unknown) {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
