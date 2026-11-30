import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const motion = vi.hoisted(() => ({ calls: [] as unknown[][] }));
vi.mock(
  '../../components/common/tabKeeperMarkMotion',
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import('../../components/common/tabKeeperMarkMotion')
      >();
    return {
      ...actual,
      playMarkClick: (...args: unknown[]) => {
        motion.calls.push(args);
        return null;
      },
    };
  }
);

import { ReviewCard } from '../../components/reviewCard/ReviewCard';
import ClickableTabKeeperMark from '../../components/common/ClickableTabKeeperMark';
import { renderWithProviders } from '../setup/renderWithProviders';
import { FakeMediaQueryList } from '../setup/mediaQueryFake';
import {
  closeReplayNote,
  openReplayNote,
  openReviewCard,
  runShownHere,
  runStoppedHere,
} from '../../redux/slices/globalStateSlice';
import { PAGE_COVERS } from '../fixtures/pageCoversFixture';
import { applyOtherPageSettings } from '../../redux/otherPageChanges';
import type { ReviewMoment } from '../../utils/functions/reviewAsk';
import { APP_VERSION, DEV_EMAIL } from '../../utils/constants/common';
import { Language } from '../../utils/functions/languages';
import {
  setLanguage,
  setTheme,
  setUnansweredReviewCard,
} from '../../redux/slices/settingsDataStateSlice';
import { Theme } from '../../utils/constants/theme';
import {
  CHALK_THEME,
  CHARCOAL_THEME,
} from '../../utils/constants/themePalettes';

// KAN-653. The review card: a corner card, not a dialog. It never takes
// focus, takes no pointer input while it rises, and its ✕ means Not now.

// tabs.create needs an active tab to sit beside (index 3, so the new one is 4).
const ACTIVE_TAB = {
  windows: [{ id: 1 }],
  tabs: [{ active: true, index: 3 }],
};

type Store = { dispatch: (action: unknown) => void };

const open =
  (moment: ReviewMoment, offersNoThanks = false) =>
  (store: Store) =>
    store.dispatch(
      openReviewCard({ moment, offersNoThanks, landsOnReview: 0 })
    );

const renderCard = (
  moment: ReviewMoment = { kind: 'time' },
  offersNoThanks = false
) =>
  renderWithProviders(
    <>
      <button type="button">Outside</button>
      <ReviewCard />
    </>,
    { seed: ACTIVE_TAB, seedStore: open(moment, offersNoThanks) }
  );

const card = () => screen.getByTestId('review-card');
const notNow = () => screen.getByRole('button', { name: 'Not now' });
const rate = () => screen.getByRole('button', { name: 'Rate Tab Keeper' });
const shareFeedback = () =>
  screen.getByRole('link', { name: 'Share feedback' });

beforeEach(() => {
  localStorage.clear();
  motion.calls = [];
});
afterEach(() => {
  history.replaceState(null, '', '?');
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the words', () => {
  test('the time ask', async () => {
    await renderCard({ kind: 'time' });
    expect(
      screen.getByRole('heading', { name: 'Thanks for using Tab Keeper' })
    ).toBeTruthy();
    expect(
      screen.getByText(
        "If it's useful to you, a rating on the Chrome Web Store helps other people find it."
      )
    ).toBeTruthy();
  });

  test('a restore', async () => {
    await renderCard({ kind: 'restored' });
    expect(
      screen.getByRole('heading', { name: 'Your tabs are back' })
    ).toBeTruthy();
    expect(
      screen.getByText(
        'If Tab Keeper is useful to you, a rating on the Chrome Web Store helps other people find it.'
      )
    ).toBeTruthy();
  });

  test('no sign-off', async () => {
    await renderCard();
    expect(card().textContent).not.toContain('Justine');
  });

  test('is named by its title', async () => {
    await renderCard({ kind: 'bigSave' });
    expect(
      screen.getByRole('complementary', { name: 'Your tabs are saved' })
    ).toBe(card());
  });
});

