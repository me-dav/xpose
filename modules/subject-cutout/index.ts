import { requireOptionalNativeModule } from 'expo';

/** Transparent PNGs with the same canvas (aspect ratio) as the reference photo. */
export interface SubjectCutoutResult {
  /** The subject's pixels with the background removed. */
  cutoutUri: string;
  /** A light contour line (with a soft dark halo) around the subject. */
  outlineUri: string;
  width: number;
  height: number;
}

interface SubjectCutoutNativeModule {
  isSupported(): boolean;
  cutoutAsync(uri: string, maxDimension: number): Promise<SubjectCutoutResult | null>;
}

// iOS only (Vision); null on Android/web or in a build without the native module.
const native = requireOptionalNativeModule<SubjectCutoutNativeModule>('SubjectCutout');

/** True when on-device subject lifting is available (iOS 17+). */
export function isSubjectCutoutSupported(): boolean {
  try {
    return native?.isSupported() ?? false;
  } catch {
    return false;
  }
}

/**
 * Lifts the main subject out of a local photo. Resolves to null when no subject is found or the
 * feature is unsupported; rejects if the photo cannot be processed.
 */
export async function cutoutSubjectAsync(
  uri: string,
  maxDimension = 1600,
): Promise<SubjectCutoutResult | null> {
  if (!native || !isSubjectCutoutSupported()) return null;
  return native.cutoutAsync(uri, maxDimension);
}
