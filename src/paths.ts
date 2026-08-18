import path from "node:path";
import { fileURLToPath } from "node:url";

import { ASSET_VERSION } from "./constants.ts";
import { padPage, resolveMaybeRelative } from "./utils.ts";

const filename = fileURLToPath(import.meta.url);
const dirname = path.dirname(filename);

export const PROJECT_ROOT = path.resolve(dirname, "..");

export type AssetPathOptions = {
  version?: string;
  rawDir?: string;
  distDir?: string;
};

export const resolveAssetPaths = (options: AssetPathOptions = {}) => {
  const version = options.version ?? ASSET_VERSION;
  const rawDir = resolveMaybeRelative(
    PROJECT_ROOT,
    options.rawDir ?? path.join("raw", "SVG V1.0"),
  );
  const distRoot = resolveMaybeRelative(
    PROJECT_ROOT,
    options.distDir ?? path.join("dist", "quran-mushaf"),
  );
  const versionDir = path.join(distRoot, version);
  const pagesDir = path.join(versionDir, "pages");
  const layoutsDir = path.join(versionDir, "layouts");
  const webpDir = path.join(versionDir, "webp");

  return {
    projectRoot: PROJECT_ROOT,
    version,
    rawDir,
    distRoot,
    versionDir,
    pagesDir,
    layoutsDir,
    webpDir,
    manifestPath: path.join(versionDir, "manifest.json"),
    rawSvgPath: (page: number) => path.join(rawDir, `${padPage(page)}.svg`),
    pageSvgPath: (page: number) => path.join(pagesDir, `${padPage(page)}.svg`),
    layoutPath: (page: number) => path.join(layoutsDir, `${padPage(page)}.json`),
    webpPath: (page: number) => path.join(webpDir, `${padPage(page)}.webp`),
  };
};