describe('focus', () => {
  test('stays where it was when the card opens', async () => {
    const { store } = await renderWithProviders(
      <>
        <button type="button">Outside</button>
        <ReviewCard />
      </>
    );
    const outside = screen.getByRole('button', { name: 'Outside' });
    outside.focus();

    act(() => open({ kind: 'time' })(store));

    expect(card()).toBeTruthy();
    expect(document.activeElement).toBe(outside);
  });
});

describe('the controls', () => {
  test('✕ is Not now: it closes the card and remembers a close', async () => {
    const { store } = await renderCard();
    fireEvent.animationEnd(card());

    await userEvent.click(notNow());

    expect(screen.queryByTestId('review-card')).toBeNull();
    expect(store.getState().globalState.reviewCard).toBeNull();
    expect(store.getState().settingsDataState.isSkippedUserReviewOnce).toBe(
      true
    );
  });

  test('Rate opens the reviews page beside this tab, and stops the asks', async () => {
    const { store, chrome } = await renderCard();
    fireEvent.animationEnd(card());

    await userEvent.click(rate());

    expect(chrome.createdTabs).toHaveLength(1);
    expect(chrome.createdTabs[0].url).toMatch(/\/reviews$/);
    expect(chrome.createdTabs[0].index).toBe(4);
    expect(store.getState().settingsDataState.isUserRatedAndReviewed).toBe(
      true
    );
    // KAN-1045. And the six months start.
    expect(typeof store.getState().settingsDataState.reviewAskPausedAt).toBe(
      'number'
    );
    expect(store.getState().globalState.reviewCard).toBeNull();
  });

  test('"No thanks" is not offered on a first card', async () => {
    await renderCard({ kind: 'time' }, false);
    expect(screen.queryByRole('button', { name: 'No thanks' })).toBeNull();
  });

  // KAN-1045. A no pauses the asks for six months; it no longer ends them.
  test('"No thanks" is offered after a close, and pauses the asks', async () => {
    const { store } = await renderCard({ kind: 'time' }, true);
    fireEvent.animationEnd(card());
    const before = Date.now();

    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }));

    const settings = store.getState().settingsDataState;
    expect(settings.reviewAskPausedAt).toBeGreaterThanOrEqual(before);
    expect(settings.isUserRatedAndReviewed).toBe(false);
    expect(store.getState().globalState.reviewCard).toBeNull();
  });

  test('no card offers "Never ask again" any more', async () => {
    await renderCard({ kind: 'time' }, true);
    expect(screen.queryByText('Never ask again')).toBeNull();
  });
});

// KAN-864. Someone with something to say and no wish to rate.
describe('Share feedback', () => {
  // jsdom can't follow a mailto:, and a real browser would open a mail app.
  const keepTheLinkFromNavigating = () => {
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    return () => document.removeEventListener('click', stop);
  };

  test.each<ReviewMoment>([
    { kind: 'time' },
    { kind: 'firstSave' },
    { kind: 'bigSave' },
    { kind: 'restored' },
    { kind: 'sessionsArrived' },
    { kind: 'updated' },
  ])('is offered on the $kind card, first or later', async (moment) => {
    await renderCard(moment, false);
    expect(shareFeedback()).toBeTruthy();
    cleanup();

    await renderCard(moment, true);
    expect(shareFeedback()).toBeTruthy();
  });

  test('writes to the feedback address, naming the version and language', async () => {
    await renderWithProviders(<ReviewCard />, {
      seed: ACTIVE_TAB,
      seedStore: (store) => {
        store.dispatch(setLanguage(Language.DE));
        open({ kind: 'time' })(store);
      },
    });

    expect(shareFeedback().getAttribute('href')).toBe(
      `mailto:${DEV_EMAIL}?subject=Feedback: Tab Keeper v${APP_VERSION} (de)`
    );
  });

  test('closes the card as a close: the asks go on, No thanks next', async () => {
    const { store } = await renderCard();
    fireEvent.animationEnd(card());
    const release = keepTheLinkFromNavigating();

    await userEvent.click(shareFeedback());
    release();

    expect(screen.queryByTestId('review-card')).toBeNull();
    const settings = store.getState().settingsDataState;
    expect(settings.isSkippedUserReviewOnce).toBe(true);
    expect(settings.isUserRatedAndReviewed).toBe(false);
    expect(settings.reviewAskPausedAt).toBe('');
  });

  test('comes after Rate and before No thanks in Tab order', async () => {
    await renderCard({ kind: 'time' }, true);
    const never = screen.getByRole('button', { name: 'No thanks' });
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;

    expect(
      rate().compareDocumentPosition(shareFeedback()) & follows
    ).toBeTruthy();
    expect(
      shareFeedback().compareDocumentPosition(never) & follows
    ).toBeTruthy();
  });
});

