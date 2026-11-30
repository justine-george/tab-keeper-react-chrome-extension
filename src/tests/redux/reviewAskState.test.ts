import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as unknown as { window?: unknown };
  g.window = g.window ?? globalThis;
  (g.window as { screen?: unknown }).screen = { height: 1080, width: 1920 };
});

import reducer, {
  markTimeAskDone,
  pauseReviewAsks,
  setUserRatedAndReviewed,
  setPendingReviewAsk,
  setUnansweredReviewCard,
  type SettingsData,
} from '../../redux/slices/settingsDataStateSlice';
import globalReducer, {
  closeReviewCard,
  openReviewCard,
} from '../../redux/slices/globalStateSlice';

// KAN-653. One pending ask, the time ask's flag, and the card on screen. The
// first two are settings, so they reach localStorage: the popup and the full
// view are separate pages and only localStorage is shared between them.

const stored = (): Partial<SettingsData> =>
  JSON.parse(localStorage.getItem('settingsData') ?? '{}');

beforeEach(() => localStorage.clear());

describe('the pending ask', () => {
  test('setting one persists it', () => {
    const pending = { moment: { kind: 'restored' as const }, at: 1234 };
    const state = reducer(undefined, setPendingReviewAsk(pending));

    expect(state.pendingReviewAsk).toEqual(pending);
    expect(stored().pendingReviewAsk).toEqual(pending);
  });

  test('clearing it persists null', () => {
    let state = reducer(
      undefined,
      setPendingReviewAsk({ moment: { kind: 'time' }, at: 1 })
    );
    state = reducer(state, setPendingReviewAsk(null));

    expect(state.pendingReviewAsk).toBeNull();
    expect(stored().pendingReviewAsk).toBeNull();
  });
});

describe('the time ask flag', () => {
  test('marking it done persists it', () => {
    const state = reducer(undefined, markTimeAskDone());

    expect(state.isTimeAskDone).toBe(true);
    expect(stored().isTimeAskDone).toBe(true);
  });
});

// KAN-1045. Rate and No thanks each stamp the six-month pause, in storage.
describe('the pause', () => {
  test('Rate records the rating and stamps the pause', () => {
    const before = Date.now();
    const state = reducer(undefined, setUserRatedAndReviewed());

    expect(state.isUserRatedAndReviewed).toBe(true);
    expect(state.reviewAskPausedAt).toBeGreaterThanOrEqual(before);
    expect(stored().reviewAskPausedAt).toBe(state.reviewAskPausedAt);
  });

  test('No thanks stamps the pause and records no rating', () => {
    const state = reducer(undefined, pauseReviewAsks());

    expect(typeof state.reviewAskPausedAt).toBe('number');
    expect(state.isUserRatedAndReviewed).toBe(false);
    expect(stored().reviewAskPausedAt).toBe(state.reviewAskPausedAt);
  });
});

describe('the card', () => {
  test('opens with its moment and whether it offers "never"', () => {
    const card = {
      moment: { kind: 'bigSave' as const },
      offersNoThanks: true,
      landsOnReview: 2,
    };
    const state = globalReducer(undefined, openReviewCard(card));

    expect(state.reviewCard).toEqual(card);
  });

  test('closes', () => {
    let state = globalReducer(
      undefined,
      openReviewCard({
        moment: { kind: 'time' },
        offersNoThanks: false,
        landsOnReview: 0,
      })
    );
    state = globalReducer(state, closeReviewCard());

    expect(state.reviewCard).toBeNull();
  });
});

describe('settings from an older build', () => {
  const loadWith = async (settings: object) => {
    localStorage.setItem('settingsData', JSON.stringify(settings));
    vi.resetModules();
    const slice = await import('../../redux/slices/settingsDataStateSlice');
    return slice.initialState;
  };

  test.each([
    ['missing', {}],
    ['null', { pendingReviewAsk: null }],
    ['a string', { pendingReviewAsk: 'soon' }],
    [
      'an unknown moment',
      { pendingReviewAsk: { moment: { kind: 'nope' }, at: 1 } },
    ],
  ])('a pending ask that is %s loads as none', async (_, settings) => {
    expect((await loadWith(settings)).pendingReviewAsk).toBeNull();
  });

  test('a well-formed pending ask loads', async () => {
    const pending = { moment: { kind: 'restored' }, at: 5 };
    expect(
      (await loadWith({ pendingReviewAsk: pending })).pendingReviewAsk
    ).toEqual(pending);
  });

  test.each([
    ['missing', {}],
    ['a string', { reviewAskPausedAt: 'soon' }],
    ['NaN', { reviewAskPausedAt: null }],
  ])('a pause stamp that is %s loads as none', async (_, settings) => {
    expect((await loadWith(settings)).reviewAskPausedAt).toBe('');
  });

  test('a pause stamp loads', async () => {
    expect((await loadWith({ reviewAskPausedAt: 5 })).reviewAskPausedAt).toBe(
      5
    );
  });

  test('a time ask flag that is not true loads as false', async () => {
    expect((await loadWith({ isTimeAskDone: 'yes' })).isTimeAskDone).toBe(
      false
    );
  });
});

describe('KAN-1047 the unanswered card', () => {
  const loadWith = async (settings: object) => {
    localStorage.setItem('settingsData', JSON.stringify(settings));
    vi.resetModules();
    const slice = await import('../../redux/slices/settingsDataStateSlice');
    return slice.initialState;
  };

  test('setting it persists it; clearing it persists null', () => {
    const card = { moment: { kind: 'firstSave' as const }, showings: 2 };
    let state = reducer(undefined, setUnansweredReviewCard(card));
    expect(state.unansweredReviewCard).toEqual(card);
    expect(stored().unansweredReviewCard).toEqual(card);

    state = reducer(state, setUnansweredReviewCard(null));
    expect(state.unansweredReviewCard).toBeNull();
    expect(stored().unansweredReviewCard).toBeNull();
  });

  test('a well-formed record loads', async () => {
    const card = { moment: { kind: 'restored' }, showings: 2 };
    expect(
      (await loadWith({ unansweredReviewCard: card })).unansweredReviewCard
    ).toEqual(card);
  });

  test.each([
    ['missing', {}],
    [
      'garbage showings',
      { unansweredReviewCard: { moment: { kind: 'time' }, showings: 'x' } },
    ],
  ])('a record that is %s loads as none', async (_, settings) => {
    expect((await loadWith(settings)).unansweredReviewCard).toBeNull();
  });
});
