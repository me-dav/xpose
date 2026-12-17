import AsyncStorage from '@react-native-async-storage/async-storage';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';

import { exportLutAsync, inspectLutAsync } from '../../modules/photo-look';
import { BUILT_IN_LOOKS, shortLabel, type Look } from './looks';

const STORAGE_KEY = '@xpose/looks/v1';

function sanitize(raw: unknown): Look[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((item): Look[] => {
    if (!item || typeof item !== 'object') return [];
    const r = item as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.name !== 'string' || typeof r.lut !== 'string') {
      return [];
    }
    return [{ id: r.id, name: r.name, short: shortLabel(r.name), lut: r.lut, builtIn: false }];
  });
}

function looksDirectory(): Directory {
  const dir = new Directory(Paths.document, 'looks');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Built-in looks plus the `.cube` files the user imported (copied into the app's documents so
 * they survive the picker's temporary file being cleaned up).
 */
export function useLooks() {
  const [imported, setImported] = useState<Look[]>([]);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(STORAGE_KEY)
      .then((json) => {
        if (cancelled || !json) return;
        // Drop entries whose file has gone missing.
        const list = sanitize(JSON.parse(json)).filter((look) => {
          try {
            return new File(look.lut).exists;
          } catch {
            return false;
          }
        });
        setImported(list);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const persist = useCallback((list: Look[]) => {
    setImported(list);
    void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(list)).catch(() => {});
  }, []);

  const looks = useMemo(() => [...BUILT_IN_LOOKS, ...imported], [imported]);

  /** Picks a `.cube` file, validates it and adds it. Resolves to the new look, or null. */
  const importLook = useCallback(async (): Promise<Look | null> => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        copyToCacheDirectory: true,
        multiple: false,
      });
      if (result.canceled || !result.assets?.length) return null;
      const asset = result.assets[0];
      if (!asset.name.toLowerCase().endsWith('.cube')) {
        Alert.alert('Not a LUT', 'Pick a 3D LUT file ending in .cube.');
        return null;
      }
      const info = await inspectLutAsync(asset.uri);
      const id = `user-${Date.now().toString(36)}`;
      const destination = new File(looksDirectory(), `${id}.cube`);
      new File(asset.uri).copySync(destination);
      const baseName = asset.name.replace(/\.cube$/i, '');
      const name = info.title?.trim() || baseName;
      const look: Look = { id, name, short: shortLabel(name), lut: destination.uri, builtIn: false };
      persist([...imported, look]);
      return look;
    } catch (e) {
      Alert.alert('Import failed', errorMessage(e));
      return null;
    }
  }, [imported, persist]);

  const removeLook = useCallback(
    (look: Look) => {
      if (look.builtIn) return;
      try {
        const file = new File(look.lut);
        if (file.exists) file.delete();
      } catch {
        // already gone
      }
      persist(imported.filter((l) => l.id !== look.id));
    },
    [imported, persist],
  );

  /** Opens the share sheet with the look's `.cube` (Save to Files → import in Blackmagic). */
  const exportLook = useCallback(async (look: Look) => {
    try {
      const uri = await exportLutAsync(look.lut);
      await Sharing.shareAsync(uri, { dialogTitle: `${look.name} (.cube)` });
    } catch (e) {
      Alert.alert('Export failed', errorMessage(e));
    }
  }, []);

  return { looks, importLook, removeLook, exportLook };
}

export type LooksApi = ReturnType<typeof useLooks>;
