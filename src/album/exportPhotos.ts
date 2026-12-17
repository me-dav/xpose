import * as MediaLibrary from 'expo-media-library';
import { Alert, Linking } from 'react-native';

import { renderLookAsync } from '../../modules/photo-look';
import type { Look } from '../looks/looks';
import { albumItemUri, hasEdits, type AlbumItem } from './useAlbum';

async function ensureLibraryAccess(): Promise<boolean> {
  const perm = await MediaLibrary.requestPermissionsAsync(true);
  if (perm.granted) return true;
  Alert.alert('Photos access needed', 'Allow Xpose to add photos to your library to export.', [
    { text: 'Cancel', style: 'cancel' },
    { text: 'Open Settings', onPress: () => void Linking.openSettings() },
  ]);
  return false;
}

/**
 * Saves album photos to Apple Photos, either as shot (`original`) or with their look and
 * PHYSIQUE rendered in. Resolves to the number of photos saved, or null if access was denied.
 */
export async function exportToLibrary(
  items: readonly AlbumItem[],
  looks: readonly Look[],
  mode: 'edited' | 'original',
): Promise<number | null> {
  if (!(await ensureLibraryAccess())) return null;
  let saved = 0;
  for (const item of items) {
    const uri = albumItemUri(item);
    const look = item.lookId ? looks.find((l) => l.id === item.lookId) : undefined;
    const lut = look?.lut ?? null;
    if (mode === 'edited' && (lut != null || item.physique !== 'off') && hasEdits(item)) {
      const result = await renderLookAsync(uri, {
        lut,
        intensity: item.lookIntensity,
        physique: item.physique,
      });
      await MediaLibrary.Asset.create(result.uri);
    } else {
      await MediaLibrary.Asset.create(uri);
    }
    saved += 1;
  }
  return saved;
}
