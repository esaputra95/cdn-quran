import { WEBP_TARGET_LONG_EDGE } from "./constants.ts";
import type { MushafSvgRect } from "./types.ts";

export type RasterGeometry = {
  width: number;
  height: number;
  cropX: number;
  cropY: number;
  cropWidth: number;
  cropHeight: number;
  thumbnailSize: number;
};

export const computeRasterGeometry = (
  viewBox: MushafSvgRect,
  targetLongEdge = WEBP_TARGET_LONG_EDGE,
): RasterGeometry => {
  const aspectRatio = viewBox.width / viewBox.height;

  if (!Number.isFinite(aspectRatio) || aspectRatio <= 0) {
    throw new Error(`Invalid viewBox aspect ratio: ${JSON.stringify(viewBox)}`);
  }

  if (aspectRatio <= 1) {
    const width = Math.round(targetLongEdge * aspectRatio);
    return {
      width,
      height: targetLongEdge,
      cropX: Math.floor((targetLongEdge - width) / 2),
      cropY: 0,
      cropWidth: width,
      cropHeight: targetLongEdge,
      thumbnailSize: targetLongEdge,
    };
  }

  const height = Math.round(targetLongEdge / aspectRatio);
  return {
    width: targetLongEdge,
    height,
    cropX: 0,
    cropY: Math.floor((targetLongEdge - height) / 2),
    cropWidth: targetLongEdge,
    cropHeight: height,
    thumbnailSize: targetLongEdge,
  };
};
