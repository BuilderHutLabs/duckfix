import { render, screen } from '@testing-library/react';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, page, source } from './fixtures';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

const open = (doc: Parameters<ReturnType<typeof createAppStore>['load']>[0]) => {
  const store = createAppStore(fakeDeps());
  store.load(doc, [source]);
  render(<App store={store} />);
};

describe('the editor top bar says what was found', () => {
  it('pages to check: how many', () => {
    open(docWithFlags(3, { 1: ['blank'] }));
    expect(screen.getByRole('button', { name: new RegExp(strings.toCheck(1)) })).toBeTruthy();
  });
  it('looked at and nothing to check: "Wszystko gra", never "0 do sprawdzenia"', () => {
    open(docWithFlags(2));
    expect(screen.getByText(strings.allChecked)).toBeTruthy();
    expect(screen.queryByText(strings.toCheckShort(0))).toBeNull();
  });
  it('not looked at (the switches after opening are off): nothing at all', () => {
    open({ pages: [page('a', { analyzed: false }), page('b', { analyzed: false })] });
    expect(screen.queryByText(strings.allChecked)).toBeNull();
    expect(screen.queryByText(strings.toCheckShort(0))).toBeNull();
  });
});
