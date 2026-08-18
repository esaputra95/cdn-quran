export type MushafSvgRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type MushafVerseBox = MushafSvgRect & {
  verseKey: string;
  lineNumber: number;
};

export type MushafSurahHeaderBox = MushafSvgRect & {
  chapterId: number;
  lineNumber: number;
};

export type MushafSvgLayout = {
  contentViewBox: MushafSvgRect;
  sectionHeaderBoxes: MushafSurahHeaderBox[];
  verseBoxes: MushafVerseBox[];
};

export type MushafPageLayout = MushafSvgLayout & {
  schemaVersion: 1;
  page: number;
  sourceViewBox: MushafSvgRect | null;
  renderViewBox: MushafSvgRect;
};

export type MushafManifest = {
  version: string;
  source: {
    name: string;
    url: string;
    svgVersion: string;
    rawBaseUrl: string;
  };
  pages: number;
  basePath: string;
  paths: {
    pageSvg: string;
    layout: string;
    webp: string;
  };
  formats: {
    svg: {
      path: string;
    };
    layout: {
      path: string;
    };
    webp: {
      path: string;
      quality: number;
      targetLongEdge: number;
      maxWidth: number;
      maxHeight: number;
      cacheKey: string;
      renderViewBox: "layout.renderViewBox";
      dimensionPolicy: "preserve-viewbox-aspect";
      background: "white";
    };
  };
  pageFormat: {
    padding: number;
    min: number;
    max: number;
  };
  cropPolicy: {
    type: "content-union";
    contentPadding: {
      x: number;
      y: number;
    };
    verseBoxPadding: {
      x: number;
      y: number;
    };
    includes: string[];
  };
  generatedAt: string;
  partial?: boolean;
  generatedPages?: number[];
};
