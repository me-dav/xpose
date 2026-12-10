import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, spacing, type } from '../theme/dazzTheme';
import type { LensOption, ReferencePhoto } from '../types/camera';

interface Props {
  referencePhoto: ReferencePhoto | null;
  onImportReference: () => void;
  onClearReference: () => void;
  onShutter: () => void;
  countdown: number | null;
  isCapturing: boolean;
  shutterDisabled: boolean;
  lensOptions: LensOption[];
  activeZoom: number;
  onSelectLens: (lens: LensOption) => void;
}

const SHUTTER_SIZE = 78;

function BottomDeckImpl({
  referencePhoto,
  onImportReference,
  onClearReference,
  onShutter,
  countdown,
  isCapturing,
  shutterDisabled,
  lensOptions,
  activeZoom,
  onSelectLens,
}: Props) {
  const counting = countdown != null;
  const activeLens = lensOptions.reduce<LensOption | null>((best, lens) => {
    if (!best) return lens;
    return Math.abs(lens.zoom - activeZoom) < Math.abs(best.zoom - activeZoom) ? lens : best;
  }, null);

  return (
    <View style={styles.deck}>
      {/* Left: reference import */}
      <View style={styles.side}>
        <Pressable
          onPress={onImportReference}
          accessibilityRole="button"
          accessibilityLabel={referencePhoto ? 'Replace reference photo' : 'Import reference photo'}
          style={({ pressed }) => [styles.thumbButton, pressed && styles.pressed]}
        >
          {referencePhoto ? (
            <Image source={{ uri: referencePhoto.uri }} style={styles.thumbImage} />
          ) : (
            <Ionicons name="images-outline" size={22} color={colors.silver} />
          )}
        </Pressable>
        {referencePhoto && (
          <Pressable
            onPress={onClearReference}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Clear reference photo"
            style={styles.clearBadge}
          >
            <Text style={styles.clearText}>×</Text>
          </Pressable>
        )}
        <Text style={[type.label, styles.caption]}>{referencePhoto ? 'REF' : 'IMPORT'}</Text>
      </View>

      {/* Center: shutter */}
      <Pressable
        onPress={onShutter}
        disabled={shutterDisabled || isCapturing}
        accessibilityRole="button"
        accessibilityLabel={counting ? 'Cancel timer' : 'Take photo'}
        style={[styles.shutterOuter, shutterDisabled && styles.disabled]}
      >
        {({ pressed }) => (
          <View style={styles.shutterRing}>
            <View
              style={[
                styles.shutterInner,
                pressed && styles.shutterInnerPressed,
                (counting || isCapturing) && styles.shutterInnerActive,
              ]}
            >
              {isCapturing ? (
                <ActivityIndicator color={colors.chassis} />
              ) : counting ? (
                <Text style={styles.countdownText}>{countdown}</Text>
              ) : null}
            </View>
          </View>
        )}
      </Pressable>

      {/* Right: lens switcher */}
      <View style={styles.side}>
        <View style={styles.lensGroup}>
          {lensOptions.map((lens) => {
            const active = activeLens?.label === lens.label;
            return (
              <Pressable
                key={lens.label}
                onPress={() => onSelectLens(lens)}
                accessibilityRole="button"
                accessibilityLabel={`${lens.label}x lens`}
                accessibilityState={{ selected: active }}
                style={[styles.lensChip, active && styles.lensChipActive]}
              >
                <Text style={[styles.lensText, active && styles.lensTextActive]}>
                  {active ? `${lens.label}×` : lens.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text style={[type.label, styles.caption]}>LENS</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.lg,
    backgroundColor: colors.chassis,
  },
  side: {
    width: 112,
    alignItems: 'center',
  },
  thumbButton: {
    width: 52,
    height: 52,
    borderRadius: radii.md,
    borderWidth: 1.5,
    borderColor: colors.bezelHighlight,
    backgroundColor: colors.panel,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  thumbImage: {
    width: '100%',
    height: '100%',
  },
  clearBadge: {
    position: 'absolute',
    top: -6,
    right: 24,
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: colors.amber,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: colors.chassis,
  },
  clearText: {
    color: colors.chassis,
    fontSize: 14,
    lineHeight: 16,
    fontWeight: '800',
  },
  caption: {
    marginTop: 6,
  },
  shutterOuter: {
    width: SHUTTER_SIZE + 14,
    height: SHUTTER_SIZE + 14,
    borderRadius: (SHUTTER_SIZE + 14) / 2,
    backgroundColor: colors.bezel,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.bezelHighlight,
    shadowColor: colors.black,
    shadowOpacity: 0.8,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  shutterRing: {
    width: SHUTTER_SIZE,
    height: SHUTTER_SIZE,
    borderRadius: SHUTTER_SIZE / 2,
    borderWidth: 3,
    borderColor: colors.silver,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.panel,
  },
  shutterInner: {
    width: SHUTTER_SIZE - 14,
    height: SHUTTER_SIZE - 14,
    borderRadius: (SHUTTER_SIZE - 14) / 2,
    backgroundColor: colors.silver,
    borderWidth: 1,
    borderColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  shutterInnerPressed: {
    transform: [{ scale: 0.92 }],
    backgroundColor: '#C7C7CC',
  },
  shutterInnerActive: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  countdownText: {
    ...type.value,
    fontSize: 26,
    color: colors.chassis,
    fontWeight: '800',
  },
  lensGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    padding: 3,
    borderRadius: radii.pill,
    backgroundColor: colors.panel,
    borderWidth: 1,
    borderColor: colors.bezel,
  },
  lensChip: {
    minWidth: 26,
    height: 28,
    paddingHorizontal: 3,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lensChipActive: {
    backgroundColor: colors.bezel,
  },
  lensText: {
    ...type.label,
    fontSize: 10,
    color: colors.silver,
  },
  lensTextActive: {
    color: colors.amber,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.4,
  },
});

export const BottomDeck = memo(BottomDeckImpl);
export default BottomDeck;
