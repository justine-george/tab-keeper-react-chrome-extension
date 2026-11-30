import { describe, expect, test, vi, beforeEach } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as unknown as { window?: unknown };
  g.window = g.window ?? globalThis;
  (g.window as { screen?: unknown }).screen = { height: 1080, width: 1920 };
});

import {
  PENDING_ASK_FRESH_MS,
  REVIEW_ASK_GAP_MS,
  REVIEW_ASK_PAUSE_MS,
  answeredUnderOldRules,
  offersNoThanks,
  TIME_ASK_AFTER_MS,
  canAskForReview,
  isPendingAskFresh,
  isTimeAskDue,
  readPendingAsk,
  readUnansweredCard,
  canShowAgain,
  reviewCardCopy,
  type ReviewMoment,
} from '../../../utils/functions/reviewAsk';
import type { SettingsData } from '../../../redux/slices/settingsDataStateSlice';

// KAN-653. The review card is asked once a day after install, and otherwise
// while a payoff is still fresh. Every ask, whatever brought it, is at least
// two days after the last one.

const HOUR = 3600_000;
const MINUTE = 60_000;
const DAY = 24 * HOUR;
const T = Date.UTC(2026, 8, 10, 12, 0, 0);

const settings = (over: Partial<SettingsData> = {}) =>
  ({
    isUserRatedAndReviewed: false,
    isNeverAskAgainToRate: false,
    lastReviewRequestTime: '',
    extensionInstalledTime: T,
    isTimeAskDone: false,
    reviewAskPausedAt: '',
    ...over,
  }) as Partial<SettingsData>;

beforeEach(() => localStorage.clear());

describe('the constants', () => {
  test('asks are two days apart, the time ask comes a day in, a carried ask lasts 30 minutes', () => {
    expect(REVIEW_ASK_GAP_MS).toBe(2 * DAY);
    expect(TIME_ASK_AFTER_MS).toBe(DAY);
    expect(PENDING_ASK_FRESH_MS).toBe(30 * MINUTE);
  });
});

describe('canAskForReview', () => {
  // KAN-1045. Rate Tab Keeper and No thanks each pause the asks for six months.
  test('not inside the six months after a pause', () => {
    const paused = settings({ reviewAskPausedAt: T - REVIEW_ASK_PAUSE_MS + 1 });
    expect(canAskForReview(paused, T)).toBe(false);
  });

  test('yes the moment the six months are over', () => {
    const paused = settings({ reviewAskPausedAt: T - REVIEW_ASK_PAUSE_MS });
    expect(canAskForReview(paused, T)).toBe(true);
  });

  test('the pause is about six months', () => {
    expect(REVIEW_ASK_PAUSE_MS).toBe(183 * DAY);
  });

  // KAN-1045, his call 11-30: rated or said never under the old rules, with no pause stamped.
  test('yes for someone who rated before pauses existed', () => {
    expect(canAskForReview(settings({ isUserRatedAndReviewed: true }), T)).toBe(
      true
    );
  });

  test('yes for someone who said never before pauses existed', () => {
    expect(canAskForReview(settings({ isNeverAskAgainToRate: true }), T)).toBe(
      true
    );
  });

  test('the gap still holds after a pause', () => {
    const both = settings({
      reviewAskPausedAt: T - REVIEW_ASK_PAUSE_MS - DAY,
      lastReviewRequestTime: T - DAY,
    });
    expect(canAskForReview(both, T)).toBe(false);
  });

  test('yes when nothing has been asked yet', () => {
    expect(canAskForReview(settings(), T)).toBe(true);
  });

  test('not a millisecond before the gap is over', () => {
    const last = T - REVIEW_ASK_GAP_MS + 1;
    expect(canAskForReview(settings({ lastReviewRequestTime: last }), T)).toBe(
      false
    );
  });

  test('yes the moment the gap is over', () => {
    const last = T - REVIEW_ASK_GAP_MS;
    expect(canAskForReview(settings({ lastReviewRequestTime: last }), T)).toBe(
      true
    );
  });
});

