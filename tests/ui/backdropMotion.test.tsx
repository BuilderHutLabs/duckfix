import { fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBackdropClose } from '../../src/ui/backdrop';

function Sheet({ onClose }: { onClose(): void }) {
  const b = useBackdropClose(onClose);
  return (
    <div className="sheet-backdrop" data-testid="shade" {...b}>
      <div className="sheet">x</div>
    </div>
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('a bottom sheet closed by a tap beside it', () => {
  it('slides down first, then closes', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
    const animate = vi.fn(() => ({}) as Animation);
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    const shade = getByTestId('shade');
    fireEvent.pointerDown(shade);
    fireEvent.click(shade);
    expect(animate).toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(onClose).toHaveBeenCalledTimes(1);
    delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
  });

  it('with less motion asked for it closes at once', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
    const onClose = vi.fn();
    const { getByTestId } = render(<Sheet onClose={onClose} />);
    fireEvent.pointerDown(getByTestId('shade'));
    fireEvent.click(getByTestId('shade'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
