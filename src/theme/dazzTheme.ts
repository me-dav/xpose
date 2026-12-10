import { Platform, type TextStyle } from 'react-native';

export const colors = {
  chassis: '#0D0D0F',
  panel: '#16161A',
  bezel: '#26262E',
  bezelHighlight: '#34343E',
  amber: '#FF6B2C',
  amberDim: 'rgba(255, 107, 44, 0.35)',
  amberGlow: 'rgba(255, 107, 44, 0.18)',
  silver: '#E5E5EA',
  muted: '#8E8E98',
  black: '#000000',
  white: '#FFFFFF',
  danger: '#FF453A',
  success: '#32D74B',
  scrim: 'rgba(0, 0, 0, 0.55)',
} as const;

export const monoFamily = Platform.select({
  ios: 'Menlo',
  android: 'monospace',
  default: 'monospace',
});

export const type = {
  label: {
    fontFamily: monoFamily,
    fontSize: 10,
    letterSpacing: 1.4,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  } satisfies TextStyle,
  value: {
    fontFamily: monoFamily,
    fontSize: 13,
    letterSpacing: 0.8,
    color: colors.silver,
    fontVariant: ['tabular-nums'],
    fontWeight: '600',
  } satisfies TextStyle,
  display: {
    fontFamily: monoFamily,
    fontSize: 64,
    color: colors.amber,
    fontVariant: ['tabular-nums'],
    fontWeight: '700',
  } satisfies TextStyle,
} as const;

export const radii = {
  sm: 6,
  md: 10,
  lg: 16,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
} as const;

export const theme = { colors, type, radii, spacing, monoFamily } as const;
export default theme;
