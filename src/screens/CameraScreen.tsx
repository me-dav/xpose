import * as Haptics from 'expo-haptics';
import { ImageManipulator, SaveFormat, type ImageRef } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  AppState,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  useCameraDevice,
  useCameraPermission,
  usePhotoOutput,
  type FlashMode,
} from 'react-native-vision-camera';

import {
  cutoutSubjectAsync,
  isSubjectCutoutSupported,
  type SubjectCutoutResult,
} from '../../modules/subject-cutout';
import { BottomDeck } from '../components/BottomDeck';
import { GhostOverlay } from '../components/GhostOverlay';
import { LookCamera, type CameraHandle } from '../components/LookCamera';
import { ProControlStrip, type LookPanelProps } from '../components/ProControlStrip';
import { TopControlBar } from '../components/TopControlBar';
import { useAlbum } from '../album/useAlbum';
import { type Look } from '../looks/looks';
import { useLooks } from '../looks/useLooks';
import { colors, radii, spacing, type } from '../theme/dazzTheme';
import {
  DEFAULT_SETTINGS,
  type AspectRatioMode,
  type CameraPosition,
  type FlashSetting,
  type GhostMode,
  type LensOption,
  type ReferencePhoto,
  type SubjectStatus,
  type TimerSetting,
} from '../types/camera';
import {
  computeCenterCrop,
  computeViewfinderFrame,
  getTargetRatioValue,
  ratiosAreClose,
} from '../utils/aspectRatio';
import { computeLensOptions, getNeutralZoom } from '../utils/lens';
import { loadSettings, saveSettings } from '../utils/storage';
import AlbumScreen from './AlbumScreen';
import EditScreen from './EditScreen';

const FLASH_CYCLE: FlashSetting[] = ['off', 'auto', 'on'];
const TIMER_CYCLE: TimerSetting[] = [0, 3, 5, 10];
const ASPECT_CYCLE: AspectRatioMode[] = ['match', '4:3', '16:9', '1:1'];
const GHOST_MODE_CYCLE: GhostMode[] = ['outline', 'cutout', 'full'];
const RETICLE_SIZE = 72;

const SUBJECT_HINTS: Record<SubjectStatus, string | null> = {
  idle: null,
  processing: 'FINDING SUBJECT…',
  ready: null,
  none: 'NO SUBJECT FOUND · SHOWING FULL PHOTO',
  failed: 'CUTOUT FAILED · SHOWING FULL PHOTO',
  unsupported: 'OUTLINE & CUTOUT NEED iOS 17+',
};

function nextIn<T>(list: readonly T[], current: T): T {
  const i = list.indexOf(current);
  return list[(i + 1) % list.length];
}

function toFileUri(path: string): string {
  return path.startsWith('file://') ? path : `file://${path}`;
}

