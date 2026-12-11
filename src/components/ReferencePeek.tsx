import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors, radii, type } from '../theme/dazzTheme';
import type { ReferencePhoto } from '../types/camera';

interface Props {
  photo: ReferencePhoto;
  isFlipped: boolean;
  isPeeking: boolean;
  onPeekStart: () => void;
  onPeekEnd: () => void;
}

const MAX_SIDE = 92;

/**
 * Small picture-in-picture of the full reference, shown while the overlay only draws the
 * subject. Press and hold to temporarily show the full photo over the viewfinder.
 */
function ReferencePeekImpl({ photo, isFlipped, isPeeking, onPeekStart, onPeekEnd }: Props) {
  const aspect = photo.width > 0 && photo.height > 0 ? photo.width / photo.height : 3 / 4;
  const width = aspect >= 1 ? MAX_SIDE : MAX_SIDE * aspect;
  const height = aspect >= 1 ? MAX_SIDE / aspect : MAX_SIDE;

  return (
    <Pressable
      onPressIn={onPeekStart}
      onPressOut={onPeekEnd}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel="Reference photo. Press and hold to show the full photo over the camera"
      style={[styles.frame, isPeeking && styles.framePeeking, { width, height }]}
    >
      <Image
        source={{ uri: photo.uri }}
        style={[styles.image, isFlipped && styles.flipped]}
        resizeMode="cover"
        fadeDuration={0}
      />
      <View style={styles.badge}>
        <Ionicons name="eye-outline" size={10} color={colors.silver} />
        <Text style={styles.badgeText}>HOLD</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderRadius: radii.sm,
    borderWidth: 1.5,
    borderColor: 'rgba(229, 229, 234, 0.85)',
    overflow: 'hidden',
    backgroundColor: colors.panel,
  },
  framePeeking: {
    borderColor: colors.amber,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  flipped: {
    transform: [{ scaleX: -1 }],
  },
  badge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    paddingVertical: 2,
    backgroundColor: colors.scrim,
  },
  badgeText: {
    ...type.label,
    fontSize: 8,
    letterSpacing: 1,
    color: colors.silver,
  },
});

export const ReferencePeek = memo(ReferencePeekImpl);
export default ReferencePeek;
