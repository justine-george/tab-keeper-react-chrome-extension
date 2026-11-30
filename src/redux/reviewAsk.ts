import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import {
  markTimeAskDone,
  setLastLandedReview,
  setPendingReviewAsk,
  setUnansweredReviewCard,
  updateLastReviewRequestTime,
  initialState as settingsAtLoad,
  type SettingsData,
} from './slices/settingsDataStateSlice';
import { closeReviewCard, openReviewCard } from './slices/globalStateSlice';
import { isTabView } from '../utils/functions/viewMode';
import {
  asPartialSettings,
  loadFromLocalStorage,
} from '../utils/functions/local';
import {
  canAskForReview,
  canShowAgain,
  isPendingAskFresh,
  answeredUnderOldRules,
  isTimeAskDue,
  offersNoThanks,
  readPendingAsk,
  readUnansweredCard,
  type PendingReviewAsk,
  type ReviewMoment,
  type UnansweredReviewCard,
} from '../utils/functions/reviewAsk';
import {
  landingAfter,
  readLandedReview,
} from '../utils/functions/storeReviewCarousel';

// KAN-653. Every ask goes through one pending ask in settings: a moment notes
// it, and the page shows it once nothing covers the page
// (useReviewAskRelease). Both read the gate from localStorage rather than this
// page's store. The popup and the full view are separate pages, and another
// page's ask reaches this store only when its storage event does.

// No getState: both read localStorage instead. So the state type is unknown,
// which also lets createAsyncThunk's untyped thunkAPI.dispatch take them.
type Thunk<R> = ThunkAction<R, unknown, unknown, UnknownAction>;

const storedSettings = (): Partial<SettingsData> =>
  asPartialSettings<SettingsData>(loadFromLocalStorage('settingsData'));

// The `at` of every ask this page noted. Such an ask is shown in its own words
// whenever the page is next clear, however long that takes (isPendingAskFresh).
const notedHere = new Set<number>();

// The `at` of every ask this page has released. Never again here: if the
// writes that clear it were refused (storage full), storage still holds it,
// and a closed card would come straight back.
const releasedHere = new Set<number>();

// KAN-1047. Set when this page shows any card, before the writes; KAN-1048, or answers a
// What's new that told of a default change: no returning card here after that.
let isReturningCardOverHere = false;

// KAN-1047. Only the card this page loaded with comes back here: one another
// page showed or counted since was that page's showing, not this open's.
const cardAtLoad = settingsAtLoad.unansweredReviewCard;
const isCardAtLoad = (card: UnansweredReviewCard | null): boolean =>
  card !== null &&
  cardAtLoad !== null &&
  card.moment.kind === cardAtLoad.moment.kind &&
  card.showings === cardAtLoad.showings;

// The stored pending ask as this page would show it; KAN-1049, a stale one with the time words.
export const pendingAskToShow = (now: number): PendingReviewAsk | null => {
  const pending = readPendingAsk(storedSettings().pendingReviewAsk);
  if (pending === null || releasedHere.has(pending.at)) return null;
  const isOwn = notedHere.has(pending.at);
  // A popup restore closes the popup as the restored windows take focus.
  // Its "Your tabs are back" is for the next open, never a card here that a
  // slow restore would let show and spend unseen.
  if (isOwn && pending.moment.kind === 'restored' && !isTabView()) return null;
  return isPendingAskFresh(pending, now, isOwn)
    ? pending
    : { ...pending, moment: { kind: 'time' } };
};

// Shows a pending ask, once per page.
export const releasePendingAsk =
  (pending: PendingReviewAsk): Thunk<void> =>
  (dispatch) => {
    releasedHere.add(pending.at);
    dispatch(showReviewCard(pending.moment));
  };

export const noteReviewMoment =
  (moment: ReviewMoment): Thunk<void> =>
  (dispatch) => {
    const now = Date.now();
    if (!canAskForReview(storedSettings(), now)) return;
    notedHere.add(now);
    dispatch(setPendingReviewAsk({ moment, at: now }));
  };

