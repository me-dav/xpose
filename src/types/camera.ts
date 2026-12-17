export type AspectRatioMode = 'match' | '4:3' | '16:9' | '1:1';

export type FlashSetting = 'off' | 'auto' | 'on';

export type TimerSetting = 0 | 3 | 5 | 10;

export type CameraPosition = 'back' | 'front';

/** A selectable lens shortcut rendered in the bottom deck (e.g. 0.5x / 1x / 2x). */
export interface LensOption {
  /** Short label, e.g. "0.5" or "2". */
  label: string;
  /** Zoom factor relative to the 1x (wide) lens, as shown to the user. */
  displayFactor: number;
  /** Absolute device zoom value to pass to the <Camera zoom /> prop. */
  zoom: number;
}

/** Imported reference photo used as ghost overlay. */
export interface ReferencePhoto {
  uri: string;
  width: number;
  height: number;
}

/**
 * How the reference is drawn over the viewfinder:
 * - outline: only the subject's contour line
 * - cutout: the subject without its background
 * - full: the whole photo
 */
export type GhostMode = 'outline' | 'cutout' | 'full';

/** Progress of lifting the subject out of the current reference photo. */
export type SubjectStatus = 'idle' | 'processing' | 'ready' | 'none' | 'failed' | 'unsupported';

/**
 * Manual "tune" values applied to the camera. Kept as a preset shape so that
 * future named looks (e.g. "Golden Hour", "Tungsten") can be stored and applied.
 */
export interface CameraTunePreset {
  id: string;
  name: string;
  /** Exposure bias in EV. 0 = neutral. */
  exposureBias: number;
  /** White balance temperature in Kelvin, or null for AUTO. */
  whiteBalanceKelvin: number | null;
}

/** Settings persisted between app launches. */
export interface SavedCameraSettings {
  opacity: number;
  aspectMode: AspectRatioMode;
  flash: FlashSetting;
  timer: TimerSetting;
  ghostMode: GhostMode;
  /** GHOST/TUNE panel folded down to its tab row, giving the viewfinder more room. */
  controlsCollapsed: boolean;
  /** Live look (LUT) applied to the viewfinder and saved photos; null = none. */
  lookId: string | null;
  /** Look strength, 0–1. */
  lookIntensity: number;
  /** Show the look on the viewfinder (Blackmagic's "Display LUT"). */
  lookDisplay: boolean;
}

export const DEFAULT_SETTINGS: SavedCameraSettings = {
  opacity: 0.45,
  aspectMode: 'match',
  flash: 'off',
  timer: 0,
  ghostMode: 'outline',
  controlsCollapsed: false,
  lookId: null,
  lookIntensity: 0.85,
  lookDisplay: true,
};

export const NEUTRAL_TUNE: CameraTunePreset = {
  id: 'neutral',
  name: 'Neutral',
  exposureBias: 0,
  whiteBalanceKelvin: null,
};

export const WB_MIN_KELVIN = 2500;
export const WB_MAX_KELVIN = 8000;
