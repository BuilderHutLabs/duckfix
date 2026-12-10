import { describe, expect, it, vi } from 'vitest';
import { keepStorage } from '../../src/storage/persist';
import { createAppStore } from '../../src/ui/store';
import { fakeDeps, memoryLibrary } from '../ui/fixtures';
import { waitFor } from '@testing-library/react';

describe('keepStorage: the browser is asked to keep the documents', () => {
  it('asks when not kept yet, and says what the browser answered', async () => {
    const persist = vi.fn(async () => true);
    expect(await keepStorage({ persisted: async () => false, persist })).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);
  });
  it('does not ask again when already kept', async () => {
    const persist = vi.fn(async () => true);
    expect(await keepStorage({ persisted: async () => true, persist })).toBe(true);
    expect(persist).not.toHaveBeenCalled();
  });
  it('a browser without it, or one that throws: false, quietly', async () => {
    expect(await keepStorage(undefined)).toBe(false);
    expect(await keepStorage({ persisted: async () => false, persist: async () => Promise.reject(new Error('no')) })).toBe(false);
  });
});

describe('the app asks to keep the documents', () => {
  it('once a document is kept in Moje dokumenty, and only once a visit', async () => {
    const keep = vi.fn(async () => true);
    const store = createAppStore(fakeDeps({ library: memoryLibrary().library, keepStorage: keep }));
    expect(keep).not.toHaveBeenCalled(); // nothing kept yet: nothing to ask for
    await store.open([new File(['%PDF'], 'a.pdf', { type: 'application/pdf' })]);
    await waitFor(() => expect(keep).toHaveBeenCalledTimes(1));
    store.goHome();
    await store.open([new File(['%PDF'], 'b.pdf', { type: 'application/pdf' })]);
    await new Promise((r) => setTimeout(r, 50));
    expect(keep).toHaveBeenCalledTimes(1);
  });
});
