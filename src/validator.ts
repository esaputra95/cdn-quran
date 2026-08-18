import { execFile } from "node:child_process";
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

import { PAGE_MAX, WEBP_TARGET_LONG_EDGE } from "./constants.ts";
import { parseMushafSvgRootViewBox } from "./mushaf-parser.ts";
import { resolveAssetPaths, type AssetPathOptions } from "./paths.ts";
import { computeRasterGeometry } from "./raster.ts";
import type { MushafManifest, MushafPageLayout, MushafSvgRect } from "./types.ts";
import {
  allPageNumbers,
  isFinitePositiveRect,
  padPage,
  rectToViewBox,
  uniqueSortedPages,
} from "./utils.ts";

const execFileAsync = promisify(execFile);

export type ValidateMushafAssetOptions = AssetPathOptions & {
  pages?: number[];
  allowPartial?: boolean;
  validateWebp?: boolean;
};

export type ValidationResult = {
  ok: boolean;
  errors: string[];
  warnings: string[];
  stats: {
    checkedPages: number;
    svgBytes: number;
    layoutBytes: number;
    webpBytes: number;
  };
};

const readJson = async <T>(filePath: string): Promise<T> => {
  const text = await readFile(filePath, "utf8");
  return JSON.parse(text) as T;
};

const rectWithin = (inner: MushafSvgRect, outer: MushafSvgRect, tolerance = 0.05) =>
  inner.x >= outer.x - tolerance &&
  inner.y >= outer.y - tolerance &&
  inner.x + inner.width <= outer.x + outer.width + tolerance &&
  inner.y + inner.height <= outer.y + outer.height + tolerance;

const sameRect = (a: MushafSvgRect, b: MushafSvgRect, tolerance = 0.001) =>
  Math.abs(a.x - b.x) <= tolerance &&
  Math.abs(a.y - b.y) <= tolerance &&
  Math.abs(a.width - b.width) <= tolerance &&
  Math.abs(a.height - b.height) <= tolerance;

const validateLayout = (
  page: number,
  layout: MushafPageLayout,
  errors: string[],
  warnings: string[],
) => {
  if (layout.schemaVersion !== 1) {
    errors.push(`${padPage(page)}.json: schemaVersion must be 1.`);
  }
  if (layout.page !== page) {
    errors.push(`${padPage(page)}.json: page field is ${layout.page}, expected ${page}.`);
  }
  if (!isFinitePositiveRect(layout.contentViewBox)) {
    errors.push(`${padPage(page)}.json: invalid contentViewBox.`);
  }
  if (!layout.renderViewBox || !isFinitePositiveRect(layout.renderViewBox)) {
    errors.push(`${padPage(page)}.json: invalid renderViewBox.`);
  }
  if (!Array.isArray(layout.verseBoxes) || layout.verseBoxes.length === 0) {
    errors.push(`${padPage(page)}.json: verseBoxes is empty.`);
    return;
  }

  for (const [index, box] of layout.verseBoxes.entries()) {
    if (!/^\d+:\d+$/.test(box.verseKey)) {
      errors.push(`${padPage(page)}.json: verseBoxes[${index}] has invalid verseKey.`);
    }
    if (!Number.isInteger(box.lineNumber) || box.lineNumber <= 0) {
      errors.push(`${padPage(page)}.json: verseBoxes[${index}] has invalid lineNumber.`);
    }
    if (!isFinitePositiveRect(box)) {
      errors.push(`${padPage(page)}.json: verseBoxes[${index}] has invalid rect.`);
    } else if (!rectWithin(box, layout.contentViewBox)) {
      warnings.push(`${padPage(page)}.json: verseBoxes[${index}] is outside contentViewBox.`);
    }
  }

  for (const [index, box] of layout.sectionHeaderBoxes.entries()) {
    if (!Number.isInteger(box.chapterId) || box.chapterId <= 0) {
      errors.push(`${padPage(page)}.json: sectionHeaderBoxes[${index}] has invalid chapterId.`);
    }
    if (!isFinitePositiveRect(box)) {
      errors.push(`${padPage(page)}.json: sectionHeaderBoxes[${index}] has invalid rect.`);
    } else if (!rectWithin(box, layout.contentViewBox)) {
      warnings.push(
        `${padPage(page)}.json: sectionHeaderBoxes[${index}] is outside contentViewBox.`,
      );
    }
  }
};

const readWebpDimensions = async (filePath: string) => {
  try {
    const { stdout } = await execFileAsync("webpinfo", [filePath], {
      maxBuffer: 1024 * 1024,
    });
    const width = Number(String(stdout).match(/\bWidth:\s*(\d+)/)?.[1]);
    const height = Number(String(stdout).match(/\bHeight:\s*(\d+)/)?.[1]);

    if (!Number.isInteger(width) || !Number.isInteger(height)) {
      throw new Error("missing width/height in webpinfo output");
    }

    return { width, height };
  } catch (error) {
    if (error instanceof Error) {
      const stderr = "stderr" in error ? String(error.stderr ?? "").trim() : "";
      throw new Error(stderr || error.message);
    }
    throw error;
  }
};

