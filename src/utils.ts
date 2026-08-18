import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

import { PAGE_MAX, PAGE_MIN, PAGE_PAD_LENGTH } from "./constants.ts";
import type { MushafSvgRect } from "./types.ts";

export const stripBom = (text: string) => text.replace(/^\uFEFF/, "");

export const padPage = (page: number) =>
  page.toString().padStart(PAGE_PAD_LENGTH, "0");

export const assertPageNumber = (page: number) => {
  if (!Number.isInteger(page) || page < PAGE_MIN || page > PAGE_MAX) {
    throw new Error(`Invalid page number: ${page}. Expected ${PAGE_MIN}-${PAGE_MAX}.`);
  }
};

export const allPageNumbers = () =>
  Array.from({ length: PAGE_MAX - PAGE_MIN + 1 }, (_, index) => PAGE_MIN + index);

export const uniqueSortedPages = (pages: number[]) => {
  const unique = [...new Set(pages)].sort((a, b) => a - b);
  unique.forEach(assertPageNumber);
  return unique;
};

export const rectToViewBox = (rect: MushafSvgRect) =>
  `${formatNumber(rect.x)} ${formatNumber(rect.y)} ${formatNumber(rect.width)} ${formatNumber(rect.height)}`;

export const roundNumber = (value: number, precision = 3) => {
  const multiplier = 10 ** precision;
  return Math.round(value * multiplier) / multiplier;
};

export const formatNumber = (value: number) => {
  const rounded = roundNumber(value);
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
};

export const isFinitePositiveRect = (rect: MushafSvgRect) =>
  [rect.x, rect.y, rect.width, rect.height].every(Number.isFinite) &&
  rect.width > 0 &&
  rect.height > 0;

export const ensureDirectory = async (dir: string) => {
  await mkdir(dir, { recursive: true });
};

export const readTextFileIfExists = async (filePath: string) => {
  try {
    return await readFile(filePath, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return null;
    throw error;
  }
};

export const writeTextFileAtomic = async (filePath: string, content: string) => {
  await ensureDirectory(path.dirname(filePath));
  const tempPath = `${filePath}.tmp-${Date.now()}-${Math.random()
    .toString(16)
    .slice(2)}`;
  await writeFile(tempPath, content, "utf8");
  await rename(tempPath, filePath);
};

export const writeJsonFileAtomic = async (filePath: string, value: unknown) => {
  await writeTextFileAtomic(filePath, `${JSON.stringify(value, null, 2)}\n`);
};

export const isNodeError = (error: unknown): error is NodeJS.ErrnoException =>
  error instanceof Error && "code" in error;

export const isSvgXml = (text: string) => {
  const cleaned = stripBom(text).trimStart();
  return cleaned.startsWith("<svg") || cleaned.includes("<svg ");
};

export const resolveMaybeRelative = (root: string, value: string) =>
  path.isAbsolute(value) ? value : path.resolve(root, value);