describe('answeredUnderOldRules', () => {
  test('rated, no pause stamped', () => {
    expect(
      answeredUnderOldRules(settings({ isUserRatedAndReviewed: true }))
    ).toBe(true);
  });

  test('said never, no pause stamped', () => {
    expect(
      answeredUnderOldRules(settings({ isNeverAskAgainToRate: true }))
    ).toBe(true);
  });

  test('CONTROL: a rating with its pause stamped is the new rules', () => {
    expect(
      answeredUnderOldRules(
        settings({ isUserRatedAndReviewed: true, reviewAskPausedAt: T })
      )
    ).toBe(false);
  });

  test('CONTROL: never answered', () => {
    expect(answeredUnderOldRules(settings())).toBe(false);
  });
});

describe('offersNoThanks', () => {
  test('not on a first card', () => {
    expect(offersNoThanks(settings())).toBe(false);
  });

  test('after a close', () => {
    expect(offersNoThanks(settings({ isSkippedUserReviewOnce: true }))).toBe(
      true
    );
  });

  test('to someone who rated, now or before', () => {
    expect(offersNoThanks(settings({ isUserRatedAndReviewed: true }))).toBe(
      true
    );
  });

  test('to someone who said never or no thanks before', () => {
    expect(offersNoThanks(settings({ isNeverAskAgainToRate: true }))).toBe(
      true
    );
    expect(offersNoThanks(settings({ reviewAskPausedAt: T }))).toBe(true);
  });
});

describe('isTimeAskDue', () => {
  test('not before a day after install', () => {
    expect(isTimeAskDue(settings(), T + TIME_ASK_AFTER_MS - 1)).toBe(false);
  });

  test('a day after install', () => {
    expect(isTimeAskDue(settings(), T + TIME_ASK_AFTER_MS)).toBe(true);
  });

  test('only once', () => {
    expect(isTimeAskDue(settings({ isTimeAskDone: true }), T + 5 * DAY)).toBe(
      false
    );
  });

  test('not when the install date is missing', () => {
    expect(
      isTimeAskDue(settings({ extensionInstalledTime: '' }), T + 5 * DAY)
    ).toBe(false);
  });

  test('not when the install date is not a number', () => {
    const broken = settings({
      extensionInstalledTime: 'yesterday' as unknown as number,
    });
    expect(isTimeAskDue(broken, T + 5 * DAY)).toBe(false);
  });

  test('not while the asks are paused', () => {
    expect(
      isTimeAskDue(settings({ reviewAskPausedAt: T + DAY }), T + 5 * DAY)
    ).toBe(false);
  });

  test('day 2 after a closed onboarding ask', () => {
    const asked = settings({ lastReviewRequestTime: T + HOUR });
    expect(isTimeAskDue(asked, T + DAY)).toBe(false);
    expect(isTimeAskDue(asked, T + HOUR + REVIEW_ASK_GAP_MS)).toBe(true);
  });
});

describe('isPendingAskFresh', () => {
  const pending = { moment: { kind: 'restored' as const }, at: T };

  test('fresh for 30 minutes on another page', () => {
    expect(isPendingAskFresh(pending, T + 30 * MINUTE, false)).toBe(true);
  });

  test('stale a millisecond after', () => {
    expect(isPendingAskFresh(pending, T + 30 * MINUTE + 1, false)).toBe(false);
  });

  test('no age limit on the page that noted it', () => {
    expect(isPendingAskFresh(pending, T + 5 * HOUR, true)).toBe(true);
  });
});

