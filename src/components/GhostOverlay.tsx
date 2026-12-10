import React, { memo, useEffect } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import type { ReferencePhoto } from '../types/camera';

interface Props {
  photo: ReferencePhoto;
  /** 0..1 */
  opacity: number;
  isFlipped: boolean;
  isLocked: boolean;
  /** Changing this value resets pan/zoom back to identity. */
  resetKey: number;
}

const MIN_SCALE = 0.3;
const MAX_SCALE = 6;

function GhostOverlayImpl({ photo, opacity, isFlipped, isLocked, resetKey }: Props) {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const savedX = useSharedValue(0);
  const savedY = useSharedValue(0);
  const scale = useSharedValue(1);
  const savedScale = useSharedValue(1);
  const flip = useSharedValue(isFlipped ? -1 : 1);

  useEffect(() => {
    translateX.value = withTiming(0, { duration: 220 });
    translateY.value = withTiming(0, { duration: 220 });
    scale.value = withTiming(1, { duration: 220 });
    savedX.value = 0;
    savedY.value = 0;
    savedScale.value = 1;
  }, [resetKey, photo.uri, translateX, translateY, scale, savedX, savedY, savedScale]);

  useEffect(() => {
    flip.value = withTiming(isFlipped ? -1 : 1, { duration: 200 });
  }, [isFlipped, flip]);

  const pan = Gesture.Pan()
    .enabled(!isLocked)
    .averageTouches(true)
    .onStart(() => {
      savedX.value = translateX.value;
      savedY.value = translateY.value;
    })
    .onUpdate((e) => {
      translateX.value = savedX.value + e.translationX;
      translateY.value = savedY.value + e.translationY;
    });

  const pinch = Gesture.Pinch()
    .enabled(!isLocked)
    .onStart(() => {
      savedScale.value = scale.value;
    })
    .onUpdate((e) => {
      const next = savedScale.value * e.scale;
      scale.value = Math.min(MAX_SCALE, Math.max(MIN_SCALE, next));
    });

  const gesture = Gesture.Simultaneous(pan, pinch);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { scale: scale.value },
      { scaleX: flip.value },
    ],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={isLocked ? 'none' : 'box-none'}>
      <GestureDetector gesture={gesture}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { opacity }]}
          pointerEvents={isLocked ? 'none' : 'auto'}
          collapsable={false}
        >
          <Animated.View style={[StyleSheet.absoluteFill, animatedStyle]}>
            <Image
              source={{ uri: photo.uri }}
              style={styles.image}
              resizeMode="contain"
              fadeDuration={0}
            />
          </Animated.View>
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  image: {
    width: '100%',
    height: '100%',
  },
});

export const GhostOverlay = memo(GhostOverlayImpl);
export default GhostOverlay;
