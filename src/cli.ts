import { parseArgs } from "node:util";

import { DEFAULT_DOWNLOAD_CONCURRENCY } from "./constants.ts";
import { uniqueSortedPages } from "./utils.ts";

export const parsePageList = (value: string) => {
  const pages: number[] = [];

  for (const part of value.split(",")) {
    const trimmed = part.trim();
    if (!trimmed) continue;

    const rangeMatch = trimmed.match(/^(\d+)-(\d+)$/);
    if (rangeMatch) {
      const start = Number(rangeMatch[1]);
      const end = Number(rangeMatch[2]);
      const step = start <= end ? 1 : -1;
      for (let page = start; page !== end + step; page += step) {
        pages.push(page);
      }
      continue;
    }

    pages.push(Number(trimmed));
  }

  if (pages.some((page) => !Number.isInteger(page))) {
    throw new Error(`Invalid --pages value: ${value}`);
  }

  return uniqueSortedPages(pages);
};

export const readCommonArgs = () => {
  const { values } = parseArgs({
    options: {
      pages: { type: "string" },
      version: { type: "string" },
      "raw-dir": { type: "string" },
      "dist-dir": { type: "string" },
      "allow-partial": { type: "boolean", default: false },
      force: { type: "boolean", default: false },
      concurrency: { type: "string" },
      "no-optimize": { type: "boolean", default: false },
      quality: { type: "string" },
      "target-long-edge": { type: "string" },
      "no-webp": { type: "boolean", default: false },
      "target-dir": { type: "string" },
      "dry-run": { type: "boolean", default: false },
    },
    allowPositionals: true,
  });

  return {
    pages: values.pages ? parsePageList(values.pages) : undefined,
    version: values.version,
    rawDir: values["raw-dir"],
    distDir: values["dist-dir"],
    allowPartial: values["allow-partial"] ?? false,
    force: values.force ?? false,
    concurrency: values.concurrency
      ? Number(values.concurrency)
      : DEFAULT_DOWNLOAD_CONCURRENCY,
    optimizeSvg: !(values["no-optimize"] ?? false),
    quality: values.quality ? Number(values.quality) : undefined,
    targetLongEdge: values["target-long-edge"]
      ? Number(values["target-long-edge"])
      : undefined,
    validateWebp: !(values["no-webp"] ?? false),
    targetDir: values["target-dir"],
    dryRun: values["dry-run"] ?? false,
  };
};
