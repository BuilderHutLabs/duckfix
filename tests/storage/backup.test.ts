// @vitest-environment node
// Node's Blob reads its bytes (arrayBuffer / slice), as the browser's does.
import { BackupError, collectBackup, readBackup, restoreBackup, writeBackup, type BackupData } from '../../src/storage/backup';
import type { DocLibrary, DocMeta, Folder } from '../../src/storage/library';
import type { StoredSession } from '../../src/storage/session';
import type { Doc } from '../../src/model/document';

/** "Moje dokumenty" in memory. */
function memLibrary(docs: Array<{ meta: DocMeta; s: StoredSession }> = [], folders: Folder[] = []) {
  const map = new Map(docs.map((d) => [d.meta.id, d]));
  let fl = [...folders];
  const lib: DocLibrary = {
    list: async () => [...map.values()].map((d) => d.meta),
    save: async (meta, s) => void map.set(meta.id, { meta, s }),
    saveDoc: async () => {},
    patch: async () => {},
    load: async (id) => map.get(id)?.s ?? null,
    remove: async (id) => void map.delete(id),
    folders: async () => fl,
    saveFolders: async (list) => void (fl = [...list]),
  };
  return { lib, map, folders: () => fl };
}

/** localStorage in memory. */
function memStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    map: m,
  };
}

const doc: Doc = {
  pages: [{ id: 'p1', source: { kind: 'image', fileId: 'f1' }, rotation: 0, skewDeg: 0, flags: [], autoRotation: null, analyzed: true }],
};
const meta = (id: string, over: Partial<DocMeta> = {}): DocMeta => ({
  id,
  name: `Umowa ${id}`,
  updatedAt: 1,
  pages: 1,
  size: 5,
  thumb: 'data:image/jpeg;base64,AA',
  ...over,
});
const session = (bytes: number[]): StoredSession => ({
  doc,
  sources: [{ id: 'f1', name: 'skan.jpg', type: 'image', blob: new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }) }],
});
const sig = (id: string) => ({ id, src: 'data:image/png;base64,AA', aspect: 2, kind: 'signature' });

describe('backup file (.duckfix)', () => {
  it('everything comes back as it was: documents with their files, folders, signatures and settings', async () => {
    const { lib } = memLibrary([{ meta: meta('a', { folder: 'f' }), s: session([1, 2, 3, 4, 5]) }], [{ id: 'f', name: 'Praca' }]);
    const storage = memStorage({ 'duckfix-signatures': JSON.stringify([sig('s1')]), 'duckfix-palette': 'blue', 'duckfix-tour3': '1' });
    const file = writeBackup(await collectBackup(lib, storage, ''));
    const back = await readBackup(file);
    expect(back.docs).toHaveLength(1);
    expect(back.docs[0].meta).toMatchObject({ id: 'a', name: 'Umowa a', folder: 'f' });
    expect(new Uint8Array(await back.docs[0].session.sources[0].blob.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    expect(back.docs[0].session.sources[0]).toMatchObject({ id: 'f1', name: 'skan.jpg', type: 'image' });
    expect(back.folders).toEqual([{ id: 'f', name: 'Praca' }]);
    expect(back.settings['duckfix-palette']).toBe('blue');
    expect(JSON.parse(back.settings['duckfix-signatures'])).toEqual([sig('s1')]);
    // what only matters on this phone (the welcome card seen) is not carried over
    expect(back.settings['duckfix-tour3']).toBeUndefined();
  });

  it('a file with an electronic signature is still marked so after a restore', async () => {
    const s = session([1, 2]);
    s.sources[0] = { ...s.sources[0], type: 'pdf', signed: true };
    const { lib } = memLibrary([{ meta: meta('a'), s }]);
    const back = await readBackup(writeBackup(await collectBackup(lib, memStorage(), '')));
    expect(back.docs[0].session.sources[0].signed).toBe(true);
  });

  it('the test link keeps its own settings: a backup reads them under its name and gives them back under the plain one', async () => {
    const { lib } = memLibrary();
    const storage = memStorage({ 'duckfix-v2:duckfix-palette': 'mint' });
    const data = await collectBackup(lib, storage, 'duckfix-v2');
    expect(data.settings['duckfix-palette']).toBe('mint');
    const target = memStorage();
    await restoreBackup(data, memLibrary().lib, target, 'duckfix-v2');
    expect(target.getItem('duckfix-v2:duckfix-palette')).toBe('mint');
  });

  it('a file that is not a DuckFix backup is refused (nothing is read)', async () => {
    const err = await readBackup(new Blob(['%PDF-1.7 hello'])).catch((e) => e);
    expect(err).toBeInstanceOf(BackupError);
    expect(err.code).toBe('notBackup');
  });

  it('a backup from a newer app version says so', async () => {
    const data: BackupData = { version: 99, created: 1, docs: [], folders: [], settings: {} };
    const err = await readBackup(writeBackup(data)).catch((e) => e);
    expect(err.code).toBe('newer');
  });
});

describe('loading a backup never removes anything', () => {
  it('adds documents and folders that are missing; ones already here stay as they are', async () => {
    const source = memLibrary(
      [
        { meta: meta('a'), s: session([1]) },
        { meta: meta('b', { name: 'Nowa' }), s: session([2]) },
      ],
      [{ id: 'f', name: 'Praca' }],
    );
    const data = await readBackup(writeBackup(await collectBackup(source.lib, memStorage(), '')));
    const here = memLibrary([{ meta: meta('a', { name: 'Zmieniona tutaj' }), s: session([9]) }], [{ id: 'g', name: 'Dom' }]);
    const result = await restoreBackup(data, here.lib, memStorage(), '');
    expect(result).toEqual({ added: 1, skipped: 1, failed: [] });
    expect(here.map.get('a')!.meta.name).toBe('Zmieniona tutaj');
    expect(here.map.get('b')!.meta.name).toBe('Nowa');
    expect(
      here
        .folders()
        .map((f) => f.id)
        .sort(),
    ).toEqual(['f', 'g']);
  });

  it('signatures are joined (none lost, none twice); a setting already chosen here is kept', async () => {
    const data: BackupData = {
      version: 1,
      created: 1,
      docs: [],
      folders: [],
      settings: { 'duckfix-signatures': JSON.stringify([sig('s1'), sig('s2')]), 'duckfix-palette': 'blue', 'duckfix-lang': 'en' },
    };
    const storage = memStorage({ 'duckfix-signatures': JSON.stringify([sig('s2'), sig('s3')]), 'duckfix-palette': 'mint' });
    await restoreBackup(data, memLibrary().lib, storage, '');
    expect(JSON.parse(storage.getItem('duckfix-signatures')!).map((s: { id: string }) => s.id)).toEqual(['s2', 's3', 's1']);
    expect(storage.getItem('duckfix-palette')).toBe('mint');
    expect(storage.getItem('duckfix-lang')).toBe('en');
  });

  it('what full storage refused is reported (signatures, settings), not lost unseen', async () => {
    const data: BackupData = {
      version: 1,
      created: 1,
      docs: [],
      folders: [],
      settings: { 'duckfix-signatures': JSON.stringify([sig('s1')]), 'duckfix-palette': 'blue' },
    };
    const full = {
      getItem: () => null,
      setItem: (k: string) => {
        if (k === 'duckfix-signatures') throw new DOMException('full', 'QuotaExceededError');
      },
    };
    expect((await restoreBackup(data, memLibrary().lib, full, '')).failed).toEqual(['signatures']);
    const allFull = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    expect((await restoreBackup(data, memLibrary().lib, allFull, '')).failed.sort()).toEqual(['settings', 'signatures']);
  });
});
