import { Ionicons } from '@expo/vector-icons';
import React, { memo } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import type { PhysiqueLevel } from '../../modules/photo-look';
import { PHYSIQUE_LABEL, PHYSIQUE_LEVELS, type Look } from '../looks/looks';
import { colors, radii, spacing, type } from '../theme/dazzTheme';

interface LookChipsProps {
  looks: readonly Look[];
  selectedId: string | null;
  onSelect: (look: Look | null) => void;
  onImport: () => void;
  onRemove: (look: Look) => void;
  disabled?: boolean;
}

/** NONE + every look + "IMPORT .CUBE". Long-press an imported look to delete it. */
function LookChipsImpl({ looks, selectedId, onSelect, onImport, onRemove, disabled }: LookChipsProps) {
  const confirmRemove = (look: Look) => {
    if (look.builtIn) return;
    Alert.alert('Remove look?', `"${look.name}" will be removed from Xpose.`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => onRemove(look) },
    ]);
  };

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.chips}
      keyboardShouldPersistTaps="handled"
    >
      <Chip label="NONE" active={selectedId == null} disabled={disabled} onPress={() => onSelect(null)} />
      {looks.map((look) => (
        <Chip
          key={look.id}
          label={look.short}
          active={look.id === selectedId}
          imported={!look.builtIn}
          disabled={disabled}
          onPress={() => onSelect(look)}
          onLongPress={() => confirmRemove(look)}
        />
      ))}
      <Pressable
        onPress={onImport}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel="Import a .cube LUT"
        style={({ pressed }) => [styles.chip, styles.importChip, pressed && styles.pressed]}
      >
        <Ionicons name="add" size={14} color={colors.muted} />
        <Text style={type.label}>.CUBE</Text>
      </Pressable>
    </ScrollView>
  );
}

interface ChipProps {
  label: string;
  active: boolean;
  imported?: boolean;
  disabled?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}

function Chip({ label, active, imported, disabled, onPress, onLongPress }: ChipProps) {
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`Look ${label}`}
      accessibilityState={{ selected: active, disabled: !!disabled }}
      style={({ pressed }) => [
        styles.chip,
        active && styles.chipActive,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      {imported && <View style={[styles.dot, active && styles.dotActive]} />}
      <Text style={[type.label, styles.chipText, active && styles.amber]}>{label}</Text>
    </Pressable>
  );
}

interface PhysiqueSwitchProps {
  value: PhysiqueLevel;
  onChange: (level: PhysiqueLevel) => void;
  disabled?: boolean;
}

/** OFF / SOFT / HARD segmented switch for the PHYSIQUE effect. */
function PhysiqueSwitchImpl({ value, onChange, disabled }: PhysiqueSwitchProps) {
  return (
    <View style={[styles.segment, disabled && styles.disabled]}>
      {PHYSIQUE_LEVELS.map((level) => {
        const active = level === value;
        return (
          <Pressable
            key={level}
            onPress={() => onChange(level)}
            disabled={disabled}
            accessibilityRole="button"
            accessibilityLabel={`Physique ${PHYSIQUE_LABEL[level]}`}
            accessibilityState={{ selected: active }}
            style={[styles.segmentItem, active && styles.segmentItemActive]}
          >
            <Text style={[type.label, styles.chipText, active && styles.amber]}>
              {PHYSIQUE_LABEL[level]}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: {
    gap: spacing.xs + 2,
    alignItems: 'center',
    paddingRight: spacing.sm,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 30,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  chipActive: {
    borderColor: colors.amber,
    backgroundColor: colors.amberGlow,
  },
  importChip: {
    borderStyle: 'dashed',
    gap: 2,
  },
  chipText: {
    color: colors.silver,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.muted,
  },
  dotActive: {
    backgroundColor: colors.amber,
  },
  segment: {
    flexDirection: 'row',
    padding: 3,
    gap: 3,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  segmentItem: {
    flex: 1,
    height: 26,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm - 2,
  },
  segmentItemActive: {
    backgroundColor: colors.bezel,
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
});

export const LookChips = memo(LookChipsImpl);
export const PhysiqueSwitch = memo(PhysiqueSwitchImpl);
