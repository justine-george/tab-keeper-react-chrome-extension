import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { Provider } from 'react-redux';
import type { ReactNode } from 'react';

import { setupChromeFake } from '../setup/chrome.fake';
import type { ShownRelease } from '../../utils/functions/whatsNew';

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
  const { applyOtherPageSettings } =
    await import('../../redux/otherPageChanges');
  const { store } = makeTestStore();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Provider store={store}>{children}</Provider>
  );
  const mount = () => renderHook(() => useReviewAskRelease(true), { wrapper });
  const settle = () => act(() => vi.advanceTimersByTime(REVIEW_CARD_SETTLE_MS));
  return { store, mount, settle, global, applyOtherPageSettings };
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

  // A full view already open when the popup shows its card is no "next open".
  test('a card another page shows after this page loaded never comes back here', async () => {
    seed({ reviewAskPausedAt: '' });
    const page = await openPage();
    page.mount();
    page.settle();

    act(() => {
      seed(unanswered(1));
      page.store.dispatch(page.applyOtherPageSettings());
      window.dispatchEvent(new Event('focus'));
    });
    page.settle();
    act(() => vi.advanceTimersByTime(5_000));

    expect(page.store.getState().globalState.reviewCard).toBeNull();
    expect(
      JSON.parse(localStorage.getItem('settingsData') ?? '{}')
        .unansweredReviewCard
    ).toEqual({ moment: { kind: 'firstSave' }, showings: 1 });
  });

  test('a record another page counted after this page loaded is not shown here', async () => {
    seed(unanswered(1));
    const page = await openPage();
    page.store.dispatch(page.global.openSetup());
    page.mount();
    page.settle();

    act(() => {
      seed(unanswered(2));
      page.store.dispatch(page.applyOtherPageSettings());
      page.store.dispatch(page.global.closeSetup());
    });
    page.settle();

    expect(page.store.getState().globalState.reviewCard).toBeNull();
  });
});

describe("KAN-1048 after What's new", () => {
  let chromeFake: ReturnType<typeof setupChromeFake> | undefined;
  afterEach(() => {
    chromeFake?.restore();
    chromeFake = undefined;
  });

  const release = (changesDefault: boolean): ShownRelease[] => [
    {
      version: '2.1.0',
      fixesOnly: false,
      entries: [{ titleKey: 'T', bodyKey: 'B', changesDefault }],
    },
  ];

  const answered = async (
    answer: 'gotIt' | 'dismissed',
    changesDefault: boolean
  ) => {
    chromeFake = setupChromeFake({ manifestVersion: '99.0.0' });
    const page = await openPage();
    const { answerWhatsNew } = await import('../../redux/whatsNew');
    page.store.dispatch(answerWhatsNew(answer, release(changesDefault)));
    page.mount();
    page.settle();
    act(() => vi.advanceTimersByTime(5_000));
    return page;
  };

  const storedRecord = () =>
    JSON.parse(localStorage.getItem('settingsData') ?? '{}')
      .unansweredReviewCard;

  test('a default change holds it back on this page, count untouched', async () => {
    seed(unanswered(1));
    const page = await answered('gotIt', true);

    expect(page.store.getState().globalState.reviewCard).toBeNull();
    expect(storedRecord()).toEqual({
      moment: { kind: 'firstSave' },
      showings: 1,
    });
  });

  test('it comes back on the next open', async () => {
    seed(unanswered(1));
    await answered('gotIt', true);
    cleanup();

    const next = await openPage();
    next.mount();
    next.settle();

    expect(next.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'time',
    });
    expect(storedRecord()).toMatchObject({ showings: 2 });
  });

  test('CONTROL: closed with no default change, it shows', async () => {
    seed(unanswered(1));
    const page = await answered('dismissed', false);

    expect(page.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'time',
    });
  });
});
