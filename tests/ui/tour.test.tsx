import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { DuckTour, openTour } from '../../src/ui/DuckTour';
import { App } from '../../src/ui/App';
import { createAppStore } from '../../src/ui/store';
import { strings } from '../../src/ui/strings';
import { markTip, tipSeen } from '../../src/ui/Tips';
import { fakeDeps } from './fixtures';

describe('duck welcome on first start', () => {
  beforeEach(() => localStorage.clear());
  const card = () => screen.queryByRole('dialog', { name: strings.tourTitle });

  it('one card says what the app does; Zaczynamy closes it for good', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    expect(card()).not.toBeNull();
    expect(screen.getByText(strings.welcomeTitle)).toBeTruthy();
    for (const p of strings.welcomePoints) expect(screen.getByText(p)).toBeTruthy();
    expect(document.querySelectorAll('.welcome-icon svg')).toHaveLength(3); // plain icons, no sparkle
    expect(document.querySelector('.welcome-icon .sparkle-fx')).toBeNull();
    expect(screen.getByText(strings.welcomeFoot)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: strings.welcomeStart }));
    expect(card()).toBeNull();
    cleanup();
    render(<App store={createAppStore(fakeDeps())} />);
    expect(card()).toBeNull();
  });

  it('"Pokaż pomocnika" shows the card again and brings back the tips', () => {
    render(<App store={createAppStore(fakeDeps())} />);
    fireEvent.click(screen.getByRole('button', { name: strings.welcomeStart }));
    markTip('editor');
    fireEvent.click(screen.getByRole('button', { name: strings.settings }));
    fireEvent.click(screen.getByRole('button', { name: strings.tourAgain }));
    expect(card()).not.toBeNull();
    expect(tipSeen('editor')).toBe(false);
  });

  it('waits for the launch splash only on the first start; asked from the settings it comes up at once', () => {
    render(<DuckTour delayed />);
    expect(document.querySelector('.tour')!.classList.contains('tour-delayed')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: strings.welcomeStart }));
    act(() => openTour());
    expect(document.querySelector('.tour')!.classList.contains('tour-delayed')).toBe(false);
  });
});