export default function CameraScreen() {
  const insets = useSafeAreaInsets();
  const cameraRef = useRef<CameraHandle | null>(null);

  // ---- Permissions & devices ---------------------------------------------------------------
  const { hasPermission, requestPermission, canRequestPermission } = useCameraPermission();
  const [position, setPosition] = useState<CameraPosition>('back');
  const backDevice = useCameraDevice('back');
  const frontDevice = useCameraDevice('front');
  const device = position === 'back' ? (backDevice ?? frontDevice) : (frontDevice ?? backDevice);
  const canFlip = !!backDevice && !!frontDevice;

  const photoOutput = usePhotoOutput({ qualityPrioritization: 'quality', quality: 0.95 });
  const cameraOutputs = useMemo(() => [photoOutput], [photoOutput]);

  // ---- App lifecycle -----------------------------------------------------------------------
  const [appActive, setAppActive] = useState(AppState.currentState === 'active');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setAppActive(s === 'active'));
    return () => sub.remove();
  }, []);

  // ---- Persisted settings ------------------------------------------------------------------
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const [opacity, setOpacity] = useState(DEFAULT_SETTINGS.opacity);
  const [aspectMode, setAspectMode] = useState<AspectRatioMode>(DEFAULT_SETTINGS.aspectMode);
  const [flash, setFlash] = useState<FlashSetting>(DEFAULT_SETTINGS.flash);
  const [timer, setTimer] = useState<TimerSetting>(DEFAULT_SETTINGS.timer);
  const [ghostMode, setGhostMode] = useState<GhostMode>(DEFAULT_SETTINGS.ghostMode);
  const [controlsCollapsed, setControlsCollapsed] = useState(DEFAULT_SETTINGS.controlsCollapsed);
  const [lookId, setLookId] = useState<string | null>(DEFAULT_SETTINGS.lookId);
  const [lookIntensity, setLookIntensity] = useState(DEFAULT_SETTINGS.lookIntensity);
  const [lookDisplay, setLookDisplay] = useState(DEFAULT_SETTINGS.lookDisplay);

  useEffect(() => {
    let cancelled = false;
    loadSettings().then((s) => {
      if (cancelled) return;
      setOpacity(s.opacity);
      setAspectMode(s.aspectMode);
      setFlash(s.flash);
      setTimer(s.timer);
      setGhostMode(s.ghostMode);
      setControlsCollapsed(s.controlsCollapsed);
      setLookId(s.lookId);
      setLookIntensity(s.lookIntensity);
      setLookDisplay(s.lookDisplay);
      setSettingsLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!settingsLoaded) return;
    const id = setTimeout(() => {
      void saveSettings({
        opacity,
        aspectMode,
        flash,
        timer,
        ghostMode,
        controlsCollapsed,
        lookId,
        lookIntensity,
        lookDisplay,
      });
    }, 300);
    return () => clearTimeout(id);
  }, [
    settingsLoaded,
    opacity,
    aspectMode,
    flash,
    timer,
    ghostMode,
    controlsCollapsed,
    lookId,
    lookIntensity,
    lookDisplay,
  ]);

  // ---- Looks (live LUT + PHYSIQUE) and the editor ------------------------------------------
  const looksApi = useLooks();
  const { looks, importLook, removeLook, exportLook } = looksApi;
  const activeLook = useMemo(() => looks.find((l) => l.id === lookId) ?? null, [looks, lookId]);
  // Photos land in Xpose's own album; Apple Photos only gets what is exported from it.
  const album = useAlbum();
  const [albumOpen, setAlbumOpen] = useState(false);
  const [editItemId, setEditItemId] = useState<string | null>(null);
  const editItem = editItemId ? (album.items.find((i) => i.id === editItemId) ?? null) : null;
  // The last capture, offered for editing from the SAVED pill for a moment.
  const [lastShotId, setLastShotId] = useState<string | null>(null);
  const [lastShotOffer, setLastShotOffer] = useState(false);
  const lastShotTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (lastShotTimer.current) clearTimeout(lastShotTimer.current);
    },
    [],
  );

  // ---- Reference overlay -------------------------------------------------------------------
  const [referencePhoto, setReferencePhoto] = useState<ReferencePhoto | null>(null);
  const [isLocked, setIsLocked] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [resetKey, setResetKey] = useState(0);

  // Subject lifted out of the reference, so the overlay can show just its outline/cutout
  // instead of a second, competing background over the live preview.
  const [subject, setSubject] = useState<SubjectCutoutResult | null>(null);
  const [subjectStatus, setSubjectStatus] = useState<SubjectStatus>('idle');
  const cutoutRequestId = useRef(0);

  const startSubjectCutout = useCallback(async (uri: string) => {
    const requestId = ++cutoutRequestId.current;
    setSubject(null);
    if (!isSubjectCutoutSupported()) {
      setSubjectStatus('unsupported');
      return;
    }
    setSubjectStatus('processing');
    try {
      const result = await cutoutSubjectAsync(uri);
      if (requestId !== cutoutRequestId.current) return; // a newer photo was picked
      setSubject(result);
      setSubjectStatus(result ? 'ready' : 'none');
    } catch (e) {
      if (requestId !== cutoutRequestId.current) return;
      console.warn('[Xpose] subject cutout failed', e);
      setSubjectStatus('failed');
    }
  }, []);

  const subjectReady = subjectStatus === 'ready' && subject != null;
  const effectiveGhostMode: GhostMode = subjectReady ? ghostMode : 'full';
  const ghostHint = referencePhoto ? SUBJECT_HINTS[subjectStatus] : null;

  // ---- Zoom / tune -------------------------------------------------------------------------
  const [zoom, setZoom] = useState(1);
  const [exposureBias, setExposureBias] = useState(0);
  const [whiteBalanceKelvin, setWhiteBalanceKelvin] = useState<number | null>(null);

  const lensOptions = useMemo(() => computeLensOptions(device), [device]);

  useEffect(() => {
    if (!device) return;
    setZoom(getNeutralZoom(device));
    setExposureBias(0);
    setWhiteBalanceKelvin(null);
  }, [device]);

  const supportsExposureBias = !!device?.supportsExposureBias;
  const minEV = device?.minExposureBias ?? 0;
  const maxEV = device?.maxExposureBias ?? 0;
  const clampedExposure = supportsExposureBias
    ? Math.min(maxEV, Math.max(minEV, exposureBias))
    : 0;
  const supportsWhiteBalance = !!device?.supportsWhiteBalanceLocking;

  // White balance is applied imperatively; coalesce rapid slider updates so only the latest
  // requested temperature is sent once the previous native call completes.
  const wbState = useRef<{ busy: boolean; pending: number | null | undefined; locked: boolean }>({
    busy: false,
    pending: undefined,
    locked: false,
  });

  const applyWhiteBalance = useCallback(
    async (kelvin: number | null) => {
      const s = wbState.current;
      if (s.busy) {
        s.pending = kelvin;
        return;
      }
      s.busy = true;
      let target: number | null | undefined = kelvin;
      while (target !== undefined) {
        s.pending = undefined;
        try {
          const camera = cameraRef.current;
          const controller = camera?.controller;
          if (target == null) {
            if (s.locked) {
              await camera?.resetFocus();
              s.locked = false;
            }
          } else if (controller && device?.supportsWhiteBalanceLocking) {
            const gains = await controller.convertWhiteBalanceTemperatureAndTintValues({
              temperature: target,
              tint: 0,
            });
            const maxGain = Math.max(1, device.maxWhiteBalanceGain);
            const clampGain = (g: number) => Math.min(maxGain, Math.max(1, g));
            await controller.setWhiteBalanceLocked({
              redGain: clampGain(gains.redGain),
              greenGain: clampGain(gains.greenGain),
              blueGain: clampGain(gains.blueGain),
            });
            s.locked = true;
          }
        } catch (e) {
          console.warn('[Xpose] white balance failed', e);
        }
        target = s.pending;
      }
      s.busy = false;
    },
    [device],
  );

  useEffect(() => {
    void applyWhiteBalance(whiteBalanceKelvin);
  }, [whiteBalanceKelvin, applyWhiteBalance]);

  // ---- Viewfinder layout -------------------------------------------------------------------
  const [container, setContainer] = useState({ width: 0, height: 0 });
  const onContainerLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setContainer({ width, height });
  }, []);
  const targetRatio = getTargetRatioValue(aspectMode, referencePhoto);
  const frame = computeViewfinderFrame(container.width, container.height, targetRatio);

  // ---- Tap to focus ------------------------------------------------------------------------
  const reticleX = useSharedValue(0);
  const reticleY = useSharedValue(0);
  const reticleOpacity = useSharedValue(0);
  const reticleScale = useSharedValue(1);

  const focusAt = useCallback(
    (x: number, y: number) => {
      reticleX.value = x - RETICLE_SIZE / 2;
      reticleY.value = y - RETICLE_SIZE / 2;
      reticleScale.value = 1.5;
      reticleScale.value = withTiming(1, { duration: 220 });
      reticleOpacity.value = withSequence(
        withTiming(1, { duration: 80 }),
        withDelay(900, withTiming(0, { duration: 350 })),
      );
      void Haptics.selectionAsync();
      if (!device?.supportsFocusMetering && !device?.supportsExposureMetering) return;
      cameraRef.current
        ?.focusTo({ x, y }, { responsiveness: 'snappy', adaptiveness: 'continuous' })
        .catch((e: unknown) => console.warn('[Xpose] focus failed', e));
    },
    [device, reticleOpacity, reticleScale, reticleX, reticleY],
  );

  const tapEnabled = !referencePhoto || isLocked;
  const tapGesture = useMemo(
    () =>
      Gesture.Tap()
        .enabled(tapEnabled)
        .runOnJS(true)
        .maxDuration(400)
        .onEnd((e, success) => {
          if (success) focusAt(e.x, e.y);
        }),
    [tapEnabled, focusAt],
  );

  const reticleStyle = useAnimatedStyle(() => ({
    opacity: reticleOpacity.value,
    transform: [
      { translateX: reticleX.value },
      { translateY: reticleY.value },
      { scale: reticleScale.value },
    ],
  }));

  // ---- Saved pill --------------------------------------------------------------------------
  const savedOpacity = useSharedValue(0);
  const savedStyle = useAnimatedStyle(() => ({
    opacity: savedOpacity.value,
    transform: [{ translateY: (1 - savedOpacity.value) * -8 }],
  }));
  const flashSaved = useCallback(() => {
    savedOpacity.value = withSequence(
      withTiming(1, { duration: 160 }),
      withDelay(1200, withTiming(0, { duration: 300 })),
    );
  }, [savedOpacity]);

  // ---- Capture -----------------------------------------------------------------------------
  const [isCapturing, setIsCapturing] = useState(false);
  const capturingRef = useRef(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const countdownTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shutterFlash = useSharedValue(0);
  const shutterFlashStyle = useAnimatedStyle(() => ({ opacity: shutterFlash.value }));

  const capture = useCallback(async () => {
    if (capturingRef.current || !device) return;
    capturingRef.current = true;
    setIsCapturing(true);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    shutterFlash.value = withSequence(
      withTiming(0.85, { duration: 40 }),
      withTiming(0, { duration: 220 }),
    );

    const refs: { release: () => void }[] = [];
    try {
      const flashMode: FlashMode = device.hasFlash ? flash : 'off';
      // The overlay is a React view on top of the preview; capturing from the photo output
      // only ever contains sensor pixels, so the ghost never ends up in the photo.
      const photoFile = await photoOutput.capturePhotoToFile({ flashMode }, {});
      const sourceUri = toFileUri(photoFile.filePath);

      // Decode once to get the true, orientation-corrected dimensions.
      const probeCtx = ImageManipulator.manipulate(sourceUri);
      refs.push(probeCtx);
      const probe: ImageRef = await probeCtx.renderAsync();
      refs.push(probe);

      // Preset ratios (and portrait refs) assume portrait; if the phone rotated landscape, flip the ratio.
      // A landscape "match" reference already has targetRatio > 1, so keep it as-is when held landscape.
      const ratio =
        targetRatio <= 1 && probe.width > probe.height ? 1 / targetRatio : targetRatio;
      let output: ImageRef = probe;
      if (!ratiosAreClose(probe.width / probe.height, ratio, 0.005)) {
        const crop = computeCenterCrop(probe.width, probe.height, ratio);
        const cropCtx = ImageManipulator.manipulate(probe).crop(crop);
        refs.push(cropCtx);
        output = await cropCtx.renderAsync();
        refs.push(output);
      }
      const saved = await output.saveAsync({ format: SaveFormat.JPEG, compress: 0.95 });
      // The clean shot goes into the album, tagged with the active look (applied on export).
      const item = album.add(
        saved.uri,
        { width: saved.width, height: saved.height },
        { lookId: activeLook?.id ?? null, lookIntensity, physique: 'off' },
        { move: true },
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setLastShotId(item.id);
      setLastShotOffer(true);
      if (lastShotTimer.current) clearTimeout(lastShotTimer.current);
      lastShotTimer.current = setTimeout(() => setLastShotOffer(false), 2600);
      flashSaved();
    } catch (e) {
      console.warn('[Xpose] capture failed', e);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Capture failed', e instanceof Error ? e.message : String(e));
    } finally {
      for (const r of refs) {
        try {
          r.release();
        } catch {
          // already released
        }
      }
      capturingRef.current = false;
      setIsCapturing(false);
    }
  }, [
    device,
    flash,
    photoOutput,
    targetRatio,
    flashSaved,
    shutterFlash,
    activeLook,
    lookIntensity,
    album,
  ]);

  const captureRef = useRef(capture);
  captureRef.current = capture;

  const cancelCountdown = useCallback(() => {
    if (countdownTimer.current) clearTimeout(countdownTimer.current);
    countdownTimer.current = null;
    setCountdown(null);
  }, []);

  useEffect(() => cancelCountdown, [cancelCountdown]);

  const onShutter = useCallback(() => {
    if (countdown != null) {
      cancelCountdown();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    if (capturingRef.current) return;
    if (timer === 0) {
      void captureRef.current();
      return;
    }
    const tick = (remaining: number) => {
      if (remaining <= 0) {
        countdownTimer.current = null;
        setCountdown(null);
        void captureRef.current();
        return;
      }
      setCountdown(remaining);
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      countdownTimer.current = setTimeout(() => tick(remaining - 1), 1000);
    };
    tick(timer);
  }, [countdown, timer, cancelCountdown]);

  // Stop a running countdown if the app goes to the background.
  useEffect(() => {
    if (!appActive) cancelCountdown();
  }, [appActive, cancelCountdown]);

  // ---- Reference import --------------------------------------------------------------------
  const onImportReference = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
      });
      if (result.canceled || !result.assets?.length) return;
      const asset = result.assets[0];
      setReferencePhoto({ uri: asset.uri, width: asset.width, height: asset.height });
      setIsLocked(false);
      setIsFlipped(false);
      setResetKey((k) => k + 1);
      void Haptics.selectionAsync();
      void startSubjectCutout(asset.uri);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    }
  }, [startSubjectCutout]);

  const onClearReference = useCallback(() => {
    cutoutRequestId.current += 1; // drop any cutout still in flight
    setReferencePhoto(null);
    setSubject(null);
    setSubjectStatus('idle');
    setIsLocked(false);
    setIsFlipped(false);
    void Haptics.selectionAsync();
  }, []);

  // ---- Control handlers --------------------------------------------------------------------
  const onCycleFlash = useCallback(() => {
    setFlash((f) => nextIn(FLASH_CYCLE, f));
    void Haptics.selectionAsync();
  }, []);
  const onCycleTimer = useCallback(() => {
    setTimer((t) => nextIn(TIMER_CYCLE, t));
    void Haptics.selectionAsync();
  }, []);
  const onCycleAspect = useCallback(() => {
    setAspectMode((a) => nextIn(ASPECT_CYCLE, a));
    void Haptics.selectionAsync();
  }, []);
  const onFlip = useCallback(() => {
    cancelCountdown();
    wbState.current.locked = false;
    setPosition((p) => (p === 'back' ? 'front' : 'back'));
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  }, [cancelCountdown]);
  const onSelectLens = useCallback((lens: LensOption) => {
    setZoom(lens.zoom);
    void Haptics.selectionAsync();
  }, []);
  const onToggleLock = useCallback(() => {
    setIsLocked((l) => !l);
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, []);
  const onToggleFlip = useCallback(() => {
    setIsFlipped((f) => !f);
    void Haptics.selectionAsync();
  }, []);
  const onResetOverlay = useCallback(() => {
    setResetKey((k) => k + 1);
    setIsFlipped(false);
    void Haptics.selectionAsync();
  }, []);
  const onCycleGhostMode = useCallback(() => {
    setGhostMode((m) => nextIn(GHOST_MODE_CYCLE, m));
    void Haptics.selectionAsync();
  }, []);
  const onToggleControls = useCallback(() => {
    setControlsCollapsed((c) => !c);
    void Haptics.selectionAsync();
  }, []);
  const onOpenAlbum = useCallback(() => {
    setAlbumOpen(true);
    void Haptics.selectionAsync();
  }, []);
  const onCloseAlbum = useCallback(() => {
    setEditItemId(null);
    setAlbumOpen(false);
  }, []);
  /** Copies library photos into the album so they can be edited and exported too. */
  const onImportToAlbum = useCallback(async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        allowsMultipleSelection: true,
        selectionLimit: 20,
      });
      if (result.canceled || !result.assets?.length) return;
      for (const asset of result.assets) {
        album.add(
          asset.uri,
          { width: asset.width, height: asset.height },
          { lookId: null, lookIntensity: lookIntensity, physique: 'off' },
          { move: false },
        );
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch (e) {
      Alert.alert('Import failed', e instanceof Error ? e.message : String(e));
    }
  }, [album, lookIntensity]);
  const onEditLastShot = useCallback(() => {
    if (!lastShotId) return;
    setLastShotOffer(false);
    setEditItemId(lastShotId);
    setAlbumOpen(true);
  }, [lastShotId]);

  const onSelectLook = useCallback((look: Look | null) => {
    setLookId(look?.id ?? null);
    void Haptics.selectionAsync();
  }, []);
  const onImportLook = useCallback(async () => {
    const added = await importLook();
    if (added) setLookId(added.id);
  }, [importLook]);
  const onRemoveLook = useCallback(
    (look: Look) => {
      setLookId((id) => (id === look.id ? null : id));
      removeLook(look);
    },
    [removeLook],
  );
  const onToggleLookDisplay = useCallback(() => {
    setLookDisplay((d) => !d);
    void Haptics.selectionAsync();
  }, []);
  const lookPanel = useMemo<LookPanelProps>(
    () => ({
      looks,
      selected: activeLook,
      onSelect: onSelectLook,
      onImport: () => void onImportLook(),
      onRemove: onRemoveLook,
      onExport: (look) => void exportLook(look),
      intensity: lookIntensity,
      onIntensityChange: setLookIntensity,
      display: lookDisplay,
      onToggleDisplay: onToggleLookDisplay,
    }),
    [
      looks,
      activeLook,
      onSelectLook,
      onImportLook,
      onRemoveLook,
      exportLook,
      lookIntensity,
      lookDisplay,
      onToggleLookDisplay,
    ],
  );

  const onExposureChange = useCallback(
    (ev: number) => setExposureBias(Math.min(maxEV, Math.max(minEV, ev))),
    [minEV, maxEV],
  );

  // ---- Render ------------------------------------------------------------------------------
  if (!hasPermission) {
    return (
      <View style={[styles.root, styles.centered, { paddingTop: insets.top }]}>
        <Text style={styles.brand}>XPOSE</Text>
        <Text style={[type.label, styles.permissionText]}>
          CAMERA ACCESS IS REQUIRED TO MATCH YOUR REFERENCE POSE
        </Text>
        <Pressable
          style={({ pressed }) => [styles.permissionButton, pressed && { opacity: 0.7 }]}
          onPress={() => {
            if (canRequestPermission) void requestPermission();
            else void Linking.openSettings();
          }}
        >
          <Text style={[type.value, { color: colors.chassis }]}>
            {canRequestPermission ? 'GRANT ACCESS' : 'OPEN SETTINGS'}
          </Text>
        </Pressable>
      </View>
    );
  }

  const isActive = appActive && !!device && !albumOpen;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <TopControlBar
        flash={flash}
        timer={timer}
        aspectMode={aspectMode}
        hasFlash={!!device?.hasFlash}
        canFlip={canFlip}
        disabled={isCapturing || countdown != null}
        onCycleFlash={onCycleFlash}
        onCycleTimer={onCycleTimer}
        onCycleAspect={onCycleAspect}
        onFlip={onFlip}
        onOpenAlbum={onOpenAlbum}
        albumCount={album.items.length}
      />

      <View style={styles.viewfinderArea} onLayout={onContainerLayout}>
        {frame.width > 0 && (
          <View
            style={[
              styles.viewfinder,
              { left: frame.x, top: frame.y, width: frame.width, height: frame.height },
            ]}
          >
            {device ? (
              <GestureDetector gesture={tapGesture}>
                <View style={StyleSheet.absoluteFill} collapsable={false}>
                  <LookCamera
                    cameraRef={cameraRef}
                    style={StyleSheet.absoluteFill}
                    isActive={isActive}
                    device={device}
                    outputs={cameraOutputs}
                    zoom={zoom}
                    exposure={clampedExposure}
                    lut={lookDisplay ? (activeLook?.lut ?? null) : null}
                    intensity={lookIntensity}
                  />
                </View>
              </GestureDetector>
            ) : (
              <View style={[StyleSheet.absoluteFill, styles.centered]}>
                <Text style={type.label}>NO CAMERA AVAILABLE</Text>
              </View>
            )}

            {/* Hidden for the moment the subject is being lifted, so the full photo doesn't
                flash over the preview before the outline is ready. */}
            {referencePhoto && subjectStatus !== 'processing' && (
              <GhostOverlay
                photo={referencePhoto}
                subject={subjectReady ? subject : null}
                mode={effectiveGhostMode}
                opacity={opacity}
                isFlipped={isFlipped}
                isLocked={isLocked}
                resetKey={resetKey}
              />
            )}

            <Animated.View pointerEvents="none" style={[styles.reticle, reticleStyle]}>
              <View style={[styles.reticleTick, styles.reticleTickTop]} />
              <View style={[styles.reticleTick, styles.reticleTickBottom]} />
              <View style={[styles.reticleTickH, styles.reticleTickLeft]} />
              <View style={[styles.reticleTickH, styles.reticleTickRight]} />
            </Animated.View>

            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <View style={[styles.corner, styles.cornerTL]} />
              <View style={[styles.corner, styles.cornerTR]} />
              <View style={[styles.corner, styles.cornerBL]} />
              <View style={[styles.corner, styles.cornerBR]} />
            </View>

            {countdown != null && (
              <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.centered]}>
                <Text style={styles.countdown}>{countdown}</Text>
                <Text style={[type.label, styles.countdownHint]}>TAP SHUTTER TO CANCEL</Text>
              </View>
            )}

            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFill, styles.shutterFlash, shutterFlashStyle]}
            />
          </View>
        )}

        <View pointerEvents="box-none" style={styles.hud}>
          <View pointerEvents="none" style={styles.hudChip}>
            <View style={[styles.hudLed, referencePhoto && isLocked && styles.hudLedOn]} />
            <Text style={type.label}>
              {!referencePhoto
                ? 'NO REF'
                : subjectStatus === 'processing'
                  ? 'FINDING SUBJECT'
                  : isLocked
                    ? 'GHOST LOCKED'
                    : 'GHOST LIVE'}
            </Text>
          </View>
          <Animated.View
            pointerEvents={lastShotOffer ? 'auto' : 'none'}
            style={[styles.savedPill, savedStyle]}
          >
            <Pressable
              onPress={onEditLastShot}
              disabled={!lastShotOffer}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Saved to the Xpose album. Edit this photo"
            >
              <Text style={[type.label, styles.savedText]}>● IN ALBUM · EDIT ›</Text>
            </Pressable>
          </Animated.View>
        </View>
      </View>

      <ProControlStrip
        collapsed={controlsCollapsed}
        onToggleCollapsed={onToggleControls}
        hasReference={!!referencePhoto}
        ghostMode={effectiveGhostMode}
        canChangeGhostMode={subjectReady}
        onCycleGhostMode={onCycleGhostMode}
        ghostHint={ghostHint}
        opacity={opacity}
        onOpacityChange={setOpacity}
        onOpacityCommit={setOpacity}
        isLocked={isLocked}
        onToggleLock={onToggleLock}
        isFlipped={isFlipped}
        onToggleFlip={onToggleFlip}
        onResetOverlay={onResetOverlay}
        exposureBias={clampedExposure}
        minExposureBias={minEV}
        maxExposureBias={maxEV}
        supportsExposureBias={supportsExposureBias}
        onExposureChange={onExposureChange}
        whiteBalanceKelvin={whiteBalanceKelvin}
        supportsWhiteBalance={supportsWhiteBalance}
        onWhiteBalanceChange={setWhiteBalanceKelvin}
        look={lookPanel}
      />

      <View style={{ paddingBottom: insets.bottom, backgroundColor: colors.chassis }}>
        <BottomDeck
          referencePhoto={referencePhoto}
          onImportReference={onImportReference}
          onClearReference={onClearReference}
          onShutter={onShutter}
          countdown={countdown}
          isCapturing={isCapturing}
          shutterDisabled={!device || !isActive}
          lensOptions={lensOptions}
          activeZoom={zoom}
          onSelectLens={onSelectLens}
        />
      </View>

      <Modal
        visible={albumOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => (editItem ? setEditItemId(null) : onCloseAlbum())}
      >
        {/* Modals render outside the app's root view, so gestures need their own root. */}
        <GestureHandlerRootView style={styles.root}>
          {editItem ? (
            <EditScreen
              key={editItem.id}
              item={editItem}
              looksApi={looksApi}
              onCommit={(edit) => album.update(editItem.id, edit)}
              onDelete={() => {
                album.remove([editItem.id]);
                setEditItemId(null);
              }}
              onClose={() => setEditItemId(null)}
            />
          ) : (
            <AlbumScreen
              album={album}
              looks={looks}
              onOpen={(item) => setEditItemId(item.id)}
              onImport={() => void onImportToAlbum()}
              onClose={onCloseAlbum}
            />
          )}
        </GestureHandlerRootView>
      </Modal>
    </View>
  );
}

