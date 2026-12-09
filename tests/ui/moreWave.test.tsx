import { act, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

vi.mock('../../src/imaging/render', () => ({
  renderPage: vi.fn(() => new Promise(() => {})),
  renderNow: vi.fn(() => new Promise(() => {})),
  screenFirst: async () => {},
  releaseCanvas: vi.fn(),
  getPdf: vi.fn(),
  forgetPdf: vi.fn(async () => {}),
}));

import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { docWithFlags, fakeDeps, source } from './fixtures';

describe('⋯ waves when a document opens', () => {
  afterEach(() => vi.useRealTimers());

  it('a light wave runs over the dots once the document is open, then stops', () => {
    vi.useFakeTimers();
    const store = createAppStore(fakeDeps());
    store.load(docWithFlags(2), [source]);
    render(<App store={store} />);
    const more = screen.getByRole('button', { name: strings.moreDoc });
    expect(more.classList.contains('more-wave')).toBe(true);
    act(() => void vi.advanceTimersByTime(4000));
    expect(more.classList.contains('more-wave')).toBe(false);
  });
});
