import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import React, { useCallback, useMemo, useState } from 'react';
import {
  ActionSheetIOS,
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { exportToLibrary } from '../album/exportPhotos';
import { albumItemUri, hasEdits, type AlbumApi, type AlbumItem } from '../album/useAlbum';
import type { Look } from '../looks/looks';
import { colors, radii, spacing, type } from '../theme/dazzTheme';

const COLUMNS = 3;
const GAP = 2;

interface Props {
  album: AlbumApi;
  looks: readonly Look[];
  onOpen: (item: AlbumItem) => void;
  onImport: () => void;
  onClose: () => void;
}

/** Asks whether to export with the look/PHYSIQUE rendered in, or as shot. */
export function askExportMode(count: number, anyEdits: boolean): Promise<'edited' | 'original' | null> {
  const noun = count === 1 ? 'photo' : `${count} photos`;
  if (!anyEdits) {
    return new Promise((resolve) =>
      ActionSheetIOS.showActionSheetWithOptions(
        { title: `Save ${noun} to Photos`, options: ['Save to Photos', 'Cancel'], cancelButtonIndex: 1 },
        (i) => resolve(i === 0 ? 'original' : null),
      ),
    );
  }
  return new Promise((resolve) =>
    ActionSheetIOS.showActionSheetWithOptions(
      {
        title: `Save ${noun} to Photos`,
        message: 'The copy in the Xpose album stays as it is.',
        options: ['With look & PHYSIQUE', 'Original (no filter)', 'Cancel'],
        cancelButtonIndex: 2,
      },
      (i) => resolve(i === 0 ? 'edited' : i === 1 ? 'original' : null),
    ),
  );
}

function errorMessage(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

/** Xpose's own album: photos land here first and go to Apple Photos only when exported. */
export default function AlbumScreen({ album, looks, onOpen, onImport, onClose }: Props) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const tile = Math.floor((width - GAP * (COLUMNS - 1)) / COLUMNS);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);

  const lookById = useMemo(() => new Map(looks.map((l) => [l.id, l])), [looks]);
  const selectedItems = useMemo(
    () => album.items.filter((item) => selected.has(item.id)),
    [album.items, selected],
  );

  const toggleSelecting = useCallback(() => {
    setSelecting((s) => !s);
    setSelected(new Set());
  }, []);

  const onPressItem = useCallback(
    (item: AlbumItem) => {
      if (!selecting) {
        onOpen(item);
        return;
      }
      void Haptics.selectionAsync();
      setSelected((prev) => {
        const next = new Set(prev);
        if (next.has(item.id)) next.delete(item.id);
        else next.add(item.id);
        return next;
      });
    },
    [selecting, onOpen],
  );

  const onExport = useCallback(async () => {
    if (!selectedItems.length || busy) return;
    const mode = await askExportMode(selectedItems.length, selectedItems.some(hasEdits));
    if (!mode) return;
    setBusy(true);
    try {
      const count = await exportToLibrary(selectedItems, looks, mode);
      if (count != null) {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        Alert.alert('Saved to Photos', `${count} ${count === 1 ? 'photo' : 'photos'} exported.`);
        setSelecting(false);
        setSelected(new Set());
      }
    } catch (e) {
      Alert.alert('Export failed', errorMessage(e));
    } finally {
      setBusy(false);
    }
  }, [selectedItems, busy, looks]);

  const onDelete = useCallback(() => {
    if (!selectedItems.length) return;
    const n = selectedItems.length;
    Alert.alert(
      `Delete ${n === 1 ? 'photo' : `${n} photos`}?`,
      'They are removed from the Xpose album. Photos already exported stay in Apple Photos.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            album.remove(selectedItems.map((i) => i.id));
            setSelected(new Set());
            setSelecting(false);
          },
        },
      ],
    );
  }, [selectedItems, album]);

  const renderItem = useCallback(
    ({ item }: { item: AlbumItem }) => {
      const look = item.lookId ? lookById.get(item.lookId) : undefined;
      const isSelected = selected.has(item.id);
      return (
        <Pressable
          onPress={() => onPressItem(item)}
          onLongPress={() => {
            if (selecting) return;
            setSelecting(true);
            setSelected(new Set([item.id]));
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          }}
          accessibilityRole="imagebutton"
          accessibilityLabel={look ? `Photo with look ${look.name}` : 'Photo'}
          accessibilityState={{ selected: isSelected }}
          style={{ width: tile, height: tile }}
        >
          <Image source={{ uri: albumItemUri(item) }} style={styles.thumb} resizeMode="cover" />
          {(look != null || item.physique !== 'off') && (
            <View style={styles.badge}>
              <Text style={[type.label, styles.badgeText]} numberOfLines={1}>
                {[look?.short, item.physique !== 'off' ? 'PHY' : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          )}
          {selecting && (
            <View style={[styles.check, isSelected && styles.checkOn]}>
              {isSelected && <Ionicons name="checkmark" size={14} color={colors.chassis} />}
            </View>
          )}
          {isSelected && <View pointerEvents="none" style={styles.selectedTint} />}
        </Pressable>
      );
    },
    [lookById, selected, selecting, tile, onPressItem],
  );

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={onClose}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Back to camera"
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="camera-outline" size={20} color={colors.silver} />
        </Pressable>
        <Text style={[type.value, styles.title]}>
          ALBUM <Text style={styles.count}>{album.items.length}</Text>
        </Text>
        <View style={styles.topRight}>
          {!selecting && (
            <Pressable
              onPress={onImport}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Import photos from your library"
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="add" size={20} color={colors.silver} />
            </Pressable>
          )}
          <Pressable
            onPress={toggleSelecting}
            disabled={!album.items.length}
            accessibilityRole="button"
            accessibilityLabel={selecting ? 'Cancel selection' : 'Select photos'}
            style={({ pressed }) => [
              styles.textButton,
              selecting && styles.textButtonActive,
              !album.items.length && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[type.label, styles.textButtonLabel, selecting && styles.amber]}>
              {selecting ? 'CANCEL' : 'SELECT'}
            </Text>
          </Pressable>
        </View>
      </View>

      <FlatList
        data={album.items}
        keyExtractor={(item) => item.id}
        renderItem={renderItem}
        numColumns={COLUMNS}
        columnWrapperStyle={styles.gridRow}
        contentContainerStyle={[
          styles.grid,
          { paddingBottom: (selecting ? 72 : spacing.lg) + insets.bottom },
        ]}
        ListEmptyComponent={
          <View style={styles.empty}>
            <Ionicons name="images-outline" size={36} color={colors.muted} />
            <Text style={[type.label, styles.emptyText]}>
              PHOTOS YOU TAKE LAND HERE FIRST.{'\n'}EXPORT THEM TO APPLE PHOTOS WITH OR WITHOUT THE LOOK.
            </Text>
          </View>
        }
      />

      {selecting && (
        <View style={[styles.actionBar, { paddingBottom: insets.bottom + spacing.sm }]}>
          <Pressable
            onPress={onDelete}
            disabled={!selectedItems.length || busy}
            accessibilityRole="button"
            accessibilityLabel="Delete selected photos"
            style={({ pressed }) => [
              styles.actionButton,
              (!selectedItems.length || busy) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="trash-outline" size={16} color={colors.danger} />
            <Text style={[type.label, { color: colors.danger }]}>DELETE</Text>
          </Pressable>
          <Text style={type.label}>{selectedItems.length} SELECTED</Text>
          <Pressable
            onPress={() => void onExport()}
            disabled={!selectedItems.length || busy}
            accessibilityRole="button"
            accessibilityLabel="Export selected photos to Apple Photos"
            style={({ pressed }) => [
              styles.actionButton,
              styles.exportButton,
              (!selectedItems.length || busy) && styles.disabled,
              pressed && styles.pressed,
            ]}
          >
            {busy ? (
              <ActivityIndicator size="small" color={colors.chassis} />
            ) : (
              <>
                <Ionicons name="share-outline" size={16} color={colors.chassis} />
                <Text style={[type.label, styles.exportText]}>EXPORT</Text>
              </>
            )}
          </Pressable>
        </View>
      )}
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
  topRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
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
  count: {
    color: colors.amber,
  },
  textButton: {
    height: 34,
    paddingHorizontal: spacing.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.panel,
  },
  textButtonActive: {
    borderColor: colors.amberDim,
  },
  textButtonLabel: {
    color: colors.silver,
  },
  grid: {
    gap: GAP,
  },
  gridRow: {
    gap: GAP,
  },
  thumb: {
    width: '100%',
    height: '100%',
    backgroundColor: colors.panel,
  },
  badge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    maxWidth: '90%',
    paddingHorizontal: 5,
    paddingVertical: 2,
    borderRadius: radii.sm,
    backgroundColor: colors.scrim,
  },
  badgeText: {
    fontSize: 8,
    color: colors.amber,
  },
  check: {
    position: 'absolute',
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.white,
    backgroundColor: 'rgba(0,0,0,0.3)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  selectedTint: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 2,
    borderColor: colors.amber,
  },
  empty: {
    alignItems: 'center',
    paddingTop: 120,
    paddingHorizontal: spacing.xl * 2,
    gap: spacing.md,
  },
  emptyText: {
    textAlign: 'center',
    lineHeight: 16,
  },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    backgroundColor: colors.panel,
    borderTopWidth: 1,
    borderTopColor: colors.bezel,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 36,
    minWidth: 100,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.bezel,
    backgroundColor: colors.chassis,
  },
  exportButton: {
    backgroundColor: colors.amber,
    borderColor: colors.amber,
  },
  exportText: {
    color: colors.chassis,
    fontWeight: '700',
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
