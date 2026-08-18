export const ASSET_VERSION = "v1";
export const PAGE_MIN = 1;
export const PAGE_MAX = 604;
export const PAGE_PAD_LENGTH = 3;

export const RAW_SVG_BASE_URL =
  "https://raw.githubusercontent.com/mushafdatabase/MushafDatabase-Ligature-Based-SVG/main/SVG%20V1.0";

export const SOURCE_REPOSITORY = {
  name: "MushafDatabase-Ligature-Based-SVG",
  url: "https://github.com/mushafdatabase/MushafDatabase-Ligature-Based-SVG",
  svgVersion: "SVG V1.0",
};

export const MUSHAF_SVG_DEFAULT_CONTENT_VIEWBOX = {
  x: 14,
  y: 74,
  width: 354,
  height: 415,
};

export const CONTENT_VIEWBOX_PADDING = {
  x: 1.6,
  y: 1.6,
};

export const VERSE_BOX_PADDING = {
  x: 2.4,
  y: 2.2,
};

export const REQUIRED_VISUAL_QA_PAGES = [1, 2, 3, 22, 255, 582, 604] as const;

export const WEBP_QUALITY = 92;
export const WEBP_TARGET_LONG_EDGE = 1800;
export const WEBP_MAX_WIDTH = 1200;
export const WEBP_CACHE_KEY = `webp-${ASSET_VERSION}-q${WEBP_QUALITY}`;
export const DEFAULT_WEBP_CONCURRENCY = 2;

export const DEFAULT_DOWNLOAD_RETRIES = 3;
export const DEFAULT_DOWNLOAD_TIMEOUT_MS = 30000;
export const DEFAULT_DOWNLOAD_CONCURRENCY = 4;
