# Xpose

A pose-matching camera for iPhone. Import a reference photo, lay it over the live viewfinder as a semi-transparent "ghost", line yourself (or your subject) up, and shoot. Dark, tactile, retro-camera UI.

Built with Expo SDK 58, React Native 0.88, TypeScript and `react-native-vision-camera` v5.

## Features

- **Ghost overlay**: import any photo, then drag and pinch to align it. Set opacity from 0 to 100%, flip it horizontally, reset it, or lock it in place.
- **Clean capture**: the overlay is never in the saved photo. The shot is center-cropped to the active ratio and saved to Apple Photos automatically.
- **Aspect ratios**: `MATCH` (uses the reference photo's ratio), `4:3`, `16:9`, `1:1`.
- **Flash** (`OFF`/`AUTO`/`ON`), **self-timer** (`3s`/`5s`/`10s`, cancel by tapping the shutter again) and **front/back flip**.
- **Lens switcher**: shows `0.5x`/`1x`/`2x` (plus telephoto when the device has one), based on the device's zoom range.
- **TUNE panel**: exposure bias (EV, clamped to the device range) and white-balance temperature (2500K–8000K, or AUTO) on devices that support WB locking.
- **Tap to focus** with an amber reticle (when there is no overlay or it is locked).
- Haptics, a `SAVED` indicator, and opacity/ratio/flash/timer remembered between launches.

## Project layout

```
App.tsx                     Root (gesture handler, safe area, status bar)
src/screens/CameraScreen    Camera, capture pipeline, state
src/components/             TopControlBar, GhostOverlay, ProControlStrip, RulerSlider, BottomDeck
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

## Installing the IPA with SideStore

Each push to `main` (or a manual run of **Build unsigned iOS IPA**) runs `.github/workflows/ios-ipa.yml`. It builds an **unsigned** `Xpose.ipa` and attaches it to a GitHub Release and to the workflow artifacts.

1. Install and set up [SideStore](https://sidestore.io) on your iPhone (pairing file + Apple ID).
2. Download `Xpose.ipa` from the latest GitHub Release on the iPhone.
3. Open SideStore → **My Apps** → **+**, and pick `Xpose.ipa`. SideStore re-signs it with your Apple ID.
4. On first launch, allow Camera and Photos access.
5. Free Apple IDs need the app refreshed in SideStore every 7 days.