// KAN-403. An Esc the popup does not consume closes the popup, so the card
// takes Esc only from inside itself, and says so with preventDefault.
describe('Esc', () => {
  test('with focus inside the card, closes it as Not now', async () => {
    const { store } = await renderCard();
    rate().focus();

    const notCancelled = fireEvent.keyDown(rate(), { key: 'Escape' });

    expect(notCancelled).toBe(false);
    expect(store.getState().globalState.reviewCard).toBeNull();
    expect(store.getState().settingsDataState.isSkippedUserReviewOnce).toBe(
      true
    );
  });

  test('Esc outside the card does nothing to it', async () => {
    const { store } = await renderCard();
    const outside = screen.getByRole('button', { name: 'Outside' });
    outside.focus();

    const notCancelled = fireEvent.keyDown(outside, { key: 'Escape' });

    expect(notCancelled).toBe(true);
    expect(store.getState().globalState.reviewCard).not.toBeNull();
  });

  test('an Esc that ends a composition is left alone', async () => {
    const { store } = await renderCard();
    fireEvent.keyDown(rate(), { key: 'Escape', isComposing: true });
    expect(store.getState().globalState.reviewCard).not.toBeNull();
  });
});

describe('size', () => {
  test('the full view: 440px wide, 24px in', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderCard();
    const style = getComputedStyle(card());
    expect(style.width).toBe('440px');
    expect(style.paddingTop).toBe('24px');
    expect(style.right).toBe('24px');
  });

  test('the popup: 360px wide, 16px in', async () => {
    await renderCard();
    const style = getComputedStyle(card());
    expect(style.width).toBe('360px');
    expect(style.paddingTop).toBe('16px');
    expect(style.right).toBe('16px');
  });

  // Review Focus 4. The ✕ sits over the title's corner; the title keeps out
  // from under it however long a translation runs, so it wraps instead.
  test('a long title keeps clear of the close mark', async () => {
    await renderCard();
    const title = screen.getByRole('heading');
    title.textContent = 'W'.repeat(200);
    const closeBox = notNow().parentElement!;
    expect(
      parseFloat(getComputedStyle(title).paddingRight)
    ).toBeGreaterThanOrEqual(parseFloat(getComputedStyle(closeBox).width));
  });
});

// The popup keeps one font weight: hierarchy is size and colour tier
// (scaleConformance.test). An <h2> is bold by default, so the title says so.
test('the title takes the card’s weight, not the heading’s bold', async () => {
  await renderCard();
  expect(getComputedStyle(screen.getByRole('heading')).fontWeight).toBe(
    getComputedStyle(card()).fontWeight
  );
});

// Review Focus 2. A press already on its way to the row under the card's
// corner must land on the row, not on a card that appeared under it.
describe('the rise', () => {
  test('takes no pointer input until it ends', async () => {
    await renderCard();
    expect(getComputedStyle(card()).pointerEvents).toBe('none');

    fireEvent.animationEnd(card());

    expect(getComputedStyle(card()).pointerEvents).toBe('auto');
  });

  test('a child animation ending is not the rise ending', async () => {
    await renderCard();
    fireEvent.animationEnd(rate());
    expect(getComputedStyle(card()).pointerEvents).toBe('none');
  });

  test('reduced motion: no rise, so pointer input at once', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => new FakeMediaQueryList(query, query.includes('reduce'))
    );
    await renderCard();
    expect(getComputedStyle(card()).pointerEvents).toBe('auto');
  });
});

