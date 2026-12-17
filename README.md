# Xpose

A pose-matching camera for iPhone. Import a reference photo, lay it over the live viewfinder as a semi-transparent "ghost", line yourself (or your subject) up, and shoot. Dark, tactile, retro-camera UI.

Built with Expo SDK 58, React Native 0.88, TypeScript and `react-native-vision-camera` v5.

## Features

- **Ghost overlay**: import any photo, then drag and pinch to align it. Set opacity from 0 to 100%, flip it horizontally, reset it, or lock it in place.
- **Subject-only ghost** (iOS 17+): on import, the subject is lifted out of the photo on-device (Vision). The ghost can show just its **OUTLINE** (default), the **CUTOUT** without background, or the **FULL** photo. On older iOS, or when no subject is found, the ghost falls back to FULL.
- **Clean capture**: the overlay is never in the saved photo. The shot is center-cropped to the active ratio and kept in the Xpose album.
- **Xpose album**: shots land in the app's own album first (`ALBUM` in the top bar), not in Apple Photos. Tap a photo to edit it, or `SELECT` several and `EXPORT` them to Apple Photos **with the look & PHYSIQUE** or as the **original**. `+` imports library photos into the album; delete removes them from the album only.
- **Aspect ratios**: `MATCH` (uses the reference photo's ratio), `4:3`, `16:9`, `1:1`.
- **Flash** (`OFF`/`AUTO`/`ON`), **self-timer** (`3s`/`5s`/`10s`, cancel by tapping the shutter again) and **front/back flip**.
- **Lens switcher**: shows `0.5x`/`1x`/`2x` (plus telephoto when the device has one), based on the device's zoom range.
- **TUNE panel**: exposure bias (EV, clamped to the device range) and white-balance temperature (2500K–8000K, or AUTO) on devices that support WB locking.
- **Looks (LUTs)**: built-in `BEACH`, `MTN DAY`, `GOLDEN` and `DARK` looks, plus any 3D `.cube` LUT you import (`+ .CUBE`; long-press an imported look to remove it). Video looks can be exported as a `.cube` (share button) to use the same grade in Blackmagic Camera, Resolve or CapCut; `DARK` (moody dark city look) is photo-only and stays in Xpose.
- **PHYSIQUE**: the gym "HDR" effect. Local contrast at three scales plus a small shadow lift brings out muscle shape and veins. `SOFT` or `HARD`, and it is limited to the person (Vision person segmentation); if nobody is found it applies to the whole photo.
- **LOOK tab (live, like Blackmagic's LUT menu)**: pick the active look and its strength; `DISPLAY LUT` shows it on the viewfinder (Skia shader). Shots are recorded clean and tagged with the look; it is rendered in only when you export with the look.
- **Editor**: open a photo from the album, or tap `IN ALBUM · EDIT ›` right after a shot. Change the look, strength and PHYSIQUE (PHYSIQUE is editor-only), hold the photo to compare with the original, then `EXPORT`. Edits are stored as settings; the album photo itself never changes.
- **Collapsible controls**: the chevron on the GHOST/TUNE/LOOK bar folds it down to its tabs so the viewfinder gets more room. The choice is remembered.
- **Tap to focus** with an amber reticle (when there is no overlay or it is locked).
- Haptics, a `SAVED` indicator, and opacity/ratio/flash/timer/look remembered between launches.

## Project layout

```
App.tsx                     Root (gesture handler, safe area, status bar)
src/screens/CameraScreen    Camera, capture pipeline, state
src/screens/AlbumScreen     In-app album grid, multi-select export/delete
src/screens/EditScreen      Album photo editor (look, strength, PHYSIQUE, export)
src/album/                  Album storage (documents/album + album.json) and export to Photos
src/components/             TopControlBar, GhostOverlay, ProControlStrip, RulerSlider, BottomDeck,
                            LookCamera (native preview, or Skia + LUT shader), LookControls
src/looks/                  Built-in looks, imported .cube files (useLooks)
modules/subject-cutout/     Local Expo module (Swift, iOS 17+): Vision subject cutout + outline PNGs
modules/photo-look/         Local Expo module (Swift): Core Image LUT + PHYSIQUE renderer, built-in .cube files
tools/lut/                  Python generator and preview tool for the looks (`luts/` holds every variant)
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

## Versions and releases

Xpose uses semantic versioning (`MAJOR.MINOR.PATCH`): PATCH for fixes, MINOR for new features, MAJOR for big breaking changes. The version is `expo.version` in `app.json` and `version` in `package.json` (keep them equal).

- Every push to `main` runs `.github/workflows/ios-ipa.yml` and builds a test IPA (workflow artifact only).
- To release: bump both versions, commit, then tag and push, e.g. `git tag v1.1.0 && git push origin v1.1.0`. The workflow checks the tag matches `app.json` and publishes the GitHub Release **Xpose v1.1.0** with `Xpose-v1.1.0.ipa`.
- The iOS build number (`CFBundleVersion`) is the workflow run number.

## Installing the IPA with Sideloadly

Download `Xpose-vX.Y.Z.ipa` from the latest GitHub Release (or a test build from the workflow artifacts).

1. Install [Sideloadly](https://sideloadly.io) on a Mac (or on Windows, with the web versions of iTunes and iCloud).
2. Download the IPA from the latest GitHub Release.
3. Connect the iPhone (trust the computer), drag the IPA into Sideloadly, enter your Apple ID and press **Start**.
4. On the iPhone: Settings → General → VPN & Device Management → trust your Apple ID; then turn on Settings → Privacy & Security → Developer Mode.
5. On first launch, allow Camera and Photos access.
6. Free Apple IDs expire after 7 days: sideload again (USB or same Wi-Fi) or enable Sideloadly's auto refresh.

SideStore also works in principle, but its on-device refresh depends on LocalDevVPN, which was pulled from the App Store in December 2026.
