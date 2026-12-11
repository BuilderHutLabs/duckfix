import type { SourceFile } from '../import/importFiles';
import type { Doc } from '../model/document';
import type { DocLibrary, DocMeta, Folder } from './library';
import type { StoredSession } from './session';

/**
 * "Kopia zapasowa": everything the app keeps on this phone in one file (.duckfix), to move to
 * another phone or keep safe. The file is plain: a first line saying what it is, the length of a
 * JSON description, the description (documents, folders, settings), then the documents' files one
 * after another (their sizes are in the description). Nothing is compressed: PDFs and photos are
 * compressed already.
 */

export const BACKUP_VERSION = 1;
const MAGIC = 'DUCKFIX-BACKUP\n';
export const BACKUP_EXT = '.duckfix';

export interface BackupDoc {
  meta: DocMeta;
  session: StoredSession;
}

export interface BackupData {
  version: number;
  created: number;
  docs: BackupDoc[];
  folders: Folder[];
  /** Settings by their plain name (without the test link's prefix). */
  settings: Record<string, string>;
}

export type BackupErrorCode = 'notBackup' | 'newer' | 'damaged';
export class BackupError extends Error {
  constructor(readonly code: BackupErrorCode) {
    super(code);
    this.name = 'BackupError';
  }
}

/** What is carried over: signatures and stamps, "Moje dane", Szybko wstaw, looks and choices. Not what only matters here (downloads, tips seen). */
export const BACKUP_SETTINGS = [
  'duckfix-signatures',
  'duckfix-signature',
  'duckfix-sign-date',
  'duckfix-my-data',
  'duckfix-quick',
  'duckfix-stamp-ink',
  'duckfix-watermark',
  'duckfix-edit-style',
  'duckfix-export',
  'duckfix-qr',
  'duckfix-palette',
  'duckfix-lang',
  'wduck-theme',
  'duckfix-text-size',
  'duckfix-grid',
  'duckfix-motion',
  'wduck.autoRotate',
  'wduck.deskew',
  'wduck.detectBlank',
  'duckfix-docs-sort',
  'duckfix-docs-view',
  'duckfix-scan-filter',
  'duckfix-auto-shot',
] as const;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;
const named = (ns: string, key: string) => (ns ? `${ns}:${key}` : key);

/** Everything in "Moje dokumenty" and the settings, read for a backup. */
export async function collectBackup(lib: DocLibrary, storage: StorageLike, ns: string): Promise<BackupData> {
  const docs: BackupDoc[] = [];
  for (const meta of await lib.list()) {
    const session = await lib.load(meta.id);
    if (session) docs.push({ meta, session });
  }
  const settings: Record<string, string> = {};
  for (const key of BACKUP_SETTINGS) {
    const v = storage.getItem(named(ns, key));
    if (v !== null) settings[key] = v;
  }
  return { version: BACKUP_VERSION, created: Date.now(), docs, folders: await lib.folders(), settings };
}

interface Header {
  version: number;
  created: number;
  folders: Folder[];
  settings: Record<string, string>;
  docs: Array<{
    meta: DocMeta;
    doc: Doc;
    sources: Array<{ id: string; name: string; type: SourceFile['type']; mime: string; size: number; signed?: boolean }>;
  }>;
}

/** The backup as one file (the documents' files are not read into memory: the Blob only joins them). */
export function writeBackup(data: BackupData): Blob {
  const header: Header = {
    version: data.version,
    created: data.created,
    folders: data.folders,
    settings: data.settings,
    docs: data.docs.map(({ meta, session }) => ({
      meta,
      doc: session.doc,
      sources: session.sources.map((s) => ({
        id: s.id,
        name: s.name,
        type: s.type,
        mime: s.blob.type,
        size: s.blob.size,
        ...(s.signed ? { signed: true } : {}),
      })),
    })),
  };
  const json = new TextEncoder().encode(JSON.stringify(header));
  const parts: BlobPart[] = [MAGIC, `${json.length}\n`, json as BlobPart];
  for (const d of data.docs) for (const s of d.session.sources) parts.push(s.blob);
  return new Blob(parts, { type: 'application/octet-stream' });
}

