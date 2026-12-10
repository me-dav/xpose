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
}

export const DEFAULT_SETTINGS: SavedCameraSettings = {
  opacity: 0.45,
  aspectMode: 'match',
  flash: 'off',
  timer: 0,
};

export const NEUTRAL_TUNE: CameraTunePreset = {
  id: 'neutral',
  name: 'Neutral',
  exposureBias: 0,
  whiteBalanceKelvin: null,
};

export const WB_MIN_KELVIN = 2500;
export const WB_MAX_KELVIN = 8000;
