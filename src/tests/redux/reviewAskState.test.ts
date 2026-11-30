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

// KAN-1047. Each "page" is a fresh module graph: settings load from storage,
// and the once-per-page memory starts empty, as on a real open.
describe('KAN-1047 the card comes back until answered', () => {
  const openPage = async () => {
    vi.resetModules();
    const { makeTestStore } = await import('../setup/makeStore');
    const thunks = await import('../../redux/reviewAsk');
    const { closeReviewCard: close } =
      await import('../../redux/slices/globalStateSlice');
    return { ...makeTestStore(), ...thunks, close };
  };
  const seed = (settings: object) =>
    localStorage.setItem('settingsData', JSON.stringify(settings));

  test('the first showing stores the record', async () => {
    const page = await openPage();
    page.store.dispatch(page.showReviewCard({ kind: 'firstSave' }));

    expect(stored().unansweredReviewCard).toEqual({
      moment: { kind: 'firstSave' },
      showings: 1,
    });
    expect(page.store.getState().globalState.reviewCard?.moment).toEqual({
      kind: 'firstSave',
    });
  });

  test('a returning card counts the showing, re-stamps the ask and thanks for using Tab Keeper', async () => {
    const before = Date.now();
    seed({
      unansweredReviewCard: { moment: { kind: 'restored' }, showings: 1 },
      lastReviewRequestTime: before - 1000,
      lastLandedReview: 2,
    });
    const page = await openPage();

    const card = page.returningCard(Date.now());
    expect(card).toEqual({ moment: { kind: 'restored' }, showings: 1 });
    if (card === null) throw new Error('no returning card');
    page.store.dispatch(page.showReturningCard(card));

    expect(stored().unansweredReviewCard).toEqual({
      moment: { kind: 'restored' },
      showings: 2,
    });
    expect(stored().lastReviewRequestTime).toBeGreaterThanOrEqual(before);
    expect(stored().lastLandedReview).toBe(3);
    // Its words are the time ask's: nobody sees the same card twice (KAN-861).
    expect(stored().isTimeAskDone).toBe(true);
    expect(page.store.getState().globalState.reviewCard).toMatchObject({
      moment: { kind: 'time' },
      landsOnReview: 3,
    });
  });

  test('a page that already showed a card shows no returning one', async () => {
    const page = await openPage();
    page.store.dispatch(page.showReviewCard({ kind: 'bigSave' }));
    expect(page.returningCard(Date.now())).toBeNull();
  });

  test('a third showing is left stored and not shown', async () => {
    const card = { moment: { kind: 'time' }, showings: 3 };
    seed({ unansweredReviewCard: card });
    const page = await openPage();

    expect(page.returningCard(Date.now())).toBeNull();
    expect(stored().unansweredReviewCard).toEqual(card);
  });

  test('a pause holds it back', async () => {
    seed({
      unansweredReviewCard: { moment: { kind: 'time' }, showings: 1 },
      reviewAskPausedAt: Date.now() - 1000,
    });
    const page = await openPage();
    expect(page.returningCard(Date.now())).toBeNull();
  });

  test('CONTROL: with nothing in the way it comes back', async () => {
    seed({ unansweredReviewCard: { moment: { kind: 'time' }, showings: 2 } });
    const page = await openPage();
    expect(page.returningCard(Date.now())).not.toBeNull();
  });

  // Review Focus 3: storage full, so the record still says 1 showing.
  test('once per page, even when the write was refused', async () => {
    seed({ unansweredReviewCard: { moment: { kind: 'time' }, showings: 1 } });
    const page = await openPage();
    const card = page.returningCard(Date.now());
    if (card === null) throw new Error('no returning card');
    const refuse = vi.spyOn(localStorage, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    page.store.dispatch(page.showReturningCard(card));
    refuse.mockRestore();
    page.store.dispatch(page.close());
    expect(stored().unansweredReviewCard).toEqual(card);
    expect(page.returningCard(Date.now())).toBeNull();
  });

  test('an answer clears the record and closes the card', async () => {
    const page = await openPage();
    page.store.dispatch(page.showReviewCard({ kind: 'firstSave' }));

    page.store.dispatch(page.answerReviewCard());

    expect(stored().unansweredReviewCard).toBeNull();
    expect(
      page.store.getState().settingsDataState.unansweredReviewCard
    ).toBeNull();
    expect(page.store.getState().globalState.reviewCard).toBeNull();
  });
});
