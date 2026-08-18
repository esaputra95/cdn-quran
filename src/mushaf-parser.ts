import {
  CONTENT_VIEWBOX_PADDING,
  MUSHAF_SVG_DEFAULT_CONTENT_VIEWBOX,
  VERSE_BOX_PADDING,
} from "./constants.ts";
import type {
  MushafSurahHeaderBox,
  MushafSvgLayout,
  MushafSvgRect,
  MushafVerseBox,
} from "./types.ts";
import { rectToViewBox, stripBom } from "./utils.ts";

type PathCommand = {
  command: string;
  values: number[];
};

export const parseMushafSvgRootViewBox = (
  svgXml: string,
): MushafSvgRect | null => {
  const match = stripBom(svgXml).match(/<svg\b[^>]*\sviewBox="([^"]+)"/);
  if (!match) return null;

  const [x, y, width, height] = match[1].trim().split(/\s+/).map(Number);
  if ([x, y, width, height].some((value) => !Number.isFinite(value))) {
    return null;
  }

  return { x, y, width, height };
};

const setRootSvgAttribute = (svgXml: string, name: string, value: string) => {
  const svgTagStartIndex = svgXml.indexOf("<svg");
  if (svgTagStartIndex < 0) return svgXml;

  const tagEndIndex = svgXml.indexOf(">", svgTagStartIndex);
  if (tagEndIndex < 0) return svgXml;

  const beforeOpeningTag = svgXml.slice(0, svgTagStartIndex);
  const openingTag = svgXml.slice(svgTagStartIndex, tagEndIndex + 1);
  const rest = svgXml.slice(tagEndIndex + 1);
  const attributePattern = new RegExp(`\\s${name}="[^"]*"`);
  const nextOpeningTag = attributePattern.test(openingTag)
    ? openingTag.replace(attributePattern, ` ${name}="${value}"`)
    : openingTag.replace("<svg", `<svg ${name}="${value}"`);

  return `${beforeOpeningTag}${nextOpeningTag}${rest}`;
};

const stripNonQuranicGroups = (svgXml: string) =>
  svgXml.replace(/\s*<g id="md-non-quranic-[\s\S]*?<\/g>/g, "");

export const buildReadyMushafSvgXml = (
  svgXml: string,
  contentViewBox: MushafSvgRect,
) =>
  setRootSvgAttribute(
    setRootSvgAttribute(
      setRootSvgAttribute(
        stripNonQuranicGroups(stripBom(svgXml)),
        "viewBox",
        rectToViewBox(contentViewBox),
      ),
      "preserveAspectRatio",
      "xMidYMid meet",
    ),
    "overflow",
    "hidden",
  );

export const optimizeReadyMushafSvgXml = (svgXml: string) =>
  stripBom(svgXml)
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/>\s+</g, "><")
    .trim();

const parsePathCommands = (pathData: string): PathCommand[] => {
  const tokens =
    pathData.match(/[a-zA-Z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
  const commands: PathCommand[] = [];
  let index = 0;
  let command = "";

  const paramCount = (cmd: string) => {
    switch (cmd.toLowerCase()) {
      case "h":
      case "v":
        return 1;
      case "m":
      case "l":
      case "t":
        return 2;
      case "s":
      case "q":
        return 4;
      case "c":
        return 6;
      case "a":
        return 7;
      case "z":
        return 0;
      default:
        return 0;
    }
  };

  while (index < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[index])) {
      command = tokens[index++];
    }

    const count = paramCount(command);
    if (!command || count === 0) {
      commands.push({ command, values: [] });
      continue;
    }

    while (index < tokens.length && !/^[a-zA-Z]$/.test(tokens[index])) {
      const values = tokens.slice(index, index + count).map((value) => Number(value));

      if (values.length < count || values.some(Number.isNaN)) break;

      commands.push({ command, values });
      index += count;

      if (command === "M") command = "L";
      if (command === "m") command = "l";
    }
  }

  return commands;
};

