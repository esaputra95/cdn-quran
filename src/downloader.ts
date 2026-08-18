import path from "node:path";

import {
  DEFAULT_DOWNLOAD_RETRIES,
  DEFAULT_DOWNLOAD_TIMEOUT_MS,
  RAW_SVG_BASE_URL,
} from "./constants.ts";
import { ensureDirectory, isSvgXml, readTextFileIfExists, stripBom, writeTextFileAtomic } from "./utils.ts";

export type DownloadRawSvgOptions = {
  page: number;
  cachePath: string;
  url?: string;
  force?: boolean;
  retries?: number;
  timeoutMs?: number;
};

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const rawSvgUrlForPage = (page: number) =>
  `${RAW_SVG_BASE_URL}/${page.toString().padStart(3, "0")}.svg`;

const fetchTextWithTimeout = async (url: string, timeoutMs: number) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} ${response.statusText}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timeout);
  }
};

export const downloadRawSvg = async ({
  page,
  cachePath,
  url = rawSvgUrlForPage(page),
  force = false,
  retries = DEFAULT_DOWNLOAD_RETRIES,
  timeoutMs = DEFAULT_DOWNLOAD_TIMEOUT_MS,
}: DownloadRawSvgOptions) => {
  if (!force) {
    const cached = await readTextFileIfExists(cachePath);
    if (cached && isSvgXml(cached)) {
      return stripBom(cached);
    }
  }

  await ensureDirectory(path.dirname(cachePath));

  let lastError: unknown = null;
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const svgXml = stripBom(await fetchTextWithTimeout(url, timeoutMs));
      if (!isSvgXml(svgXml)) {
        throw new Error(`Downloaded page ${page} is not valid SVG XML.`);
      }
      await writeTextFileAtomic(cachePath, svgXml.endsWith("\n") ? svgXml : `${svgXml}\n`);
      return svgXml;
    } catch (error) {
      lastError = error;
      if (attempt < retries) {
        await sleep(400 * attempt);
      }
    }
  }

  throw new Error(
    `Failed to download raw SVG page ${page} from ${url}: ${
      lastError instanceof Error ? lastError.message : String(lastError)
    }`,
  );
};
