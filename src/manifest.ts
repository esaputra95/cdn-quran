import {
  ASSET_VERSION,
  CONTENT_VIEWBOX_PADDING,
  PAGE_MAX,
  PAGE_MIN,
  RAW_SVG_BASE_URL,
  SOURCE_REPOSITORY,
  VERSE_BOX_PADDING,
  WEBP_CACHE_KEY,
  WEBP_MAX_WIDTH,
  WEBP_QUALITY,
  WEBP_TARGET_LONG_EDGE,
} from "./constants.ts";
import type { MushafManifest } from "./types.ts";

export type ManifestOptions = {
  version?: string;
  generatedAt?: string;
  generatedPages?: number[];
};

export const createMushafManifest = ({
  version = ASSET_VERSION,
  generatedAt = new Date().toISOString(),
  generatedPages,
}: ManifestOptions = {}): MushafManifest => {
  const isPartial =
    Array.isArray(generatedPages) &&
    (generatedPages.length !== PAGE_MAX ||
      generatedPages.some((page, index) => page !== index + 1));

  return {
    version,
    source: {
      ...SOURCE_REPOSITORY,
      rawBaseUrl: RAW_SVG_BASE_URL,
    },
    pages: PAGE_MAX,
    basePath: `quran-mushaf/${version}`,
    paths: {
      pageSvg: "pages/{page}.svg",
      layout: "layouts/{page}.json",
      webp: "webp/{page}.webp",
    },
    formats: {
      svg: {
        path: "pages/{page}.svg",
      },
      layout: {
        path: "layouts/{page}.json",
      },
      webp: {
        path: "webp/{page}.webp",
        quality: WEBP_QUALITY,
        targetLongEdge: WEBP_TARGET_LONG_EDGE,
        maxWidth: WEBP_MAX_WIDTH,
        maxHeight: WEBP_TARGET_LONG_EDGE,
        cacheKey: WEBP_CACHE_KEY,
        renderViewBox: "layout.renderViewBox",
        dimensionPolicy: "preserve-viewbox-aspect",
        background: "white",
      },
    },
    pageFormat: {
      padding: 3,
      min: PAGE_MIN,
      max: PAGE_MAX,
    },
    cropPolicy: {
      type: "content-union",
      contentPadding: CONTENT_VIEWBOX_PADDING,
      verseBoxPadding: VERSE_BOX_PADDING,
      includes: [
        "verseBoxes",
        "sectionHeaderBoxes",
        "bismillah",
        "required-mushaf-decoration",
      ],
    },
    generatedAt,
    ...(isPartial ? { partial: true, generatedPages } : {}),
  };
};
