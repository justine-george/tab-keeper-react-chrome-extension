import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import type { ReactNode } from 'react';

// KAN-1047. An unanswered card comes back on the next open, through the same
// "page is clear" release as a pending ask. Each test is a fresh page: a fresh
// module graph, so the once-per-page memory starts empty.

const MINUTE = 60_000;
const T0 = Date.UTC(2026, 10, 30, 12, 0, 0);

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  vi.spyOn(document, 'hasFocus').mockImplementation(() => true);
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const seed = (settings: object) =>
  localStorage.setItem('settingsData', JSON.stringify(settings));

const openPage = async () => {
  vi.resetModules();
  const { makeTestStore } = await import('../setup/makeStore');
  const { REVIEW_CARD_SETTLE_MS, useReviewAskRelease } =
    await import('../../hooks/useReviewAskRelease');
  const global = await import('../../redux/slices/globalStateSlice');
  const { store } = makeTestStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const mount = () => renderHook(() => useReviewAskRelease(true), { wrapper });
  const settle = () => act(() => vi.advanceTimersByTime(REVIEW_CARD_SETTLE_MS));
  return { store, mount, settle, global };
};

const unanswered = (showings: number) => ({
  unansweredReviewCard: { moment: { kind: 'firstSave' }, showings },
  lastReviewRequestTime: T0 - MINUTE,
});

describe('KAN-1047 the returning card', () => {
  test('a clear page shows it with the time words', async () => {
    seed(unanswered(1));
    const page = await openPage();
    page.mount();
    page.settle();

    expect(page.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'time',
    });
  });

  test('a cover holds it back until it closes', async () => {
    seed(unanswered(2));
    const page = await openPage();
    page.store.dispatch(page.global.openSetup());
    page.mount();
    page.settle();
    expect(page.store.getState().globalState.reviewCard).toBeNull();

    act(() => {
      page.store.dispatch(page.global.closeSetup());
    });
    page.settle();
    expect(page.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'time',
    });
  });

  test('a fresh pending ask goes first and replaces the record', async () => {
    seed({
      ...unanswered(1),
      lastReviewRequestTime: T0 - 3 * 24 * 60 * MINUTE,
      pendingReviewAsk: { moment: { kind: 'restored' }, at: T0 - MINUTE },
    });
    const page = await openPage();
    page.mount();
    page.settle();

    expect(page.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'restored',
    });
    expect(
      JSON.parse(localStorage.getItem('settingsData') ?? '{}')
        .unansweredReviewCard
    ).toEqual({ moment: { kind: 'restored' }, showings: 1 });
  });

  test('CONTROL: after three showings nothing shows', async () => {
    seed(unanswered(3));
    const page = await openPage();
    page.mount();
    page.settle();
    act(() => vi.advanceTimersByTime(5_000));

    expect(page.store.getState().globalState.reviewCard).toBeNull();
  });
});