// KAN-861. Drops a waiting ask, whichever page noted it; KAN-1048, holds this page's returning card.
export const holdAsksAfterDefaultChange = (): Thunk<void> => (dispatch) => {
  isReturningCardOverHere = true;
  if (storedSettings().pendingReviewAsk == null) return;
  dispatch(setPendingReviewAsk(null));
};

export const showReviewCard =
  (moment: ReviewMoment): Thunk<void> =>
  (dispatch) => {
    const stored = storedSettings();
    // Refused: another page asked, or the user rated or said never. Nothing
    // is written. This store may not yet hold that page's settings, and a
    // write from it would put back the ones it loaded with -- the empty
    // lastReviewRequestTime among them, which reopens the gate.
    if (!canAskForReview(stored, Date.now())) return;
    dispatch(updateLastReviewRequestTime());
    // KAN-861. The updated card uses the time words: nobody sees the same card twice.
    if (moment.kind === 'time' || moment.kind === 'updated')
      dispatch(markTimeAskDone());
    dispatch(setPendingReviewAsk(null));
    // KAN-1044. Read from storage like the gate: the last showing may have been another page's.
    const landsOnReview = landingAfter(
      readLandedReview(stored.lastLandedReview)
    );
    isReturningCardOverHere = true;
    dispatch(setUnansweredReviewCard({ moment, showings: 1 }));
    dispatch(setLastLandedReview(landsOnReview));
    dispatch(
      openReviewCard({
        moment,
        offersNoThanks: offersNoThanks(stored),
        landsOnReview,
      })
    );
  };

// KAN-1047. The stored unanswered card, when it may show again on this page.
export const returningCard = (now: number): UnansweredReviewCard | null => {
  if (isReturningCardOverHere) return null;
  const stored = storedSettings();
  const card = readUnansweredCard(stored.unansweredReviewCard);
  if (!isCardAtLoad(card)) return null;
  return canShowAgain(card, stored, now) ? card : null;
};

// KAN-1047. Shows an unanswered card again with the time words, so the time ask
// is done; the 2-day gap runs from this showing.
export const showReturningCard =
  (card: UnansweredReviewCard): Thunk<void> =>
  (dispatch) => {
    const stored = storedSettings();
    if (!canShowAgain(card, stored, Date.now())) return;
    isReturningCardOverHere = true;
    dispatch(updateLastReviewRequestTime());
    dispatch(markTimeAskDone());
    dispatch(
      setUnansweredReviewCard({
        moment: card.moment,
        showings: card.showings + 1,
      })
    );
    const landsOnReview = landingAfter(
      readLandedReview(stored.lastLandedReview)
    );
    dispatch(setLastLandedReview(landsOnReview));
    dispatch(
      openReviewCard({
        moment: { kind: 'time' },
        offersNoThanks: offersNoThanks(stored),
        landsOnReview,
      })
    );
  };

// KAN-1047. Any press on the card: it is answered here and on every other page.
export const answerReviewCard = (): Thunk<void> => (dispatch) => {
  dispatch(setUnansweredReviewCard(null));
  dispatch(closeReviewCard());
};

// KAN-1045. Read from storage like the gate: rated or said never before pauses existed.
export const storedAnswerIsUnderOldRules = (): boolean =>
  answeredUnderOldRules(storedSettings());

// Once per open, after its dialogs: the day-after-install ask, unless one is
// waiting. A popup restore's "Your tabs are back" is the one this open
// exists to show; the thanks for a day's use waits for the gap.
export const askAtOpen = (): Thunk<void> => (dispatch) => {
  const now = Date.now();
  if (pendingAskToShow(now) !== null) return;
  if (isTimeAskDue(storedSettings(), now)) {
    dispatch(noteReviewMoment({ kind: 'time' }));
  }
};
