import { Ionicons } from '@expo/vector-icons';
import React, { memo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { canExportLook, type Look } from '../looks/looks';
import { colors, radii, spacing, type } from '../theme/dazzTheme';
import { WB_MAX_KELVIN, WB_MIN_KELVIN, type GhostMode } from '../types/camera';
import { LookChips } from './LookControls';
import { RulerSlider, SliderReadout } from './RulerSlider';

type Tab = 'GHOST' | 'TUNE' | 'LOOK';
const TABS: readonly Tab[] = ['GHOST', 'TUNE', 'LOOK'];

/**
 * Live look settings, like Blackmagic's LUT menu: the chosen look can be shown on the
 * viewfinder (DISPLAY) and is tagged on every shot; it is only rendered into the photo when
 * the shot is exported from the album with the look.
 */
export interface LookPanelProps {
  looks: readonly Look[];
  selected: Look | null;
  onSelect: (look: Look | null) => void;
  onImport: () => void;
  onRemove: (look: Look) => void;
  onExport: (look: Look) => void;
  intensity: number;
  onIntensityChange: (value: number) => void;
  /** Show the look on the viewfinder. */
  display: boolean;
  onToggleDisplay: () => void;
}

const GHOST_MODE_KEYS: Record<GhostMode, { icon: keyof typeof Ionicons.glyphMap; label: string }> = {
  outline: { icon: 'body-outline', label: 'OUTLINE' },
  cutout: { icon: 'body', label: 'CUTOUT' },
  full: { icon: 'image-outline', label: 'FULL' },
};

interface Props {
  /** Panel folded down to just the tab row so the viewfinder can grow. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  // GHOST
  hasReference: boolean;
  /** Mode currently drawn (already `full` when no subject is available). */
  ghostMode: GhostMode;
  canChangeGhostMode: boolean;
  onCycleGhostMode: () => void;
  /** Status line under the buttons (e.g. why only FULL is available). */
  ghostHint: string | null;
  opacity: number;
  onOpacityChange: (value: number) => void;
  onOpacityCommit: (value: number) => void;
  isLocked: boolean;
  onToggleLock: () => void;
  isFlipped: boolean;
  onToggleFlip: () => void;
  onResetOverlay: () => void;
  // TUNE
  exposureBias: number;
  minExposureBias: number;
  maxExposureBias: number;
  supportsExposureBias: boolean;
  onExposureChange: (ev: number) => void;
  whiteBalanceKelvin: number | null;
  supportsWhiteBalance: boolean;
  onWhiteBalanceChange: (kelvin: number | null) => void;
  // LOOK
  look: LookPanelProps;
}

const formatEV = (ev: number) => `${ev > 0 ? '+' : ev < 0 ? '−' : ''}${Math.abs(ev).toFixed(1)} EV`;
const formatKelvin = (k: number | null) => (k == null ? 'AUTO' : `${Math.round(k)}K`);
const WB_NEUTRAL = 5500;

function ProControlStripImpl(props: Props) {
  const { collapsed, onToggleCollapsed } = props;
  const [tab, setTab] = useState<Tab>('GHOST');

  return (
    <View style={styles.strip}>
      <View style={[styles.tabs, collapsed && styles.tabsCollapsed]}>
        {TABS.map((t) => {
          const active = !collapsed && t === tab;
          const lit = active || (t === 'LOOK' && lookIsOn(props.look));
          return (
            <Pressable
              key={t}
              onPress={() => {
                setTab(t);
                // Tapping a tab while folded opens the panel straight onto it.
                if (collapsed) onToggleCollapsed();
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              style={[styles.tab, active && styles.tabActive]}
            >
              <View style={[styles.led, lit && styles.ledOn]} />
              <Text style={[type.label, active && styles.tabTextActive]}>{t}</Text>
            </Pressable>
          );
        })}
        <Pressable
          onPress={onToggleCollapsed}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Show controls' : 'Hide controls'}
          style={({ pressed }) => [styles.collapseButton, pressed && styles.pressed]}
        >
          <Ionicons
            name={collapsed ? 'chevron-up' : 'chevron-down'}
            size={16}
            color={colors.silver}
          />
        </Pressable>
      </View>
      {!collapsed &&
        (tab === 'GHOST' ? (
          <GhostPanel {...props} />
        ) : tab === 'TUNE' ? (
          <TunePanel {...props} />
        ) : (
          <LookPanel {...props.look} />
        ))}
    </View>
  );
}

function GhostPanel({
  hasReference,
  ghostMode,
  canChangeGhostMode,
  onCycleGhostMode,
  ghostHint,
  opacity,
  onOpacityChange,
  onOpacityCommit,
  isLocked,
  onToggleLock,
  isFlipped,
  onToggleFlip,
  onResetOverlay,
}: Props) {
  const disabled = !hasReference;
  const modeKey = GHOST_MODE_KEYS[ghostMode];
  const hint = !hasReference ? 'IMPORT A REFERENCE TO ENABLE GHOST' : ghostHint;
  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <Text style={[type.label, styles.rowLabel]}>OPACITY</Text>
        <View style={styles.sliderWrap}>
          <RulerSlider
            value={Math.round(opacity * 100)}
            min={0}
            max={100}
            step={1}
            disabled={disabled}
            onChange={(v) => onOpacityChange(v / 100)}
            onChangeEnd={(v) => onOpacityCommit(v / 100)}
            accessibilityLabel="Overlay opacity"
            formatValue={(v) => `${v}%`}
          />
        </View>
        <SliderReadout label="α" value={`${Math.round(opacity * 100)}%`} accent={!disabled} />
      </View>
      <View style={styles.buttonRow}>
        <KeyButton
          icon={modeKey.icon}
          label={modeKey.label}
          active={hasReference && ghostMode !== 'full'}
          disabled={disabled || !canChangeGhostMode}
          onPress={onCycleGhostMode}
        />
        <KeyButton
          icon={isLocked ? 'lock-closed' : 'lock-open-outline'}
          label={isLocked ? 'LOCKED' : 'UNLOCK'}
          active={isLocked}
          glow={isLocked}
          disabled={disabled}
          onPress={onToggleLock}
        />
        <KeyButton
          icon="swap-horizontal"
          label="FLIP H"
          active={isFlipped}
          disabled={disabled}
          onPress={onToggleFlip}
        />
        <KeyButton icon="refresh" label="RESET" disabled={disabled} onPress={onResetOverlay} />
      </View>
      {hint != null && <Text style={[type.label, styles.hint]}>{hint}</Text>}
    </View>
  );
}

function TunePanel({
  exposureBias,
  minExposureBias,
  maxExposureBias,
  supportsExposureBias,
  onExposureChange,
  whiteBalanceKelvin,
  supportsWhiteBalance,
  onWhiteBalanceChange,
}: Props) {
  const evRangeOk = supportsExposureBias && maxExposureBias > minExposureBias;
  const lo = evRangeOk ? minExposureBias : -1;
  const hi = evRangeOk ? maxExposureBias : 1;
  return (
    <View style={styles.panel}>
      <View style={styles.row}>
        <Text style={[type.label, styles.rowLabel]}>EXPOSURE</Text>
        <View style={styles.sliderWrap}>
          <RulerSlider
            value={Math.min(hi, Math.max(lo, exposureBias))}
            min={lo}
            max={hi}
            step={0.1}
            origin={0}
            disabled={!evRangeOk}
            onChange={onExposureChange}
            accessibilityLabel="Exposure bias"
            formatValue={formatEV}
          />
        </View>
        <Pressable
          onPress={() => onExposureChange(0)}
          disabled={!evRangeOk}
          accessibilityRole="button"
          accessibilityLabel="Reset exposure"
          style={({ pressed }) => [styles.resetChip, pressed && styles.pressed]}
        >
          <Text style={[type.value, exposureBias !== 0 && styles.amber]}>
            {evRangeOk ? formatEV(exposureBias) : 'N/A'}
          </Text>
        </Pressable>
      </View>
      <View style={styles.row}>
        <Text style={[type.label, styles.rowLabel]}>WB TEMP</Text>
        <View style={styles.sliderWrap}>
          <RulerSlider
            value={whiteBalanceKelvin ?? WB_NEUTRAL}
            min={WB_MIN_KELVIN}
            max={WB_MAX_KELVIN}
            step={100}
            origin={WB_NEUTRAL}
            inactive={whiteBalanceKelvin == null}
            disabled={!supportsWhiteBalance}
            onChange={(k) => onWhiteBalanceChange(k)}
            accessibilityLabel="White balance temperature"
            formatValue={(k) => `${k} Kelvin`}
          />
        </View>
        <Pressable
          onPress={() => onWhiteBalanceChange(null)}
          disabled={!supportsWhiteBalance}
          accessibilityRole="button"
          accessibilityLabel="Auto white balance"
          style={({ pressed }) => [styles.resetChip, pressed && styles.pressed]}
        >
          <Text style={[type.value, whiteBalanceKelvin != null && styles.amber]}>
            {supportsWhiteBalance ? formatKelvin(whiteBalanceKelvin) : 'N/A'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function lookIsOn(look: LookPanelProps) {
  return look.selected != null;
}

function LookPanel({
  looks,
  selected,
  onSelect,
  onImport,
  onRemove,
  onExport,
  intensity,
  onIntensityChange,
  display,
  onToggleDisplay,
}: LookPanelProps) {
  const hint =
    selected == null
      ? 'PICK A LOOK · LONG-PRESS AN IMPORTED ONE TO REMOVE IT'
      : 'SHOTS ARE TAGGED WITH THIS LOOK · CHOOSE ON EXPORT FROM THE ALBUM';
  return (
    <View style={styles.panel}>
      <LookChips
        looks={looks}
        selectedId={selected?.id ?? null}
        onSelect={onSelect}
        onImport={onImport}
        onRemove={onRemove}
      />
      <View style={styles.row}>
        <Text style={[type.label, styles.rowLabel]}>STRENGTH</Text>
        <View style={styles.sliderWrap}>
          <RulerSlider
            value={Math.round(intensity * 100)}
            min={0}
            max={100}
            step={1}
            disabled={selected == null}
            onChange={(v) => onIntensityChange(v / 100)}
            accessibilityLabel="Look strength"
            formatValue={(v) => `${v}%`}
          />
        </View>
        <SliderReadout
          label="LUT"
          value={`${Math.round(intensity * 100)}%`}
          accent={selected != null}
        />
      </View>
      <View style={styles.row}>
        <Pressable
          onPress={onToggleDisplay}
          disabled={selected == null}
          accessibilityRole="switch"
          accessibilityLabel="Show the look on the viewfinder"
          accessibilityState={{ checked: display, disabled: selected == null }}
          style={({ pressed }) => [
            styles.smallKey,
            styles.displayKey,
            display && selected != null && styles.keyActive,
            pressed && styles.keyPressed,
            selected == null && styles.disabled,
          ]}
        >
          <Ionicons
            name={display ? 'eye-outline' : 'eye-off-outline'}
            size={15}
            color={display && selected != null ? colors.amber : colors.silver}
          />
          <Text
            style={[type.label, styles.keyLabel, display && selected != null && styles.amber]}
          >
            {display ? 'DISPLAY LUT: ON' : 'DISPLAY LUT: OFF'}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => canExportLook(selected) && onExport(selected)}
          disabled={!canExportLook(selected)}
          accessibilityRole="button"
          accessibilityLabel="Export look as .cube"
          style={({ pressed }) => [
            styles.smallKey,
            styles.iconKey,
            pressed && styles.keyPressed,
            !canExportLook(selected) && styles.disabled,
          ]}
        >
          <Ionicons name="share-outline" size={15} color={colors.silver} />
        </Pressable>
      </View>
      {hint != null && <Text style={[type.label, styles.hint]}>{hint}</Text>}
    </View>
  );
}

interface KeyButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  active?: boolean;
  glow?: boolean;
  disabled?: boolean;
  onPress: () => void;
}

function KeyButton({ icon, label, active, glow, disabled, onPress }: KeyButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!active, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.key,
        active && styles.keyActive,
        glow && styles.keyGlow,
        pressed && styles.keyPressed,
        disabled && styles.disabled,
      ]}
    >
      <Ionicons name={icon} size={16} color={active ? colors.amber : colors.silver} />
      <Text
        style={[type.label, styles.keyLabel, active && styles.amber]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.8}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  strip: {
    backgroundColor: colors.panel,
    borderTopWidth: 1,
    borderTopColor: colors.bezel,
    borderBottomWidth: 1,
    borderBottomColor: colors.bezel,
  },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    gap: spacing.sm,
    alignItems: 'center',
  },
  tabsCollapsed: {
    paddingBottom: spacing.sm,
  },
  collapseButton: {
    marginLeft: 'auto',
    width: 34,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  tab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  tabActive: {
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  tabTextActive: {
    color: colors.silver,
  },
  led: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.bezelHighlight,
  },
  ledOn: {
    backgroundColor: colors.amber,
    shadowColor: colors.amber,
    shadowOpacity: 1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 0 },
  },
  panel: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
    minHeight: 104,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  rowLabel: {
    width: 64,
  },
  sliderWrap: {
    flex: 1,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  key: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 4,
    height: 34,
    borderRadius: radii.sm,
    backgroundColor: colors.chassis,
    borderWidth: 1,
    borderColor: colors.bezel,
  },
  keyActive: {
    borderColor: colors.amberDim,
  },
  keyGlow: {
    backgroundColor: colors.amberGlow,
    shadowColor: colors.amber,
    shadowOpacity: 0.7,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
  },
  keyPressed: {
    transform: [{ scale: 0.97 }],
    opacity: 0.8,
  },
  keyLabel: {
    color: colors.silver,
    flexShrink: 1,
  },
  smallKey: {
    height: 34,
    minWidth: 52,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    backgroundColor: colors.chassis,
    borderWidth: 1,
    borderColor: colors.bezel,
  },
  iconKey: {
    minWidth: 38,
  },
  displayKey: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
  },
  resetChip: {
    minWidth: 76,
    height: 34,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  amber: {
    color: colors.amber,
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.35,
  },
  hint: {
    textAlign: 'center',
    fontSize: 9,
  },
});

export const ProControlStrip = memo(ProControlStripImpl);
export default ProControlStrip;