const CORNER = 18;
const FRAME_RADIUS = 22;
const CORNER_INSET = 10;
const CORNER_RADIUS = FRAME_RADIUS - CORNER_INSET;

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.chassis,
  },
  centered: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  brand: {
    ...type.value,
    fontSize: 28,
    letterSpacing: 8,
    color: colors.amber,
    marginBottom: spacing.lg,
  },
  permissionText: {
    textAlign: 'center',
    paddingHorizontal: spacing.xl * 2,
    lineHeight: 16,
    marginBottom: spacing.xl,
  },
  permissionButton: {
    backgroundColor: colors.amber,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radii.pill,
  },
  viewfinderArea: {
    flex: 1,
    backgroundColor: colors.black,
  },
  viewfinder: {
    position: 'absolute',
    overflow: 'hidden',
    // Rounds only the on-screen preview; the saved photo comes straight from the sensor
    // and keeps square corners.
    borderRadius: FRAME_RADIUS,
    borderCurve: 'continuous',
    backgroundColor: colors.black,
  },
  reticle: {
    position: 'absolute',
    left: 0,
    top: 0,
    width: RETICLE_SIZE,
    height: RETICLE_SIZE,
    borderWidth: 1.5,
    borderColor: colors.amber,
    borderRadius: 4,
  },
  reticleTick: {
    position: 'absolute',
    left: RETICLE_SIZE / 2 - 1.5,
    width: 1.5,
    height: 8,
    backgroundColor: colors.amber,
  },
  reticleTickTop: { top: 0 },
  reticleTickBottom: { bottom: 0 },
  reticleTickH: {
    position: 'absolute',
    top: RETICLE_SIZE / 2 - 1.5,
    width: 8,
    height: 1.5,
    backgroundColor: colors.amber,
  },
  reticleTickLeft: { left: 0 },
  reticleTickRight: { right: 0 },
  corner: {
    position: 'absolute',
    width: CORNER,
    height: CORNER,
    borderColor: 'rgba(229, 229, 234, 0.7)',
  },
  // Brackets follow the frame's curve so they sit parallel to the rounded corners.
  cornerTL: {
    top: CORNER_INSET,
    left: CORNER_INSET,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderTopLeftRadius: CORNER_RADIUS,
  },
  cornerTR: {
    top: CORNER_INSET,
    right: CORNER_INSET,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderTopRightRadius: CORNER_RADIUS,
  },
  cornerBL: {
    bottom: CORNER_INSET,
    left: CORNER_INSET,
    borderBottomWidth: 1.5,
    borderLeftWidth: 1.5,
    borderBottomLeftRadius: CORNER_RADIUS,
  },
  cornerBR: {
    bottom: CORNER_INSET,
    right: CORNER_INSET,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderBottomRightRadius: CORNER_RADIUS,
  },
  countdown: {
    ...type.display,
    fontSize: 120,
    textShadowColor: 'rgba(0,0,0,0.6)',
    textShadowRadius: 12,
  },
  countdownHint: {
    color: colors.silver,
    marginTop: spacing.sm,
  },
  shutterFlash: {
    backgroundColor: colors.black,
  },
  hud: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  hudChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.scrim,
  },
  hudLed: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.muted,
  },
  hudLedOn: {
    backgroundColor: colors.amber,
  },
  savedPill: {
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.amber,
  },
  savedText: {
    color: colors.amber,
  },
});
