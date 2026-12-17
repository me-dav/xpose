import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { renderLookPreviewAsync, type LookPreview, type PhysiqueLevel } from '../../modules/photo-look';
import { exportToLibrary } from '../album/exportPhotos';
import { albumItemUri, type AlbumEdit, type AlbumItem } from '../album/useAlbum';
import { LookChips, PhysiqueSwitch } from '../components/LookControls';
import { RulerSlider, SliderReadout } from '../components/RulerSlider';
import { canExportLook, type Look } from '../looks/looks';
import type { LooksApi } from '../looks/useLooks';
import { colors, radii, spacing, type } from '../theme/dazzTheme';
import { askExportMode } from './AlbumScreen';

interface Props {
  item: AlbumItem;
  looksApi: LooksApi;
  /** Stores the look/strength/PHYSIQUE on the album item (the JPEG is never changed). */
  onCommit: (edit: AlbumEdit) => void;
  onDelete: () => void;
  onClose: () => void;
}

/**
 * Editor for one album photo: look (LUT) and strength, and PHYSIQUE. Edits are kept as
 * settings on the album item and rendered only when the photo is exported to Apple Photos.
 */
export default function EditScreen({ item, looksApi, onCommit, onDelete, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { looks, importLook, removeLook, exportLook } = looksApi;
  const photo = { uri: albumItemUri(item) };

  const [look, setLook] = useState<Look | null>(
    () => looks.find((l) => l.id === item.lookId) ?? null,
  );
  const [intensity, setIntensity] = useState(item.lookIntensity);
  const [physique, setPhysique] = useState<PhysiqueLevel>(item.physique);
  const [preview, setPreview] = useState<{ key: string; result: LookPreview } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [holding, setHolding] = useState(false);

  const lut = look?.lut ?? null;
  const hasEdit = lut != null || physique !== 'off';
  // Identifies the preview the current settings need; null when there is nothing to render.
  const previewKey = hasEdit ? `${lut ?? ''}|${physique}` : null;

  // Re-render the small previews whenever the look or PHYSIQUE changes. Intensity is only an
  // opacity on top, so dragging the slider costs nothing.
  useEffect(() => {
    if (previewKey == null) return;
    let cancelled = false;
    renderLookPreviewAsync(photo.uri, lut, physique)
      .then((result) => {
        if (!cancelled) setPreview({ key: previewKey, result });
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setFailedKey(previewKey);
        Alert.alert('Preview failed', e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [photo.uri, previewKey, lut, physique]);

  const rendering = previewKey != null && preview?.key !== previewKey && failedKey !== previewKey;
  // While a new preview renders, the previous one stays up instead of flashing the original.
  const shown = previewKey != null ? (preview?.result ?? null) : null;

  const onSelectLook = useCallback((next: Look | null) => {
    setLook(next);
    void Haptics.selectionAsync();
  }, []);

  const onImport = useCallback(async () => {
    const added = await importLook();
    if (added) setLook(added);
  }, [importLook]);

  const onRemove = useCallback(
    (target: Look) => {
      if (look?.id === target.id) setLook(null);
      removeLook(target);
    },
    [look, removeLook],
  );

  const onPhysique = useCallback((level: PhysiqueLevel) => {
    setPhysique(level);
    void Haptics.selectionAsync();
  }, []);

  const currentEdit = useCallback(
    (): AlbumEdit => ({ lookId: look?.id ?? null, lookIntensity: intensity, physique }),
    [look, intensity, physique],
  );

  const onBack = useCallback(() => {
    onCommit(currentEdit());
    onClose();
  }, [onCommit, currentEdit, onClose]);

  const onExport = useCallback(async () => {
    if (saving) return;
    const edit = currentEdit();
    onCommit(edit);
    const mode = await askExportMode(1, hasEdit);
    if (!mode) return;
    setSaving(true);
    try {
      const count = await exportToLibrary([{ ...item, ...edit }], looks, mode);
      if (count != null) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Saved to Photos', mode === 'edited' ? 'Exported with the look.' : 'Exported the original.');
      }
    } catch (e) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      Alert.alert('Export failed', e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }, [saving, currentEdit, onCommit, hasEdit, item, looks]);

  const onTrash = useCallback(() => {
    Alert.alert('Delete photo?', 'It is removed from the Xpose album.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onDelete },
    ]);
  }, [onDelete]);

  const baseUri = shown?.baseUri ?? photo.uri;
  const gradedUri = lut != null ? shown?.gradedUri : undefined;
  const physiqueHint =
    physique !== 'off' && shown?.personFound === false
      ? 'NO PERSON FOUND · PHYSIQUE ON WHOLE PHOTO'
      : null;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={onBack}
          disabled={saving}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back to album"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.silver} />
        </Pressable>
        <Text style={[type.value, styles.title]}>EDIT</Text>
        <View style={styles.topRight}>
          <Pressable
            onPress={onTrash}
            disabled={saving}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Delete photo"
            style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
          >
            <Ionicons name="trash-outline" size={18} color={colors.danger} />
          </Pressable>
          <Pressable
            onPress={() => void onExport()}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel="Export to Apple Photos"
            style={({ pressed }) => [
              styles.saveButton,
              saving && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator size="small" color={colors.chassis} />
            ) : (
              <Text style={[type.value, styles.saveText]}>EXPORT</Text>
            )}
          </Pressable>
        </View>
      </View>

      <Pressable
        style={styles.stage}
        onPressIn={() => setHolding(true)}
        onPressOut={() => setHolding(false)}
        accessibilityRole="image"
        accessibilityLabel="Photo preview. Press and hold to see the original."
      >
        <Image source={{ uri: baseUri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        {gradedUri != null && (
          <Image
            source={{ uri: gradedUri }}
            style={[StyleSheet.absoluteFill, { opacity: intensity }]}
            resizeMode="contain"
          />
        )}
        {holding && (
          <Image source={{ uri: photo.uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        )}
        <View pointerEvents="none" style={styles.stageHud}>
          <View style={styles.hudChip}>
            <Text style={[type.label, holding && styles.amber]}>
              {holding ? 'ORIGINAL' : hasEdit ? 'HOLD TO COMPARE' : 'PICK A LOOK OR PHYSIQUE'}
            </Text>
          </View>
          {rendering && <ActivityIndicator size="small" color={colors.amber} />}
        </View>
      </Pressable>

      <View style={[styles.panel, { paddingBottom: insets.bottom + spacing.md }]}>
        <View style={styles.rowHeader}>
          <Text style={type.label}>LOOK</Text>
          {canExportLook(look) && (
            <Pressable
              onPress={() => void exportLook(look)}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={`Export ${look.name} as .cube`}
              style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
            >
              <Ionicons name="share-outline" size={13} color={colors.silver} />
              <Text style={[type.label, styles.linkText]}>EXPORT .CUBE</Text>
            </Pressable>
          )}
        </View>
        <LookChips
          looks={looks}
          selectedId={look?.id ?? null}
          onSelect={onSelectLook}
          onImport={() => void onImport()}
          onRemove={onRemove}
          disabled={saving}
        />

        <View style={styles.row}>
          <Text style={[type.label, styles.rowLabel]}>STRENGTH</Text>
          <View style={styles.sliderWrap}>
            <RulerSlider
              value={Math.round(intensity * 100)}
              min={0}
              max={100}
              step={1}
              disabled={look == null || saving}
              onChange={(v) => setIntensity(v / 100)}
              accessibilityLabel="Look strength"
              formatValue={(v) => `${v}%`}
            />
          </View>
          <SliderReadout label="LUT" value={`${Math.round(intensity * 100)}%`} accent={look != null} />
        </View>

        <View style={styles.row}>
          <Text style={[type.label, styles.rowLabel]}>PHYSIQUE</Text>
          <View style={styles.sliderWrap}>
            <PhysiqueSwitch value={physique} onChange={onPhysique} disabled={saving} />
          </View>
        </View>
        {physiqueHint != null && <Text style={[type.label, styles.hint]}>{physiqueHint}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.chassis,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  iconButton: {
    width: 40,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.panel,
  },
  title: {
    letterSpacing: 4,
  },
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  saveButton: {
    minWidth: 92,
    height: 34,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.amber,
  },
  saveText: {
    color: colors.chassis,
    fontSize: 12,
  },
  stage: {
    flex: 1,
    backgroundColor: colors.black,
  },
  stageHud: {
    position: 'absolute',
    top: spacing.sm,
    left: spacing.md,
    right: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  hudChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.scrim,
  },
  panel: {
    backgroundColor: colors.panel,
    borderTopWidth: 1,
    borderTopColor: colors.bezel,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.sm,
  },
  rowHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  linkButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  linkText: {
    color: colors.silver,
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
  hint: {
    textAlign: 'center',
    fontSize: 9,
  },
  amber: {
    color: colors.amber,
  },
  pressed: {
    opacity: 0.6,
  },
  disabled: {
    opacity: 0.4,
  },
});