/** Reads a backup file; says when it is not one, is from a newer app or is cut short. */
export async function readBackup(file: Blob): Promise<BackupData> {
  const head = new TextDecoder().decode(await file.slice(0, 64).arrayBuffer());
  if (!head.startsWith(MAGIC)) throw new BackupError('notBackup');
  const lenEnd = head.indexOf('\n', MAGIC.length);
  const len = Number(head.slice(MAGIC.length, lenEnd));
  if (lenEnd < 0 || !Number.isInteger(len) || len <= 0) throw new BackupError('damaged');
  const start = lenEnd + 1;
  let header: Header;
  try {
    header = JSON.parse(new TextDecoder().decode(await file.slice(start, start + len).arrayBuffer())) as Header;
  } catch {
    throw new BackupError('damaged');
  }
  if (typeof header.version !== 'number' || header.version > BACKUP_VERSION)
    throw new BackupError(header.version > BACKUP_VERSION ? 'newer' : 'damaged');
  let at = start + len;
  const docs: BackupDoc[] = (header.docs ?? []).map((d) => ({
    meta: d.meta,
    session: {
      doc: d.doc,
      sources: d.sources.map((s) => {
        const blob = file.slice(at, at + s.size, s.mime);
        at += s.size;
        return { id: s.id, name: s.name, type: s.type, blob, ...(s.signed ? { signed: true } : {}) };
      }),
    },
  }));
  if (at > file.size) throw new BackupError('damaged');
  return { version: header.version, created: header.created, docs, folders: header.folders ?? [], settings: header.settings ?? {} };
}

/** Joins two signature lists: those here first, then the backup's ones not here yet. */
function joinSignatures(here: string | null, backup: string): string {
  try {
    const a = here ? (JSON.parse(here) as Array<{ id?: string }>) : [];
    const b = JSON.parse(backup) as Array<{ id?: string }>;
    if (!Array.isArray(a) || !Array.isArray(b)) return here ?? backup;
    const ids = new Set(a.map((s) => s.id));
    return JSON.stringify([...a, ...b.filter((s) => !s.id || !ids.has(s.id))]);
  } catch {
    return here ?? backup;
  }
}

/**
 * Loading a backup adds and never removes: documents and folders not here yet are added (a
 * document already here stays as it is here), signatures are joined, and a setting is taken only
 * where none was chosen here.
 */
export async function restoreBackup(
  data: BackupData,
  lib: DocLibrary,
  storage: StorageLike,
  ns: string,
): Promise<{ added: number; skipped: number; failed: Array<'signatures' | 'settings'> }> {
  const here = new Set((await lib.list()).map((m) => m.id));
  /** What could not be put back (full storage): signatures and stamps, or settings. */
  const failed = new Set<'signatures' | 'settings'>();
  let added = 0;
  let skipped = 0;
  for (const d of data.docs) {
    if (here.has(d.meta.id)) {
      skipped++;
      continue;
    }
    await lib.save(d.meta, d.session);
    added++;
  }
  const folders = await lib.folders();
  const known = new Set(folders.map((f) => f.id));
  const extra = data.folders.filter((f) => !known.has(f.id));
  if (extra.length) await lib.saveFolders([...folders, ...extra]);
  for (const [key, value] of Object.entries(data.settings)) {
    if (!(BACKUP_SETTINGS as readonly string[]).includes(key)) continue;
    const k = named(ns, key);
    try {
      if (key === 'duckfix-signatures') storage.setItem(k, joinSignatures(storage.getItem(k), value));
      else if (storage.getItem(k) === null) storage.setItem(k, value);
    } catch {
      // full or blocked storage: the documents are in, this is not; said in the note, so it is not lost unseen
      failed.add(key === 'duckfix-signatures' || key === 'duckfix-signature' ? 'signatures' : 'settings');
    }
  }
  return { added, skipped, failed: [...failed] };
}

/** "DuckFix kopia 2026-12-09.duckfix" */
export function backupFileName(now = new Date()): string {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return `DuckFix kopia ${day}${BACKUP_EXT}`;
}
