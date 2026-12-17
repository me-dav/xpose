import { requireOptionalNativeModule } from 'expo';

/** PHYSIQUE strength: local contrast + detail, limited to the person when one is found. */
export type PhysiqueLevel = 'off' | 'soft' | 'hard';

/**
 * Where a look's LUT lives: `builtin:<NAME>` for the `.cube` files shipped in the app, or a
 * `file://` URI for one the user imported.
 */
export type LutRef = string;

export interface LookPreview {
  /** The photo with PHYSIQUE applied (or unchanged when PHYSIQUE is off). */
  baseUri: string;
  /** `base` with the look at full strength; absent when no look is selected. */
  gradedUri?: string;
  width: number;
  height: number;
  /** Whether PHYSIQUE was limited to a person (false = applied to the whole photo). */
  personFound?: boolean;
}

export interface LookRenderResult {
  uri: string;
  width: number;
  height: number;
  personFound?: boolean;
}

interface PhotoLookNativeModule {
  renderPreviewAsync(
    uri: string,
    options: { lut: LutRef | null; physique: PhysiqueLevel; maxDimension: number },
  ): Promise<LookPreview>;
  renderAsync(
    uri: string,
    options: { lut: LutRef | null; intensity: number; physique: PhysiqueLevel; quality: number },
  ): Promise<LookRenderResult>;
  inspectLutAsync(uri: string): Promise<{ size: number; title?: string }>;
  exportLutAsync(lut: LutRef): Promise<string>;
  lutImageAsync(lut: LutRef): Promise<{ uri: string; size: number }>;
}

// iOS only (Core Image); null on Android/web or in a build without the native module.
const native = requireOptionalNativeModule<PhotoLookNativeModule>('PhotoLook');

function requireNative(): PhotoLookNativeModule {
  if (!native) throw new Error('Looks need the Xpose iOS build');
  return native;
}

export function isPhotoLookAvailable(): boolean {
  return native != null;
}

/** Small preview renders for the editor (see {@link LookPreview}). */
export function renderLookPreviewAsync(
  uri: string,
  lut: LutRef | null,
  physique: PhysiqueLevel,
  maxDimension = 1600,
): Promise<LookPreview> {
  return requireNative().renderPreviewAsync(uri, { lut, physique, maxDimension });
}

/** Full-resolution JPEG with PHYSIQUE, then the look mixed in by `intensity` (0–1). */
export function renderLookAsync(
  uri: string,
  options: { lut: LutRef | null; intensity: number; physique: PhysiqueLevel; quality?: number },
): Promise<LookRenderResult> {
  return requireNative().renderAsync(uri, {
    lut: options.lut,
    intensity: Math.min(1, Math.max(0, options.intensity)),
    physique: options.physique,
    quality: options.quality ?? 0.95,
  });
}

/** Validates a `.cube` file; rejects with a readable message when it can't be used. */
export function inspectLutAsync(uri: string): Promise<{ size: number; title?: string }> {
  return requireNative().inspectLutAsync(uri);
}

/** A shareable `.cube` file for the look (e.g. for Blackmagic Camera). */
export function exportLutAsync(lut: LutRef): Promise<string> {
  return requireNative().exportLutAsync(lut);
}

/** The LUT as a PNG strip (size² × size) for the live camera shader. */
export function lutImageAsync(lut: LutRef): Promise<{ uri: string; size: number }> {
  return requireNative().lutImageAsync(lut);
}
