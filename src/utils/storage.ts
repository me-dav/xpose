import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  DEFAULT_SETTINGS,
  type AspectRatioMode,
  type FlashSetting,
  type GhostMode,
  type SavedCameraSettings,
  type TimerSetting,
} from '../types/camera';

const STORAGE_KEY = '@xpose/settings/v1';

const ASPECT_MODES: readonly AspectRatioMode[] = ['match', '4:3', '16:9', '1:1'];
const FLASH_MODES: readonly FlashSetting[] = ['off', 'auto', 'on'];
const TIMERS: readonly TimerSetting[] = [0, 3, 5, 10];
const GHOST_MODES: readonly GhostMode[] = ['outline', 'cutout', 'full'];

function sanitize(raw: unknown): SavedCameraSettings {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_SETTINGS };
  const r = raw as Record<string, unknown>;
  const opacity =
    typeof r.opacity === 'number' && Number.isFinite(r.opacity)
      ? Math.min(1, Math.max(0, r.opacity))
      : DEFAULT_SETTINGS.opacity;
  const aspectMode = ASPECT_MODES.includes(r.aspectMode as AspectRatioMode)
    ? (r.aspectMode as AspectRatioMode)
    : DEFAULT_SETTINGS.aspectMode;
  const flash = FLASH_MODES.includes(r.flash as FlashSetting)
    ? (r.flash as FlashSetting)
    : DEFAULT_SETTINGS.flash;
  const timer = TIMERS.includes(r.timer as TimerSetting)
    ? (r.timer as TimerSetting)
    : DEFAULT_SETTINGS.timer;
  const ghostMode = GHOST_MODES.includes(r.ghostMode as GhostMode)
    ? (r.ghostMode as GhostMode)
    : DEFAULT_SETTINGS.ghostMode;
  const controlsCollapsed =
    typeof r.controlsCollapsed === 'boolean'
      ? r.controlsCollapsed
      : DEFAULT_SETTINGS.controlsCollapsed;
  const lookId =
    typeof r.lookId === 'string' && r.lookId.length > 0 ? r.lookId : DEFAULT_SETTINGS.lookId;
  const lookIntensity =
    typeof r.lookIntensity === 'number' && Number.isFinite(r.lookIntensity)
      ? Math.min(1, Math.max(0, r.lookIntensity))
      : DEFAULT_SETTINGS.lookIntensity;
  const lookDisplay =
    typeof r.lookDisplay === 'boolean' ? r.lookDisplay : DEFAULT_SETTINGS.lookDisplay;
  return {
    opacity,
    aspectMode,
    flash,
    timer,
    ghostMode,
    controlsCollapsed,
    lookId,
    lookIntensity,
    lookDisplay,
  };
}

export async function loadSettings(): Promise<SavedCameraSettings> {
  try {
    const json = await AsyncStorage.getItem(STORAGE_KEY);
    if (!json) return { ...DEFAULT_SETTINGS };
    return sanitize(JSON.parse(json));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function saveSettings(settings: SavedCameraSettings): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(sanitize(settings)));
  } catch {
    // Persisting preferences is best-effort; ignore write failures.
  }
}