const bboxFromPathData = (pathData: string): MushafSvgRect | null => {
  const commands = parsePathCommands(pathData);
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const include = (px: number, py: number) => {
    minX = Math.min(minX, px);
    minY = Math.min(minY, py);
    maxX = Math.max(maxX, px);
    maxY = Math.max(maxY, py);
  };

  commands.forEach(({ command, values }) => {
    const relative = command === command.toLowerCase();
    const cmd = command.toLowerCase();

    if (cmd === "m" || cmd === "l" || cmd === "t") {
      x = relative ? x + values[0] : values[0];
      y = relative ? y + values[1] : values[1];
      if (cmd === "m") {
        startX = x;
        startY = y;
      }
      include(x, y);
      return;
    }

    if (cmd === "h") {
      x = relative ? x + values[0] : values[0];
      include(x, y);
      return;
    }

    if (cmd === "v") {
      y = relative ? y + values[0] : values[0];
      include(x, y);
      return;
    }

    if (cmd === "c") {
      const points = [
        [values[0], values[1]],
        [values[2], values[3]],
        [values[4], values[5]],
      ];
      points.forEach(([px, py]) =>
        include(relative ? x + px : px, relative ? y + py : py),
      );
      x = relative ? x + values[4] : values[4];
      y = relative ? y + values[5] : values[5];
      return;
    }

    if (cmd === "s" || cmd === "q") {
      const points = [
        [values[0], values[1]],
        [values[2], values[3]],
      ];
      points.forEach(([px, py]) =>
        include(relative ? x + px : px, relative ? y + py : py),
      );
      x = relative ? x + values[2] : values[2];
      y = relative ? y + values[3] : values[3];
      return;
    }

    if (cmd === "a") {
      x = relative ? x + values[5] : values[5];
      y = relative ? y + values[6] : values[6];
      include(x, y);
      return;
    }

    if (cmd === "z") {
      x = startX;
      y = startY;
      include(x, y);
    }
  });

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;

  return {
    x: minX,
    y: minY,
    width: Math.max(0, maxX - minX),
    height: Math.max(0, maxY - minY),
  };
};

const unionRect = (rects: MushafSvgRect[]): MushafSvgRect | null => {
  if (rects.length === 0) return null;

  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));

  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
};

const paddedVerseRect = (rect: MushafSvgRect): MushafSvgRect => ({
  x: Math.max(0, rect.x - VERSE_BOX_PADDING.x),
  y: Math.max(0, rect.y - VERSE_BOX_PADDING.y),
  width: rect.width + VERSE_BOX_PADDING.x * 2,
  height: rect.height + VERSE_BOX_PADDING.y * 2,
});

const pathRectsFromUnit = (unit: string) =>
  [...unit.matchAll(/<path[^>]*\sd="([^"]+)"/g)]
    .map((match) => bboxFromPathData(match[1]))
    .filter((rect): rect is MushafSvgRect => Boolean(rect));

