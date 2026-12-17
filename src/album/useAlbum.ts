import { Directory, File, Paths } from 'expo-file-system';
import { useCallback, useRef, useState } from 'react';

import type { PhysiqueLevel } from '../../modules/photo-look';

/**
 * A photo kept in Xpose's own album. The JPEG is never modified: the look and PHYSIQUE are
 * stored as settings and only rendered when the photo is exported (like Blackmagic records a
 * clean file and keeps the LUT as a display/monitoring choice).
 */
export interface AlbumItem {
  id: string;
  /** File name inside the album folder (the app container path changes between installs). */
  file: string;
  width: number;
  height: number;
  createdAt: number;
  /** Look picked at capture or in the editor; null = none. */
  lookId: string | null;
  lookIntensity: number;
  physique: PhysiqueLevel;
}

export type AlbumEdit = Pick<AlbumItem, 'lookId' | 'lookIntensity' | 'physique'>;

const INDEX_FILE = 'album.json';
const PHYSIQUE: readonly PhysiqueLevel[] = ['off', 'soft', 'hard'];

function albumDirectory(): Directory {
  const dir = new Directory(Paths.document, 'album');
  dir.create({ intermediates: true, idempotent: true });
  return dir;
}

/** Current file:// URI of an album photo. */
export function albumItemUri(item: AlbumItem): string {
  return new File(albumDirectory(), item.file).uri;
}

export function hasEdits(item: AlbumEdit): boolean {
  return item.lookId != null || item.physique !== 'off';
}

function sanitize(raw: unknown): AlbumItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): AlbumItem[] => {
    if (!entry || typeof entry !== 'object') return [];
    const r = entry as Record<string, unknown>;
    if (typeof r.id !== 'string' || typeof r.file !== 'string') return [];
    const num = (v: unknown, fallback: number) =>
      typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return [
      {
        id: r.id,
        file: r.file,
        width: num(r.width, 0),
        height: num(r.height, 0),
        createdAt: num(r.createdAt, 0),
        lookId: typeof r.lookId === 'string' ? r.lookId : null,
        lookIntensity: Math.min(1, Math.max(0, num(r.lookIntensity, 0.85))),
        physique: PHYSIQUE.includes(r.physique as PhysiqueLevel)
          ? (r.physique as PhysiqueLevel)
          : 'off',
      },
    ];
  });
}

function readIndex(): AlbumItem[] {
  try {
    const file = new File(albumDirectory(), INDEX_FILE);
    if (!file.exists) return [];
    const dir = albumDirectory();
    // Drop entries whose photo is gone.
    return sanitize(JSON.parse(file.textSync())).filter((item) => new File(dir, item.file).exists);
  } catch (e) {
    console.warn('[Xpose] could not read album', e);
    return [];
  }
}

function writeIndex(items: AlbumItem[]) {
  try {
    const file = new File(albumDirectory(), INDEX_FILE);
    if (!file.exists) file.create();
    file.writeSync(JSON.stringify(items));
  } catch (e) {
    console.warn('[Xpose] could not save album', e);
  }
}

/** Xpose's in-app album, newest first. */
export function useAlbum() {
  // The index is a small local JSON file, so it is read synchronously on first render.
  const [items, setItems] = useState<AlbumItem[]>(readIndex);
  const itemsRef = useRef<AlbumItem[]>(items);

  const commit = useCallback((next: AlbumItem[]) => {
    itemsRef.current = next;
    setItems(next);
    writeIndex(next);
  }, []);

  /** Moves (or copies) a JPEG into the album and records it. */
  const add = useCallback(
    (
      sourceUri: string,
      size: { width: number; height: number },
      edit: AlbumEdit,
      options: { move: boolean },
    ): AlbumItem => {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      // Keep the source's extension (library imports may be HEIC/PNG) so Photos accepts it.
      const ext = /\.([a-z0-9]{2,5})$/i.exec(sourceUri.split('?')[0])?.[1]?.toLowerCase() ?? 'jpg';
      const fileName = `${id}.${ext}`;
      const destination = new File(albumDirectory(), fileName);
      const source = new File(sourceUri);
      if (options.move) source.moveSync(destination);
      else source.copySync(destination);
      const item: AlbumItem = {
        id,
        file: fileName,
        width: size.width,
        height: size.height,
        createdAt: Date.now(),
        ...edit,
      };
      commit([item, ...itemsRef.current]);
      return item;
    },
    [commit],
  );

  const update = useCallback(
    (id: string, edit: AlbumEdit) => {
      commit(itemsRef.current.map((item) => (item.id === id ? { ...item, ...edit } : item)));
    },
    [commit],
  );

  const remove = useCallback(
    (ids: readonly string[]) => {
      const dir = albumDirectory();
      const drop = new Set(ids);
      for (const item of itemsRef.current) {
        if (!drop.has(item.id)) continue;
        try {
          const file = new File(dir, item.file);
          if (file.exists) file.delete();
        } catch {
          // already gone
        }
      }
      commit(itemsRef.current.filter((item) => !drop.has(item.id)));
    },
    [commit],
  );

  return { items, add, update, remove };
}

export type AlbumApi = ReturnType<typeof useAlbum>;