describe('the mark', () => {
  test('the card plays the shutter once the rise ends, silently', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    await renderCard();
    expect(motion.calls).toHaveLength(0);

    act(() => vi.advanceTimersByTime(200));

    expect(motion.calls).toHaveLength(1);
    const [svg, shutter, beat] = motion.calls[0];
    expect(svg).toBeInstanceOf(SVGElement);
    expect((shutter as Element).getAttribute('data-mark-part')).toBe('shutter');
    expect(beat).toBeUndefined();
  });

  test('shutterOnMountAfterMs waits its delay, and plays once', () => {
    vi.useFakeTimers();
    render(<ClickableTabKeeperMark shutterOnMountAfterMs={200} />);

    act(() => vi.advanceTimersByTime(199));
    expect(motion.calls).toHaveLength(0);
    act(() => vi.advanceTimersByTime(1));
    expect(motion.calls).toHaveLength(1);
    act(() => vi.advanceTimersByTime(5_000));
    expect(motion.calls).toHaveLength(1);
  });

  test('CONTROL: without it, nothing plays on mount', () => {
    vi.useFakeTimers();
    render(<ClickableTabKeeperMark />);
    act(() => vi.advanceTimersByTime(5_000));
    expect(motion.calls).toHaveLength(0);
  });
});

// KAN-877. A tour, setup or any other cover started over an open card hides it; it comes back once the page is clear.
describe('under a page cover', () => {
  test.each(PAGE_COVERS)(
    'hides while %s covers the page, and comes back after',
    async (_, cover, uncover) => {
      const { store } = await renderCard();
      expect(card()).toBeTruthy();

      act(() => cover(store));

      expect(screen.queryByTestId('review-card')).toBeNull();
      // Hidden, not closed: nothing written, no close remembered.
      expect(store.getState().globalState.reviewCard).not.toBeNull();
      expect(store.getState().settingsDataState.isSkippedUserReviewOnce).toBe(
        false
      );

      act(() => uncover(store));

      expect(
        screen.getByRole('heading', { name: 'Thanks for using Tab Keeper' })
      ).toBeTruthy();
    }
  );

  test('one cover handing over to the next keeps it hidden until the last closes', async () => {
    const { store } = await renderCard();
    act(() => {
      store.dispatch(runShownHere());
    });
    act(() => {
      store.dispatch(
        openReplayNote({
          leadsToSetup: false,
          leadsToEnding: false,
          isAfterHelpTour: true,
        })
      );
      store.dispatch(runStoppedHere());
    });
    expect(screen.queryByTestId('review-card')).toBeNull();

    act(() => {
      store.dispatch(closeReplayNote());
    });

    expect(card()).toBeTruthy();
  });

  test('a card opened under a cover waits for it', async () => {
    const { store } = await renderWithProviders(<ReviewCard />, {
      seedStore: (s) => s.dispatch(runShownHere()),
    });
    act(() => open({ kind: 'time' })(store));
    expect(screen.queryByTestId('review-card')).toBeNull();

    act(() => {
      store.dispatch(runStoppedHere());
    });

    expect(card()).toBeTruthy();
  });
});

