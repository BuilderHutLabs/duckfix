import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { vi } from 'vitest';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

const paint = vi.hoisted(() => ({ items: vi.fn(async () => {}) }));
vi.mock('../../src/edit/paint', async (orig) => ({ ...(await orig<object>()), paintPageItems: paint.items }));
vi.mock('../../src/imaging/filter', () => ({ applyCanvasFilter: vi.fn() }));
vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(async () => {
    const c = document.createElement('canvas');
    c.width = 100;
    c.height = 140;
    return c;
  }),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

it("Filtr: the before / after pictures show what was put on the page (a template's text), not a blank sheet", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => ({ translate: vi.fn(), rotate: vi.fn(), drawImage: vi.fn() }) as never,
  );
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue('data:image/jpeg;base64,x');
  const doc = docWithFlags(1);
  doc.pages[0].marks = [{ id: 'm1', kind: 'text', x: 0.1, y: 0.1, w: 0.5, h: 0.05, text: 'UPOWAŻNIENIE' } as never];
  const store = createAppStore(fakeDeps());
  store.load(doc, [source]);
  render(<App store={store} />);
  fireEvent.click(screen.getByRole('button', { name: strings.moreDoc }));
  fireEvent.click(screen.getByRole('button', { name: strings.pageLook }));
  await waitFor(() => expect(paint.items).toHaveBeenCalled());
  expect(paint.items).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ marks: doc.pages[0].marks }), 100, 140);
});