describe('readPendingAsk', () => {
  test('a well-formed pending ask reads back', () => {
    const value = { moment: { kind: 'bigSave' }, at: T };
    expect(readPendingAsk(value)).toEqual(value);
  });

  test('an updated ask reads back (KAN-861)', () => {
    const value = { moment: { kind: 'updated' }, at: 5 };
    expect(readPendingAsk(value)).toEqual(value);
  });

  test('a malformed pending ask reads as none', () => {
    for (const value of [
      undefined,
      null,
      'x',
      {},
      { moment: { kind: 'nope' }, at: 1 },
      { moment: { kind: 'time' }, at: NaN },
      { moment: 'time', at: 1 },
      { moment: { kind: 'time' } },
    ]) {
      expect(readPendingAsk(value)).toBeNull();
    }
  });
});

describe('reviewCardCopy', () => {
  const kinds: [ReviewMoment['kind'], string][] = [
    ['time', 'Thanks for using Tab Keeper'],
    ['firstSave', 'Your first session is saved'],
    ['bigSave', 'Your tabs are saved'],
    ['sessionsArrived', 'Your sessions are here'],
    ['restored', 'Your tabs are back'],
  ];

  test.each(kinds)('%s is titled "%s"', (kind, title) => {
    expect(reviewCardCopy({ kind }).titleKey).toBe(title);
  });

  test('the time ask says "If it\'s useful to you"', () => {
    expect(reviewCardCopy({ kind: 'time' }).bodyKey).toBe('ReviewCardBodyTime');
  });

  test('the updated ask uses the time words (KAN-861)', () => {
    expect(reviewCardCopy({ kind: 'updated' })).toEqual({
      titleKey: 'Thanks for using Tab Keeper',
      bodyKey: 'ReviewCardBodyTime',
    });
  });

  test('the first save says "If you like it so far" (KAN-659)', () => {
    expect(reviewCardCopy({ kind: 'firstSave' }).bodyKey).toBe(
      'ReviewCardBodyFirstSave'
    );
  });

  test.each(kinds.filter(([kind]) => kind !== 'time' && kind !== 'firstSave'))(
    '%s says "If Tab Keeper is useful to you"',
    (kind) => {
      expect(reviewCardCopy({ kind }).bodyKey).toBe('ReviewCardBody');
    }
  );
});

describe('KAN-1047 an unanswered card comes back, up to three showings', () => {
  const now = Date.UTC(2026, 10, 30);

  test('a stored record reads back as itself', () => {
    expect(
      readUnansweredCard({ moment: { kind: 'firstSave' }, showings: 1 })
    ).toEqual({ moment: { kind: 'firstSave' }, showings: 1 });
  });

  test.each([
    ['null', null],
    ['a string', 'x'],
    ['an unknown moment', { moment: { kind: 'nope' }, showings: 1 }],
    ['zero showings', { moment: { kind: 'time' }, showings: 0 }],
    ['a fraction', { moment: { kind: 'time' }, showings: 1.5 }],
    ['NaN', { moment: { kind: 'time' }, showings: NaN }],
    ['no moment', { showings: 1 }],
  ])('%s reads as no record', (_name, value) => {
    expect(readUnansweredCard(value)).toBeNull();
  });

  const card = (showings: number) => ({
    moment: { kind: 'restored' } as const,
    showings,
  });

  test('no record: nothing to show', () => {
    expect(canShowAgain(null, {}, now)).toBe(false);
  });

  test.each([1, 2])('after %i showings it shows again', (showings) => {
    expect(canShowAgain(card(showings), {}, now)).toBe(true);
  });

  test('after 3 showings it does not', () => {
    expect(canShowAgain(card(3), {}, now)).toBe(false);
  });

  test('a pause holds it back', () => {
    expect(canShowAgain(card(1), { reviewAskPausedAt: now - 1000 }, now)).toBe(
      false
    );
  });

  test('a pause past its length does not', () => {
    expect(
      canShowAgain(
        card(1),
        { reviewAskPausedAt: now - REVIEW_ASK_PAUSE_MS - 1 },
        now
      )
    ).toBe(true);
  });

  test('the 2-day gap does not apply to a returning card', () => {
    expect(
      canShowAgain(card(1), { lastReviewRequestTime: now - 1000 }, now)
    ).toBe(true);
  });
});
