import React, { memo, useMemo, useRef, useState } from 'react';
import {
  PanResponder,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';

import { colors, radii, type } from '../theme/dazzTheme';

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  disabled?: boolean;
  /** Visually dims the thumb (e.g. when the value is in AUTO). */
  inactive?: boolean;
  /** Where the fill starts from; defaults to `min`. Use 0 for bipolar values like EV. */
  origin?: number;
  majorTickEvery?: number;
  tickCount?: number;
  onChange: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  accessibilityLabel: string;
  formatValue?: (value: number) => string;
}

const TRACK_HEIGHT = 34;

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}

function quantize(v: number, min: number, step: number) {
  if (step <= 0) return v;
  const q = Math.round((v - min) / step) * step + min;
  // Avoid floating point noise like 0.30000000000000004.
  return Number(q.toFixed(4));
}

/**
 * Dependency-free tactile "ruler" slider driven by PanResponder.
 * Tap anywhere to jump, drag to scrub.
 */
function RulerSliderImpl({
  value,
  min,
  max,
  step = 0,
  disabled,
  inactive,
  origin,
  tickCount = 41,
  majorTickEvery = 5,
  onChange,
  onChangeEnd,
  accessibilityLabel,
  formatValue,
}: Props) {
  const [width, setWidth] = useState(0);

  // Keep latest props in refs so the PanResponder can be created once.
  const live = useRef({ value, min, max, step, width, disabled, onChange, onChangeEnd });
  live.current = { value, min, max, step, width, disabled, onChange, onChangeEnd };
  const startValue = useRef(value);
  const lastEmitted = useRef(value);

  const valueFromX = (x: number) => {
    const { min: lo, max: hi, step: st, width: w } = live.current;
    if (w <= 0 || hi <= lo) return lo;
    const raw = lo + (clamp(x, 0, w) / w) * (hi - lo);
    return clamp(quantize(raw, lo, st), lo, hi);
  };

  const emit = (v: number) => {
    if (v !== lastEmitted.current) {
      lastEmitted.current = v;
      live.current.onChange(v);
    }
  };

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !live.current.disabled,
        onMoveShouldSetPanResponder: () => !live.current.disabled,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: (evt: GestureResponderEvent) => {
          const v = valueFromX(evt.nativeEvent.locationX);
          startValue.current = v;
          lastEmitted.current = live.current.value;
          emit(v);
        },
        onPanResponderMove: (_evt, gesture) => {
          const { min: lo, max: hi, step: st, width: w } = live.current;
          if (w <= 0) return;
          const raw = startValue.current + (gesture.dx / w) * (hi - lo);
          emit(clamp(quantize(raw, lo, st), lo, hi));
        },
        onPanResponderRelease: () => {
          live.current.onChangeEnd?.(lastEmitted.current);
        },
        onPanResponderTerminate: () => {
          live.current.onChangeEnd?.(lastEmitted.current);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const span = max - min;
  const pct = span > 0 ? (clamp(value, min, max) - min) / span : 0;
  const originValue = origin ?? min;
  const originPct = span > 0 ? (clamp(originValue, min, max) - min) / span : 0;
  const fillLeft = Math.min(pct, originPct) * width;
  const fillWidth = Math.abs(pct - originPct) * width;
  const thumbX = pct * width;

  const ticks = useMemo(() => Array.from({ length: tickCount }, (_, i) => i), [tickCount]);

  return (
    <View
      style={[styles.track, disabled && styles.disabled]}
      onLayout={onLayout}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ text: formatValue ? formatValue(value) : String(value) }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={(e) => {
        const inc = step > 0 ? step : span / 20;
        const next = e.nativeEvent.actionName === 'increment' ? value + inc : value - inc;
        const v = clamp(quantize(next, min, step), min, max);
        onChange(v);
        onChangeEnd?.(v);
      }}
      {...responder.panHandlers}
    >
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <View style={styles.tickRow}>
          {ticks.map((i) => {
            const major = i % majorTickEvery === 0;
            return (
              <View
                key={i}
                style={[styles.tick, major ? styles.tickMajor : styles.tickMinor]}
              />
            );
          })}
        </View>
        {width > 0 && (
          <>
            <View
              style={[
                styles.fill,
                { left: fillLeft, width: fillWidth },
                inactive && styles.fillInactive,
              ]}
            />
            <View
              style={[
                styles.thumb,
                { transform: [{ translateX: thumbX - 1.5 }] },
                inactive && styles.thumbInactive,
              ]}
            />
          </>
        )}
      </View>
    </View>
  );
}

export function SliderReadout({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={styles.readout}>
      <Text style={type.label}>{label}</Text>
      <Text style={[type.value, accent && { color: colors.amber }]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: TRACK_HEIGHT,
    borderRadius: radii.sm,
    backgroundColor: colors.chassis,
    borderWidth: 1,
    borderColor: colors.bezel,
    overflow: 'hidden',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.35,
  },
  tickRow: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  tick: {
    width: 1,
    backgroundColor: colors.bezelHighlight,
  },
  tickMajor: {
    height: 16,
    backgroundColor: colors.muted,
  },
  tickMinor: {
    height: 8,
  },
  fill: {
    position: 'absolute',
    bottom: 0,
    height: 3,
    backgroundColor: colors.amber,
  },
  fillInactive: {
    backgroundColor: colors.bezelHighlight,
  },
  thumb: {
    position: 'absolute',
    left: 0,
    top: 2,
    bottom: 2,
    width: 3,
    borderRadius: 2,
    backgroundColor: colors.amber,
    shadowColor: colors.amber,
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  thumbInactive: {
    backgroundColor: colors.muted,
    shadowOpacity: 0,
  },
  readout: {
    minWidth: 76,
    alignItems: 'flex-end',
  },
});

export const RulerSlider = memo(RulerSliderImpl);
export default RulerSlider;
