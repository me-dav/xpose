import type { CameraDevice } from 'react-native-vision-camera';

import type { LensOption } from '../types/camera';

const EPSILON = 0.01;

function hasPhysical(device: CameraDevice, type: string): boolean {
  return device.physicalDevices.some((d) => d.type === type);
}

/**
 * The zoom value that corresponds to the "1x" (wide-angle) lens.
 * On virtual devices that include an ultra-wide lens, the native zoom scale may
 * start at the ultra-wide (zoom 1 == 0.5x); in that case the first lens switch
 * factor is the wide lens. If the device already reports a normalized range
 * (minZoom < 1), 1 is the neutral zoom.
 */
export function getNeutralZoom(device: CameraDevice): number {
  const hasUltraWide = hasPhysical(device, 'ultra-wide-angle');
  if (hasUltraWide && device.minZoom >= 1 - EPSILON && device.zoomLensSwitchFactors.length > 0) {
    const first = device.zoomLensSwitchFactors[0];
    if (first > device.minZoom + EPSILON) return first;
  }
  return Math.min(device.maxZoom, Math.max(device.minZoom, 1));
}

function formatFactor(f: number): string {
  const rounded = Math.round(f * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1).replace(/^0/, '');
}

/** Builds the lens shortcuts (0.5x / 1x / 2x / tele) supported by the device. */
export function computeLensOptions(device: CameraDevice | undefined): LensOption[] {
  if (!device) return [];
  const neutral = getNeutralZoom(device);
  const toZoom = (display: number) => display * neutral;
  const inRange = (z: number) => z >= device.minZoom - EPSILON && z <= device.maxZoom + EPSILON;

  const displays = new Set<number>();

  // Ultra-wide: either its own physical lens or whatever the minimum zoom gives us.
  const minDisplay = device.minZoom / neutral;
  if (minDisplay < 1 - EPSILON) displays.add(Math.max(0.5, Math.round(minDisplay * 10) / 10));

  displays.add(1);
  if (inRange(toZoom(2))) displays.add(2);

  // Telephoto lens switch factors (e.g. 3x / 5x) beyond 2x.
  for (const factor of device.zoomLensSwitchFactors) {
    const display = Math.round((factor / neutral) * 10) / 10;
    if (display > 2 + EPSILON && inRange(factor)) displays.add(display);
  }

  return [...displays]
    .sort((a, b) => a - b)
    .map((display) => {
      const zoom = Math.min(device.maxZoom, Math.max(device.minZoom, toZoom(display)));
      return { label: formatFactor(display), displayFactor: display, zoom };
    });
}
