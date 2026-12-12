# Xpose

A pose-matching camera for iPhone. Import a reference photo, lay it over the live viewfinder as a semi-transparent "ghost", line yourself (or your subject) up, and shoot. Dark, tactile, retro-camera UI.

Built with Expo SDK 58, React Native 0.88, TypeScript and `react-native-vision-camera` v5.

## Features

- **Ghost overlay**: import any photo, then drag and pinch to align it. Set opacity from 0 to 100%, flip it horizontally, reset it, or lock it in place.
- **Subject-only ghost** (iOS 17+): on import, the subject is lifted out of the photo on-device (Vision). The ghost can show just its **OUTLINE** (default), the **CUTOUT** without background, or the **FULL** photo. On older iOS, or when no subject is found, the ghost falls back to FULL.
- **Clean capture**: the overlay is never in the saved photo. The shot is center-cropped to the active ratio and saved to Apple Photos automatically.
- **Aspect ratios**: `MATCH` (uses the reference photo's ratio), `4:3`, `16:9`, `1:1`.
- **Flash** (`OFF`/`AUTO`/`ON`), **self-timer** (`3s`/`5s`/`10s`, cancel by tapping the shutter again) and **front/back flip**.
- **Lens switcher**: shows `0.5x`/`1x`/`2x` (plus telephoto when the device has one), based on the device's zoom range.
- **TUNE panel**: exposure bias (EV, clamped to the device range) and white-balance temperature (2500K–8000K, or AUTO) on devices that support WB locking.
- **Collapsible controls**: the chevron on the GHOST/TUNE bar folds it down to its tabs so the viewfinder gets more room. The choice is remembered.
- **Tap to focus** with an amber reticle (when there is no overlay or it is locked).
- Haptics, a `SAVED` indicator, and opacity/ratio/flash/timer remembered between launches.

## Project layout

```
App.tsx                     Root (gesture handler, safe area, status bar)
src/screens/CameraScreen    Camera, capture pipeline, state
src/components/             TopControlBar, GhostOverlay, ProControlStrip, RulerSlider, BottomDeck
modules/subject-cutout/     Local Expo module (Swift, iOS 17+): Vision subject cutout + outline PNGs
src/utils/                  aspectRatio, lens, storage
src/theme/dazzTheme.ts      Colors & typography
src/types/camera.ts         Shared types
```

## Development

VisionCamera is a native module, so Expo Go won't run it. Use a development build:

```bash
npm install
npx expo run:ios          # local, needs Xcode
# or
npx eas-cli@latest build --profile development --platform ios
```

Checks: `npx tsc --noEmit` and `npx expo lint`.

## Installing the IPA with Sideloadly

Each push to `main` (or a manual run of **Build unsigned iOS IPA**) runs `.github/workflows/ios-ipa.yml`. It builds an **unsigned** `Xpose.ipa` and attaches it to a GitHub Release and to the workflow artifacts.

1. Install [Sideloadly](https://sideloadly.io) on a Mac (or on Windows, with the web versions of iTunes and iCloud).
2. Download `Xpose.ipa` from the latest GitHub Release.
3. Connect the iPhone (trust the computer), drag `Xpose.ipa` into Sideloadly, enter your Apple ID and press **Start**.
4. On the iPhone: Settings → General → VPN & Device Management → trust your Apple ID; then turn on Settings → Privacy & Security → Developer Mode.
5. On first launch, allow Camera and Photos access.
6. Free Apple IDs expire after 7 days: sideload again (USB or same Wi-Fi) or enable Sideloadly's auto refresh.

SideStore also works in principle, but its on-device refresh depends on LocalDevVPN, which was pulled from the App Store in December 2026.
