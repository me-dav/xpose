import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, type } from '../theme/dazzTheme';
import type { AspectRatioMode, FlashSetting, TimerSetting } from '../types/camera';

interface Props {
  flash: FlashSetting;
  timer: TimerSetting;
  aspectMode: AspectRatioMode;
  hasFlash: boolean;
  canFlip: boolean;
  disabled?: boolean;
  onCycleFlash: () => void;
  onCycleTimer: () => void;
  onCycleAspect: () => void;
  onFlip: () => void;
  /** Opens Xpose's own album (photos land there before going to Apple Photos). */
  onOpenAlbum: () => void;
  albumCount: number;
}

const FLASH_LABEL: Record<FlashSetting, string> = { off: 'OFF', auto: 'AUTO', on: 'ON' };
const FLASH_ICON: Record<FlashSetting, keyof typeof Ionicons.glyphMap> = {
  off: 'flash-off',
  auto: 'flash-outline',
  on: 'flash',
};
const ASPECT_LABEL: Record<AspectRatioMode, string> = {
  match: 'MATCH',
  '4:3': '4:3',
  '16:9': '16:9',
  '1:1': '1:1',
};

function TopControlBarImpl({
  flash,
  timer,
  aspectMode,
  hasFlash,
  canFlip,
  disabled,
  onCycleFlash,
  onCycleTimer,
  onCycleAspect,
  onFlip,
  onOpenAlbum,
  albumCount,
}: Props) {
  const flashActive = hasFlash && flash !== 'off';
  return (
    <View style={styles.bar}>
      <ControlButton
        label="FLASH"
        value={hasFlash ? FLASH_LABEL[flash] : 'N/A'}
        icon={hasFlash ? FLASH_ICON[flash] : 'flash-off'}
        active={flashActive}
        disabled={disabled || !hasFlash}
        onPress={onCycleFlash}
        accessibilityLabel={`Flash ${FLASH_LABEL[flash]}`}
      />
      <ControlButton
        label="TIMER"
        value={timer === 0 ? 'OFF' : `${timer}s`}
        icon="timer-outline"
        active={timer !== 0}
        disabled={disabled}
        onPress={onCycleTimer}
        accessibilityLabel={timer === 0 ? 'Timer off' : `Timer ${timer} seconds`}
      />
      <Pressable
        onPress={onCycleAspect}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={`Aspect ratio ${ASPECT_LABEL[aspectMode]}`}
        style={({ pressed }) => [styles.pill, pressed && styles.pressed, disabled && styles.disabled]}
      >
        <Text style={type.label}>RATIO</Text>
        <Text style={[type.value, aspectMode === 'match' && styles.amberText]}>
          {ASPECT_LABEL[aspectMode]}
        </Text>
      </Pressable>
      <ControlButton
        label="LENS"
        value="FLIP"
        icon="camera-reverse-outline"
        active={false}
        disabled={disabled || !canFlip}
        onPress={onFlip}
        accessibilityLabel="Flip camera"
      />
      <ControlButton
        label="ALBUM"
        value={albumCount > 999 ? '999+' : String(albumCount)}
        icon="albums-outline"
        active={false}
        disabled={disabled}
        onPress={onOpenAlbum}
        accessibilityLabel={`Open the Xpose album, ${albumCount} photos`}
      />
    </View>
  );
}

interface ControlButtonProps {
  label: string;
  value: string;
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
  disabled?: boolean;
  onPress: () => void;
  accessibilityLabel: string;
}

function ControlButton({
  label,
  value,
  icon,
  active,
  disabled,
  onPress,
  accessibilityLabel,
}: ControlButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      hitSlop={6}
      style={({ pressed }) => [styles.button, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Ionicons name={icon} size={18} color={active ? colors.amber : colors.silver} />
      <Text style={[type.label, styles.buttonValue, active && styles.amberText]}>{value}</Text>
      <Text style={[type.label, styles.buttonLabel]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    backgroundColor: colors.chassis,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.bezel,
  },
  button: {
    alignItems: 'center',
    minWidth: 52,
    paddingVertical: spacing.xs,
  },
  buttonValue: {
    color: colors.silver,
    marginTop: 2,
  },
  buttonLabel: {
    fontSize: 8,
    marginTop: 1,
  },
  pill: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs + 2,
    borderRadius: radii.pill,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.bezel,
    minWidth: 84,
  },
  amberText: {
    color: colors.amber,
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.35,
  },
});

export const TopControlBar = memo(TopControlBarImpl);
export default TopControlBar;
