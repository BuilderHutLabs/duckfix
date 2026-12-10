import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

import { App } from '../../src/ui/App';
import { HOME_TOOLS } from '../../src/ui/Home';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { fakeDeps } from './fixtures';

const photo = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
function openSheet() {
  const store = createAppStore(fakeDeps());
  render(<App store={store} />);
  fireEvent.click(within(document.querySelector('.tool-row') as HTMLElement).getByRole('button', { name: strings.toolIdCopy }));
  return { store, sheet: screen.getByRole('dialog', { name: strings.idCopyTitle }) };
}

describe('Kopia dowodu on the start screen', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('the tile comes after Nowy dokument', () => {
    expect(HOME_TOOLS.indexOf('idcopy')).toBe(HOME_TOOLS.indexOf('create') + 1);
  });

  it('"Z galerii": the two photos chosen go to the crop screen as the front and the back of a card', () => {
    const { store, sheet } = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.idCopyGallery) }));
    const input = document.querySelector('input.id-copy-input') as HTMLInputElement;
    const front = photo('przod.jpg');
    const back = photo('tyl.jpg');
    fireEvent.change(input, { target: { files: [front, back] } });
    const s = store.getState();
    expect(s.scanPhoto).toBe(front);
    expect(s.scanQueue).toEqual([back]);
    expect(s.scanCardFiles).toEqual([front, back]);
    expect(screen.queryByRole('dialog', { name: strings.idCopyTitle })).toBeNull();
  });

  it('more than two photos: the first two are used', () => {
    const { store, sheet } = openSheet();
    fireEvent.click(within(sheet).getByRole('button', { name: new RegExp(strings.idCopyGallery) }));
    const files = [photo('a.jpg'), photo('b.jpg'), photo('c.jpg')];
    fireEvent.change(document.querySelector('input.id-copy-input') as HTMLInputElement, { target: { files } });
    expect(store.getState().scanCardFiles).toEqual(files.slice(0, 2));
  });

  it('"Zrób zdjęcia" is offered where the app can show the camera itself', () => {
    vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia: vi.fn() } });
    const { sheet } = openSheet();
    expect(within(sheet).getByRole('button', { name: new RegExp(strings.idCopyCamera) })).toBeTruthy();
  });

  it('without a camera in the app only the gallery is offered', () => {
    const { sheet } = openSheet();
    expect(within(sheet).queryByRole('button', { name: new RegExp(strings.idCopyCamera) })).toBeNull();
  });
});

describe('the page of Kopia dowodu', () => {
  it('is named "Kopia dowodu" and is not looked at for turning (the app laid it out upright)', async () => {
    const importFiles = vi.fn(async (files: File[]) => ({
      sources: [{ id: 'f1', name: files[0].name, type: 'image' as const, blob: files[0] }],
      pages: [
        {
          id: 'n1',
          source: { kind: 'image' as const, fileId: 'f1', baseRotation: 0 as const },
          rotation: 0 as const,
          skewDeg: 0,
          flags: [],
          autoRotation: null,
          analyzed: false,
        },
      ],
    }));
    const analyzePages = vi.fn(async () => {});
    const store = createAppStore(fakeDeps({ importFiles: importFiles as never, analyzePages }));
    await store.addScan(new Blob(['jpg'], { type: 'image/jpeg' }), null, { card: true });
    expect(importFiles.mock.calls[0][0][0].name).toMatch(new RegExp(`^${strings.toolIdCopy} \\d{4}-\\d{2}-\\d{2}\\.jpg$`));
    const page = store.getState().doc.pages[0];
    expect(page.analyzed).toBe(true);
    expect(page.flags).toEqual([]);
    expect(analyzePages).not.toHaveBeenCalled();
  });

  it('an ordinary scan is still called "Skan" and looked at', async () => {
    const importFiles = vi.fn(fakeDeps().importFiles);
    const store = createAppStore(fakeDeps({ importFiles }));
    await store.addScan(new Blob(['jpg'], { type: 'image/jpeg' }));
    expect(importFiles.mock.calls[0][0][0].name).toMatch(new RegExp(`^${strings.scanName} `));
    expect(store.getState().doc.pages[0].analyzed).toBe(false);
  });
});