const parseLineTypeRects = (
  svgXml: string,
  lineTypes: string[],
): MushafSvgRect[] => {
  const units = stripBom(svgXml).split(/(?=<g id="md-line-)/g);

  return units
    .filter((unit) => {
      const header = unit.slice(0, unit.indexOf(">") + 1);
      return lineTypes.some((type) => header.includes(`data-type="${type}"`));
    })
    .map((unit) => unionRect(pathRectsFromUnit(unit)))
    .filter((rect): rect is MushafSvgRect => Boolean(rect));
};

export const parseMushafSurahHeaderBoxes = (
  svgXml: string,
): MushafSurahHeaderBox[] => {
  const units = stripBom(svgXml).split(
    /(?=<g id="md-(?:line|word|aya-mark)-)/g,
  );
  const headers: Array<{
    rect: MushafSvgRect;
    lineNumber: number;
    chapterId?: number;
  }> = [];
  let pendingHeaderIndex: number | null = null;

  units.forEach((unit) => {
    const header = unit.slice(0, unit.indexOf(">") + 1);
    const lineNumber = Number(header.match(/data-line-number="(\d+)"/)?.[1] ?? 0);

    if (header.includes('data-type="surah-name"')) {
      const rect = unionRect(pathRectsFromUnit(unit));
      if (rect) {
        headers.push({ rect, lineNumber });
        pendingHeaderIndex = headers.length - 1;
      }
      return;
    }

    if (pendingHeaderIndex === null) return;
    if (
      !header.includes('data-type="text"') &&
      !header.includes('data-type="aya-mark"')
    ) {
      return;
    }

    const chapterId = Number(header.match(/data-surah="(\d+)"/)?.[1]);
    const verseNumber = Number(header.match(/data-aya="(\d+)"/)?.[1]);
    if (!chapterId || verseNumber !== 1) return;

    headers[pendingHeaderIndex].chapterId = chapterId;
    pendingHeaderIndex = null;
  });

  return headers
    .map(({ rect, lineNumber, chapterId }) =>
      chapterId ? { ...rect, chapterId, lineNumber } : null,
    )
    .filter((box): box is MushafSurahHeaderBox => Boolean(box));
};

export const parseMushafVerseBoxes = (svgXml: string): MushafVerseBox[] => {
  const units = stripBom(svgXml).split(/(?=<g id="md-(?:word|aya-mark)-)/g);
  const rectsByVerseLine = new Map<string, MushafSvgRect[]>();

  units.forEach((unit) => {
    const header = unit.slice(0, unit.indexOf(">") + 1);
    if (
      !header.includes('data-type="text"') &&
      !header.includes('data-type="aya-mark"')
    ) {
      return;
    }

    const surah = header.match(/data-surah="(\d+)"/)?.[1];
    const aya = header.match(/data-aya="(\d+)"/)?.[1];
    const lineNumber = header.match(/data-line-number="(\d+)"/)?.[1];
    if (!surah || !aya || !lineNumber) return;

    const pathRects = pathRectsFromUnit(unit);
    const rect = unionRect(pathRects);
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    const verseKey = `${Number(surah)}:${Number(aya)}`;
    const key = `${verseKey}:${Number(lineNumber)}`;
    const existing = rectsByVerseLine.get(key) ?? [];
    existing.push(rect);
    rectsByVerseLine.set(key, existing);
  });

  return [...rectsByVerseLine.entries()]
    .map(([key, rects]) => {
      const [chapter, verse, lineNumber] = key.split(":");
      const rect = unionRect(rects);
      if (!rect) return null;

      return {
        ...paddedVerseRect(rect),
        verseKey: `${chapter}:${verse}`,
        lineNumber: Number(lineNumber),
      };
    })
    .filter((box): box is MushafVerseBox => Boolean(box));
};

export const parseMushafContentViewBox = (
  svgXml: string,
  verseBoxes = parseMushafVerseBoxes(svgXml),
): MushafSvgRect => {
  const sectionHeaderRects = parseLineTypeRects(svgXml, [
    "surah-name",
    "bismillah",
  ]);
  const textRect = unionRect([...verseBoxes, ...sectionHeaderRects]);

  if (!textRect) {
    return MUSHAF_SVG_DEFAULT_CONTENT_VIEWBOX;
  }

  return {
    x: Math.max(0, textRect.x - CONTENT_VIEWBOX_PADDING.x),
    y: Math.max(0, textRect.y - CONTENT_VIEWBOX_PADDING.y),
    width: textRect.width + CONTENT_VIEWBOX_PADDING.x * 2,
    height: textRect.height + CONTENT_VIEWBOX_PADDING.y * 2,
  };
};

export const parseMushafSvgLayout = (svgXml: string): MushafSvgLayout => {
  const verseBoxes = parseMushafVerseBoxes(svgXml);
  const sectionHeaderBoxes = parseMushafSurahHeaderBoxes(svgXml);

  return {
    verseBoxes,
    sectionHeaderBoxes,
    contentViewBox: parseMushafContentViewBox(svgXml, verseBoxes),
  };
};
