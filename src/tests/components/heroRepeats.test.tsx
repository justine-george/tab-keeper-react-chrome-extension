import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';

import { CloudConsentModal } from '../../components/modals/CloudConsentModal';
import { HERO_REPEATS } from '../../components/modals/useHeroLoop';
import { openCloudConsentModal } from '../../redux/slices/globalStateSlice';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1060. The welcome cover plays up to three times, resting 3 s between, until the card is touched.

interface Run {
  target: Element;
  settle: () => void;
  isSettled: boolean;
}
let runs: Run[] = [];

// As Web Animations does: finish() and a natural end resolve `finished`, cancel() rejects it.
beforeEach(() => {
  runs = [];
  vi.useFakeTimers();
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element) {
      const run: Run = {
        target: this,
        settle: () => undefined,
        isSettled: false,
      };
      let fail: () => void = () => undefined;
      const finished = new Promise<unknown>((resolve, reject) => {
        run.settle = () => {
          run.isSettled = true;
          resolve(undefined);
        };
        fail = () => reject(new Error('cancelled'));
      });
      finished.catch(() => undefined);
      runs.push(run);
      return { finished, finish: run.settle, cancel: fail };
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.restoreAllMocks();
});

const heroRuns = () =>
  runs.filter((r) => r.target.closest('[data-hero-frame]'));
// Every play animates the window the same number of times: the first play sets it.
const windowRuns = () =>
  runs.filter((r) => r.target.matches('[data-hero-part="window"]')).length;
let perPlay = 1;
const playsStarted = () => windowRuns() / perPlay;
const dialog = () => {
  const el = document.querySelector('dialog');
  if (el === null) throw new Error('no dialog');
  return el;
};
const playAgain = () =>
  screen.queryByRole('button', { name: 'Play again', hidden: true });

// The play under way runs to its end.
async function endPlay() {
  await act(async () => {
    heroRuns()
      .filter((r) => !r.isSettled)
      .forEach((r) => r.settle());
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });
}
async function rest(ms: number = HERO_REPEATS.REST_MS) {
  await act(async () => {
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
  });
}
async function renderWelcome() {
  await renderWithProviders(<CloudConsentModal />, {
    seedStore: (store) =>
      store.dispatch(openCloudConsentModal({ variant: 'welcome' })),
  });
  perPlay = windowRuns();
  if (perPlay === 0) throw new Error('the cover did not play');
  vi.spyOn(dialog(), 'getBoundingClientRect').mockReturnValue(
    new DOMRect(100, 100, 600, 400)
  );
}
const pointerAt = (x: number, y: number) =>
  act(() => {
    dialog().dispatchEvent(
      new MouseEvent('pointermove', { clientX: x, clientY: y, bubbles: true })
    );
  });

describe('the welcome cover’s repeats (KAN-1060)', () => {
  test('three plays in all, 3 s apart, then it rests with Play again', async () => {
    await renderWelcome();
    expect(playsStarted()).toBe(1);
    await endPlay();
    expect(playAgain()).toHaveAttribute('data-resting');
    await rest(HERO_REPEATS.REST_MS - 1);
    expect(playsStarted()).toBe(1);
    await rest(1);
    expect(playsStarted()).toBe(2);
    await endPlay();
    await rest();
    expect(playsStarted()).toBe(3);
    await endPlay();
    await rest(HERO_REPEATS.REST_MS * 5);
    expect(playsStarted()).toBe(3);
    expect(playAgain()).toHaveAttribute('data-resting');
  });

  test('the pointer over the card stops the repeats; the play under way finishes', async () => {
    await renderWelcome();
    await pointerAt(300, 250);
    expect(heroRuns().some((r) => !r.isSettled)).toBe(true);
    await endPlay();
    await rest(HERO_REPEATS.REST_MS * 5);
    expect(playsStarted()).toBe(1);
    expect(playAgain()).toHaveAttribute('data-resting');
  });

  test('the pointer on the backdrop, outside the card, does not', async () => {
    await renderWelcome();
    await pointerAt(20, 20);
    await endPlay();
    await rest();
    expect(playsStarted()).toBe(2);
  });

  test('focus on a control stops the repeats; the dialog’s own focus does not', async () => {
    await renderWelcome();
    act(() => dialog().focus());
    await endPlay();
    await rest();
    expect(playsStarted()).toBe(2);
    act(() => screen.getByRole('button', { name: 'Get started' }).focus());
    await endPlay();
    await rest(HERO_REPEATS.REST_MS * 5);
    expect(playsStarted()).toBe(2);
  });

  test('Play again during a rest plays at once, and counts toward the three', async () => {
    await renderWelcome();
    await endPlay();
    const replay = playAgain();
    if (replay === null) throw new Error('no Play again');
    // A click, not a pointer move: the press is what is under test here.
    fireEvent.click(replay);
    expect(playsStarted()).toBe(2);
    await endPlay();
    await rest();
    expect(playsStarted()).toBe(3);
    await endPlay();
    await rest(HERO_REPEATS.REST_MS * 5);
    expect(playsStarted()).toBe(3);
  });

  test('Get started during a rest: nothing plays again', async () => {
    await renderWelcome();
    await endPlay();
    fireEvent.click(screen.getByRole('button', { name: 'Get started' }));
    await rest(HERO_REPEATS.REST_MS * 5);
    expect(playsStarted()).toBe(1);
  });
});