export const validateMushafAssets = async (
  options: ValidateMushafAssetOptions = {},
): Promise<ValidationResult> => {
  const paths = resolveAssetPaths(options);
  const errors: string[] = [];
  const warnings: string[] = [];
  const pages = uniqueSortedPages(options.pages ?? allPageNumbers());
  const validateWebp = options.validateWebp ?? true;
  let svgBytes = 0;
  let layoutBytes = 0;
  let webpBytes = 0;

  let manifest: MushafManifest | null = null;
  try {
    manifest = await readJson<MushafManifest>(paths.manifestPath);
    if (manifest.pages !== PAGE_MAX) {
      errors.push(`manifest.json: pages must be ${PAGE_MAX}.`);
    }
    if (manifest.version !== paths.version) {
      errors.push(`manifest.json: version is ${manifest.version}, expected ${paths.version}.`);
    }
    if (manifest.partial && !options.allowPartial) {
      errors.push("manifest.json: partial build cannot be published without --allow-partial.");
    }
    if (manifest.paths.pageSvg !== "pages/{page}.svg") {
      errors.push("manifest.json: paths.pageSvg must be pages/{page}.svg.");
    }
    if (manifest.paths.layout !== "layouts/{page}.json") {
      errors.push("manifest.json: paths.layout must be layouts/{page}.json.");
    }
    if (manifest.paths.webp !== "webp/{page}.webp") {
      errors.push("manifest.json: paths.webp must be webp/{page}.webp.");
    }
    if (manifest.formats?.webp?.path !== "webp/{page}.webp") {
      errors.push("manifest.json: formats.webp.path must be webp/{page}.webp.");
    }
    if (
      manifest.formats?.webp?.quality === undefined ||
      !Number.isFinite(manifest.formats.webp.quality)
    ) {
      errors.push("manifest.json: formats.webp.quality must be a number.");
    }
    if (
      manifest.formats?.webp?.targetLongEdge === undefined ||
      !Number.isFinite(manifest.formats.webp.targetLongEdge)
    ) {
      errors.push("manifest.json: formats.webp.targetLongEdge must be a number.");
    }
  } catch (error) {
    errors.push(
      `manifest.json: ${error instanceof Error ? error.message : String(error)}`,
    );
  }

  try {
    const [pageFiles, layoutFiles, webpFiles] = await Promise.all([
      readdir(paths.pagesDir),
      readdir(paths.layoutsDir),
      validateWebp ? readdir(paths.webpDir) : Promise.resolve([]),
    ]);
    if (!options.allowPartial && pageFiles.filter((file) => file.endsWith(".svg")).length !== PAGE_MAX) {
      errors.push(`pages/: expected ${PAGE_MAX} SVG files.`);
    }
    if (!options.allowPartial && layoutFiles.filter((file) => file.endsWith(".json")).length !== PAGE_MAX) {
      errors.push(`layouts/: expected ${PAGE_MAX} JSON files.`);
    }
    if (
      validateWebp &&
      !options.allowPartial &&
      webpFiles.filter((file) => file.endsWith(".webp")).length !== PAGE_MAX
    ) {
      errors.push(`webp/: expected ${PAGE_MAX} WebP files.`);
    }
  } catch (error) {
    errors.push(`output dirs: ${error instanceof Error ? error.message : String(error)}`);
  }

  for (const page of pages) {
    const svgPath = paths.pageSvgPath(page);
    const layoutPath = paths.layoutPath(page);
    try {
      const [svgText, layout, svgStat, layoutStat] = await Promise.all([
        readFile(svgPath, "utf8"),
        readJson<MushafPageLayout>(layoutPath),
        stat(svgPath),
        stat(layoutPath),
      ]);
      svgBytes += svgStat.size;
      layoutBytes += layoutStat.size;

      if (svgStat.size < 1000) {
        errors.push(`${path.basename(svgPath)}: SVG file looks too small.`);
      }
      validateLayout(page, layout, errors, warnings);

      const readyViewBox = parseMushafSvgRootViewBox(svgText);
      if (!readyViewBox) {
        errors.push(`${path.basename(svgPath)}: missing root viewBox.`);
      } else if (!sameRect(readyViewBox, layout.contentViewBox)) {
        errors.push(
          `${path.basename(svgPath)}: viewBox ${rectToViewBox(
            readyViewBox,
          )} does not match layout contentViewBox ${rectToViewBox(layout.contentViewBox)}.`,
        );
      }

      if (validateWebp) {
        const webpPath = paths.webpPath(page);
        try {
          const webpStat = await stat(webpPath);
          webpBytes += webpStat.size;
          if (webpStat.size < 1000) {
            errors.push(`${path.basename(webpPath)}: WebP file looks too small.`);
          }

          const dimensions = await readWebpDimensions(webpPath);
          const targetLongEdge =
            manifest?.formats?.webp?.targetLongEdge ?? WEBP_TARGET_LONG_EDGE;
          const expected = computeRasterGeometry(
            layout.renderViewBox ?? layout.contentViewBox,
            targetLongEdge,
          );
          if (dimensions.width !== expected.width || dimensions.height !== expected.height) {
            errors.push(
              `${path.basename(webpPath)}: dimensions ${dimensions.width}x${dimensions.height} do not match expected ${expected.width}x${expected.height}.`,
            );
          }
        } catch (error) {
          errors.push(
            `${padPage(page)}.webp: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    } catch (error) {
      errors.push(
        `${padPage(page)}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    stats: {
      checkedPages: pages.length,
      svgBytes,
      layoutBytes,
      webpBytes,
    },
  };
};
