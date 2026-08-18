import {
  DEFAULT_DOWNLOAD_CONCURRENCY,
  PAGE_MAX,
  PAGE_MIN,
  RAW_SVG_BASE_URL,
} from "./constants.ts";
import { downloadRawSvg } from "./downloader.ts";
import { createMushafManifest } from "./manifest.ts";
import { resolveAssetPaths, type AssetPathOptions } from "./paths.ts";
import {
  buildReadyMushafSvgXml,
  optimizeReadyMushafSvgXml,
  parseMushafSvgLayout,
  parseMushafSvgRootViewBox,
} from "./mushaf-parser.ts";
import type { MushafPageLayout } from "./types.ts";
import {
  allPageNumbers,
  ensureDirectory,
  isFinitePositiveRect,
  padPage,
  roundNumber,
  uniqueSortedPages,
  writeJsonFileAtomic,
  writeTextFileAtomic,
} from "./utils.ts";

export type BuildMushafAssetOptions = AssetPathOptions & {
  pages?: number[];
  forceDownload?: boolean;
  optimizeSvg?: boolean;
  concurrency?: number;
  onProgress?: (event: BuildProgressEvent) => void;
};

export type BuildProgressEvent = {
  page: number;
  completed: number;
  total: number;
  outputSvgPath: string;
  outputLayoutPath: string;
};

export type BuildMushafAssetsResult = {
  versionDir: string;
  manifestPath: string;
  pages: number[];
};

const ensureLayoutLooksUsable = (pageLayout: MushafPageLayout) => {
  if (!isFinitePositiveRect(pageLayout.contentViewBox)) {
    throw new Error(`Page ${pageLayout.page} has invalid contentViewBox.`);
  }

  if (pageLayout.verseBoxes.length === 0) {
    throw new Error(`Page ${pageLayout.page} has no verseBoxes.`);
  }
};

const roundRect = <T extends { x: number; y: number; width: number; height: number }>(
  rect: T,
) => ({
  ...rect,
  x: roundNumber(rect.x),
  y: roundNumber(rect.y),
  width: roundNumber(rect.width),
  height: roundNumber(rect.height),
});

const normalizePageLayout = (pageLayout: MushafPageLayout): MushafPageLayout => ({
  ...pageLayout,
  sourceViewBox: pageLayout.sourceViewBox ? roundRect(pageLayout.sourceViewBox) : null,
  contentViewBox: roundRect(pageLayout.contentViewBox),
  renderViewBox: roundRect(pageLayout.renderViewBox),
  sectionHeaderBoxes: pageLayout.sectionHeaderBoxes.map(roundRect),
  verseBoxes: pageLayout.verseBoxes.map(roundRect),
});

const buildOnePage = async (
  page: number,
  options: Required<Pick<BuildMushafAssetOptions, "forceDownload" | "optimizeSvg">>,
  paths: ReturnType<typeof resolveAssetPaths>,
) => {
  const svgXml = await downloadRawSvg({
    page,
    cachePath: paths.rawSvgPath(page),
    url: `${RAW_SVG_BASE_URL}/${padPage(page)}.svg`,
    force: options.forceDownload,
  });
  const layout = parseMushafSvgLayout(svgXml);
  const pageLayout = normalizePageLayout({
    schemaVersion: 1,
    page,
    sourceViewBox: parseMushafSvgRootViewBox(svgXml),
    renderViewBox: layout.contentViewBox,
    ...layout,
  });
  ensureLayoutLooksUsable(pageLayout);

  const readySvgXml = options.optimizeSvg
    ? optimizeReadyMushafSvgXml(
        buildReadyMushafSvgXml(svgXml, pageLayout.contentViewBox),
      )
    : buildReadyMushafSvgXml(svgXml, pageLayout.contentViewBox);

  await writeTextFileAtomic(
    paths.pageSvgPath(page),
    readySvgXml.endsWith("\n") ? readySvgXml : `${readySvgXml}\n`,
  );
  await writeJsonFileAtomic(paths.layoutPath(page), pageLayout);

  return {
    outputSvgPath: paths.pageSvgPath(page),
    outputLayoutPath: paths.layoutPath(page),
  };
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

export const buildMushafAssets = async (
  options: BuildMushafAssetOptions = {},
): Promise<BuildMushafAssetsResult> => {
  const paths = resolveAssetPaths(options);
  const pages = uniqueSortedPages(options.pages ?? allPageNumbers());
  const forceDownload = options.forceDownload ?? false;
  const optimizeSvg = options.optimizeSvg ?? true;
  const concurrency = options.concurrency ?? DEFAULT_DOWNLOAD_CONCURRENCY;

  await ensureDirectory(paths.rawDir);
  await ensureDirectory(paths.pagesDir);
  await ensureDirectory(paths.layoutsDir);

  let completed = 0;
  await runWithConcurrency(pages, concurrency, async (page) => {
    if (page < PAGE_MIN || page > PAGE_MAX) {
      throw new Error(`Page ${page} is outside ${PAGE_MIN}-${PAGE_MAX}.`);
    }

    const result = await buildOnePage(
      page,
      {
        forceDownload,
        optimizeSvg,
      },
      paths,
    );
    completed += 1;
    options.onProgress?.({
      page,
      completed,
      total: pages.length,
      ...result,
    });
  });

  await writeJsonFileAtomic(
    paths.manifestPath,
    createMushafManifest({
      version: paths.version,
      generatedPages: pages.length === PAGE_MAX ? undefined : pages,
    }),
  );

  return {
    versionDir: paths.versionDir,
    manifestPath: paths.manifestPath,
    pages,
  };
};
