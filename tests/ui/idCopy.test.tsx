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
