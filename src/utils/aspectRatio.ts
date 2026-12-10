import type { AspectRatioMode, ReferencePhoto } from '../types/camera';

/**
 * All ratios are expressed as width / height of the final (portrait) photo.
 * e.g. 4:3 portrait -> 3/4 = 0.75.
 */
const PORTRAIT_RATIOS: Record<Exclude<AspectRatioMode, 'match'>, number> = {
  '4:3': 3 / 4,
  '16:9': 9 / 16,
  '1:1': 1,
};

export function getTargetRatioValue(
  mode: AspectRatioMode,
  referencePhoto: ReferencePhoto | null | undefined,
): number {
  if (mode === 'match') {
    if (referencePhoto && referencePhoto.width > 0 && referencePhoto.height > 0) {
      return referencePhoto.width / referencePhoto.height;
    }
    return PORTRAIT_RATIOS['4:3'];
  }
  return PORTRAIT_RATIOS[mode];
}

export interface Frame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Largest frame of `ratio` (w/h) that fits centered inside the container. */
export function computeViewfinderFrame(
  containerWidth: number,
  containerHeight: number,
  ratio: number,
): Frame {
  if (containerWidth <= 0 || containerHeight <= 0 || !(ratio > 0)) {
    return { x: 0, y: 0, width: Math.max(0, containerWidth), height: Math.max(0, containerHeight) };
  }
  const containerRatio = containerWidth / containerHeight;
  let width: number;
  let height: number;
  if (containerRatio > ratio) {
    height = containerHeight;
    width = height * ratio;
  } else {
    width = containerWidth;
    height = width / ratio;
  }
  return {
    x: (containerWidth - width) / 2,
    y: (containerHeight - height) / 2,
    width,
    height,
  };
}

export interface CropRect {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

/** Largest centered crop of `targetRatio` (w/h) inside an image, in integer pixels. */
export function computeCenterCrop(
  imageWidth: number,
  imageHeight: number,
  targetRatio: number,
): CropRect {
  const frame = computeViewfinderFrame(imageWidth, imageHeight, targetRatio);
  const width = Math.max(1, Math.min(imageWidth, Math.floor(frame.width)));
  const height = Math.max(1, Math.min(imageHeight, Math.floor(frame.height)));
  return {
    originX: Math.max(0, Math.floor((imageWidth - width) / 2)),
    originY: Math.max(0, Math.floor((imageHeight - height) / 2)),
    width,
    height,
  };
}

export function ratiosAreClose(a: number, b: number, tolerance = 0.01): boolean {
  return Math.abs(a - b) <= tolerance;
}