// KAN-1047. Any press answers the card on every page; a carousel move is no answer.
describe('KAN-1047 answering the card', () => {
  const shown = { moment: { kind: 'firstSave' as const }, showings: 1 };
  const renderShown = (offersNoThanks = false) =>
    renderWithProviders(
      <>
        <button type="button">Outside</button>
        <ReviewCard />
      </>,
      {
        seed: ACTIVE_TAB,
        seedStore: (store) => {
          store.dispatch(setUnansweredReviewCard(shown));
          open({ kind: 'firstSave' }, offersNoThanks)(store);
        },
      }
    );
  const record = (store: {
    getState: () => { settingsDataState: { unansweredReviewCard: unknown } };
  }) => store.getState().settingsDataState.unansweredReviewCard;
  const stopNavigation = () => {
    const stop = (event: Event) => event.preventDefault();
    document.addEventListener('click', stop);
    return () => document.removeEventListener('click', stop);
  };

  test.each<[string, () => Promise<void>]>([
    ['✕', () => userEvent.click(notNow())],
    ['Rate Tab Keeper', () => userEvent.click(rate())],
    [
      'Share feedback',
      async () => {
        const release = stopNavigation();
        await userEvent.click(shareFeedback());
        release();
      },
    ],
    ['the stars', () => userEvent.click(screen.getByText('★★★★★'))],
    [
      'the Featured line',
      () =>
        userEvent.click(
          screen.getByRole('button', {
            name: 'Featured on the Chrome Web Store',
          })
        ),
    ],
  ])('%s answers it', async (_, press) => {
    const { store } = await renderShown();
    fireEvent.animationEnd(card());

    await press();

    expect(record(store)).toBeNull();
    expect(store.getState().globalState.reviewCard).toBeNull();
  });

  test('No thanks answers it', async () => {
    const { store } = await renderShown(true);
    fireEvent.animationEnd(card());

    await userEvent.click(screen.getByRole('button', { name: 'No thanks' }));

    expect(record(store)).toBeNull();
  });

  test('Esc answers it', async () => {
    const { store } = await renderShown();
    fireEvent.animationEnd(card());

    fireEvent.keyDown(rate(), { key: 'Escape' });

    expect(record(store)).toBeNull();
  });

  test('CONTROL: a dot and an ArrowRight move the carousel and leave it unanswered', async () => {
    const { store } = await renderShown();
    fireEvent.animationEnd(card());

    await userEvent.click(
      screen.getByRole('button', { name: 'Review 3 of 8' })
    );
    screen.getByRole('button', { name: 'Review 3 of 8' }).focus();
    await userEvent.keyboard('{ArrowRight}');

    expect(record(store)).toEqual(shown);
    expect(screen.queryByTestId('review-card')).not.toBeNull();
  });

  test('an answer on another page closes the card here', async () => {
    const { store } = await renderShown();

    act(() => {
      store.dispatch(setUnansweredReviewCard(null));
    });

    expect(screen.queryByTestId('review-card')).toBeNull();
    expect(store.getState().globalState.reviewCard).toBeNull();
  });

  test.each(PAGE_COVERS)(
    'answered on another page while %s hides it: it does not come back',
    async (_, cover, uncover) => {
      const { store } = await renderShown();
      act(() => cover(store));
      expect(screen.queryByTestId('review-card')).toBeNull();

      act(() => {
        const settings = JSON.parse(
          localStorage.getItem('settingsData') ?? '{}'
        );
        localStorage.setItem(
          'settingsData',
          JSON.stringify({ ...settings, unansweredReviewCard: null })
        );
        store.dispatch(applyOtherPageSettings());
      });
      act(() => uncover(store));

      expect(store.getState().globalState.reviewCard).toBeNull();
      expect(screen.queryByTestId('review-card')).toBeNull();
    }
  );
});

// KAN-1047. Surface S: a heavier all-round shadow, this card only.
describe('KAN-1047 the card’s shadow', () => {
  // jsdom drops the space after each comma.
  const plain = (shadow: string) => shadow.replace(/,\s*/g, ',');

  test.each([
    [Theme.CHALK, CHALK_THEME],
    [Theme.CHARCOAL, CHARCOAL_THEME],
  ])('%s: the card casts REVIEW_CARD_SHADOW', async (theme, palette) => {
    await renderWithProviders(<ReviewCard />, {
      seed: ACTIVE_TAB,
      seedStore: (store) => {
        store.dispatch(setTheme(theme));
        open({ kind: 'time' })(store);
      },
    });

    const shadow = plain(getComputedStyle(card()).boxShadow);
    expect(shadow).toBe(plain(palette.REVIEW_CARD_SHADOW));
    expect(shadow).not.toBe(plain(palette.FLOATING_SHADOW));
  });
});
