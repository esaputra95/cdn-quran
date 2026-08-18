import { execFile } from "node:child_process";
import { mkdtemp, readFile, rename, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import {
  DEFAULT_WEBP_CONCURRENCY,
  PAGE_MAX,
  PAGE_MIN,
  WEBP_QUALITY,
  WEBP_TARGET_LONG_EDGE,
} from "./constants.ts";
import { resolveAssetPaths, type AssetPathOptions } from "./paths.ts";
import { computeRasterGeometry } from "./raster.ts";
import type { MushafPageLayout } from "./types.ts";
import {
  allPageNumbers,
  ensureDirectory,
  isNodeError,
  padPage,
  uniqueSortedPages,
} from "./utils.ts";

const execFileAsync = promisify(execFile);

export type BuildMushafWebpOptions = AssetPathOptions & {
  pages?: number[];
  force?: boolean;
  quality?: number;
  targetLongEdge?: number;
  concurrency?: number;
  onProgress?: (event: BuildWebpProgressEvent) => void;
};

export type BuildWebpProgressEvent = {
  page: number;
  completed: number;
  total: number;
  skipped: boolean;
  outputWebpPath: string;
  width: number;
  height: number;
  bytes: number;
};

export type BuildMushafWebpResult = {
  versionDir: string;
  webpDir: string;
  pages: number[];
};

const readJson = async <T>(filePath: string): Promise<T> =>
  JSON.parse(await readFile(filePath, "utf8")) as T;

const runCommand = async (command: string, args: string[]) => {
  try {
    await execFileAsync(command, args, {
      maxBuffer: 1024 * 1024 * 8,
    });
  } catch (error) {
    if (error instanceof Error) {
      const stderr = "stderr" in error ? String(error.stderr ?? "").trim() : "";
      const stdout = "stdout" in error ? String(error.stdout ?? "").trim() : "";
      const detail = [stderr, stdout].filter(Boolean).join("\n");
      throw new Error(
        detail ? `${command} failed: ${detail}` : `${command} failed: ${error.message}`,
      );
    }
    throw error;
  }
};

const fileExists = async (filePath: string) => {
  try {
    await stat(filePath);
    return true;
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return false;
    throw error;
  }
};

const runWithConcurrency = async <T>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<void>,
) => {
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(Math.max(1, concurrency), items.length) },
    async () => {
      while (nextIndex < items.length) {
        const item = items[nextIndex++];
        await worker(item);
      }
    },
  );
  await Promise.all(workers);
};

const buildOneWebp = async (
  page: number,
  options: Required<Pick<BuildMushafWebpOptions, "force" | "quality" | "targetLongEdge">>,
  paths: ReturnType<typeof resolveAssetPaths>,
  tempRoot: string,
) => {
  const pageId = padPage(page);
  const outputWebpPath = paths.webpPath(page);
  const layout = await readJson<MushafPageLayout>(paths.layoutPath(page));
  const renderViewBox = layout.renderViewBox ?? layout.contentViewBox;
  const geometry = computeRasterGeometry(renderViewBox, options.targetLongEdge);

  if (!options.force && (await fileExists(outputWebpPath))) {
    const webpStat = await stat(outputWebpPath);
    return {
      ...geometry,
      bytes: webpStat.size,
      outputWebpPath,
      skipped: true,
    };
  }

  const pageTempDir = path.join(tempRoot, pageId);
  await ensureDirectory(pageTempDir);

  await runCommand("qlmanage", [
    "-t",
    "-s",
    String(geometry.thumbnailSize),
    "-o",
    pageTempDir,
    paths.pageSvgPath(page),
  ]);

  const pngPath = path.join(pageTempDir, `${path.basename(paths.pageSvgPath(page))}.png`);
  if (!(await fileExists(pngPath))) {
    throw new Error(`Quick Look did not create ${pngPath}.`);
  }

  const tempWebpPath = path.join(pageTempDir, `${pageId}.webp`);
  await runCommand("cwebp", [
    "-preset",
    "text",
    "-quiet",
    "-q",
    String(options.quality),
    "-alpha_q",
    "100",
    "-sharp_yuv",
    "-crop",
    String(geometry.cropX),
    String(geometry.cropY),
    String(geometry.cropWidth),
    String(geometry.cropHeight),
    pngPath,
    "-o",
    tempWebpPath,
  ]);

  await ensureDirectory(path.dirname(outputWebpPath));
  await rename(tempWebpPath, outputWebpPath);
  const webpStat = await stat(outputWebpPath);

  return {
    ...geometry,
    bytes: webpStat.size,
    outputWebpPath,
    skipped: false,
  };
};

export const buildMushafWebpAssets = async (
  options: BuildMushafWebpOptions = {},
): Promise<BuildMushafWebpResult> => {
  const paths = resolveAssetPaths(options);
  const pages = uniqueSortedPages(options.pages ?? allPageNumbers());
  const force = options.force ?? false;
  const quality = options.quality ?? WEBP_QUALITY;
  const targetLongEdge = options.targetLongEdge ?? WEBP_TARGET_LONG_EDGE;
  const concurrency = options.concurrency ?? DEFAULT_WEBP_CONCURRENCY;
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "cdn-quran-webp-"));

  await ensureDirectory(paths.webpDir);

  let completed = 0;
  try {
    await runWithConcurrency(pages, concurrency, async (page) => {
      if (page < PAGE_MIN || page > PAGE_MAX) {
        throw new Error(`Page ${page} is outside ${PAGE_MIN}-${PAGE_MAX}.`);
      }

      const result = await buildOneWebp(
        page,
        {
          force,
          quality,
          targetLongEdge,
        },
        paths,
        tempRoot,
      );

      completed += 1;
      options.onProgress?.({
        page,
        completed,
        total: pages.length,
        ...result,
      });
    });
  } finally {
    await rm(tempRoot, { recursive: true, force: true });
  }

  return {
    versionDir: paths.versionDir,
    webpDir: paths.webpDir,
    pages,
  };
};
