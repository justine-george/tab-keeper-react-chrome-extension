import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ReviewCard } from '../../components/reviewCard/ReviewCard';
import { renderWithProviders } from '../setup/renderWithProviders';
import { FakeMediaQueryList } from '../setup/mediaQueryFake';
import { openReviewCard } from '../../redux/slices/globalStateSlice';
import type { ReviewMoment } from '../../utils/functions/reviewAsk';
import { STORE_REVIEWS } from '../../utils/constants/storeReviews';

// KAN-1044. The review card's store reviews: a sideways carousel that arrives
// with a short spin, lands on the review the showing was given, and can be
// swiped, dragged, scrolled sideways, stepped with the arrow keys or the dots.

type Store = { dispatch: (action: unknown) => void };

// jsdom has no Web Animations. A stand-in that records each call and finishes when told.
interface FakeAnimation {
  keyframes: Keyframe[];
  options: KeyframeAnimationOptions;
  onfinish: (() => void) | null;
  cancel: () => void;
  cancelled: boolean;
}
let animations: FakeAnimation[] = [];
beforeEach(() => {
  animations = [];
  localStorage.clear();
  Element.prototype.animate = function (
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions
  ) {
    const animation: FakeAnimation = {
      keyframes,
      options,
      onfinish: null,
      cancelled: false,
      cancel() {
        animation.cancelled = true;
      },
    };
    animations.push(animation);
    return animation as unknown as Animation;
  } as unknown as Element['animate'];
});
afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  vi.restoreAllMocks();
  vi.useRealTimers();
});

// Rendered and risen: the card takes pointer input only once its rise ends.
const renderCard = async (
  landsOnReview = 0,
  moment: ReviewMoment = { kind: 'firstSave' }
) => {
  const rendered = await renderWithProviders(<ReviewCard />, {
    seed: { windows: [{ id: 1 }], tabs: [{ active: true, index: 0 }] },
    seedStore: (store: Store) =>
      store.dispatch(
        openReviewCard({ moment, offersNoThanks: false, landsOnReview })
      ),
  });
  fireEvent.animationEnd(screen.getByTestId('review-card'));
  return rendered;
};

const reviews = () =>
  screen.getByRole('group', { name: 'Reviews on the Chrome Web Store' });
const shown = () => {
  const visible = [...reviews().querySelectorAll('blockquote')].filter(
    (q) => q.getAttribute('aria-hidden') !== 'true'
  );
  expect(visible).toHaveLength(1);
  return visible[0].textContent;
};
const quote = (i: number) => `“${STORE_REVIEWS[i]}”`;
const dot = (n: number) =>
  screen.getByRole('button', { name: `Review ${n} of 8` });
const spin = () => animations[0];
const land = () =>
  act(() => {
    spin()?.onfinish?.();
  });

describe('what it shows', () => {
  test('the review this showing lands on', async () => {
    await renderCard(2);
    expect(shown()).toBe(quote(2));
  });

  test('says the listing is Featured, and no rating number', async () => {
    await renderCard();
    expect(screen.getByText('Featured on the Chrome Web Store')).toBeTruthy();
    expect(reviews().querySelector('figure')?.textContent).not.toMatch(
      /\d\.\d/
    );
  });

  test('on every card, not only the first save’s', async () => {
    await renderCard(5, { kind: 'restored' });
    expect(shown()).toBe(quote(5));
  });

  test('a dot per review, the landed one current', async () => {
    await renderCard(3);
    expect(
      within(reviews()).getAllByRole('button', { name: /^Review \d of 8$/ })
    ).toHaveLength(8);
    expect(dot(4).getAttribute('aria-current')).toBe('true');
    expect(dot(1).getAttribute('aria-current')).toBeNull();
  });

  // The card's own region is polite; a review changing on its timer must not talk over the page.
  test('its changes are not announced', async () => {
    await renderCard();
    expect(reviews().getAttribute('aria-live')).toBe('off');
  });
});

// His call, 11-30: the stars and the Featured line open the store, but a look is no
// rating. The card closes as a Not now, so the asks go on.
describe('the store from it', () => {
  const featured = () =>
    screen.getByRole('button', { name: 'Featured on the Chrome Web Store' });

  test('the Featured line sits under the dots, last before Rate', async () => {
    await renderCard();
    const lastDot = dot(8);
    expect(
      lastDot.compareDocumentPosition(featured()) &
        Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(reviews().querySelector('figure')?.textContent).not.toContain(
      'Featured'
    );
  });

  test('a click on the Featured line opens the reviews page and closes the card as Not now', async () => {
    const { store, chrome } = await renderCard();
    await userEvent.click(featured());
    expect(chrome.createdTabs).toHaveLength(1);
    expect(chrome.createdTabs[0].url).toMatch(/\/reviews$/);
    expect(store.getState().globalState.reviewCard).toBeNull();
    const settings = store.getState().settingsDataState;
    expect(settings.isUserRatedAndReviewed).toBe(false);
    expect(settings.isSkippedUserReviewOnce).toBe(true);
  });

  test('so does a click on the stars', async () => {
    const { store, chrome } = await renderCard();
    await userEvent.click(screen.getByText('★★★★★'));
    expect(chrome.createdTabs).toHaveLength(1);
    expect(store.getState().globalState.reviewCard).toBeNull();
    expect(store.getState().settingsDataState.isUserRatedAndReviewed).toBe(
      false
    );
  });

  // Rate Tab Keeper is the keyboard's way; these two are for the pointer.
  test('neither is a Tab stop', async () => {
    await renderCard();
    expect(featured().tabIndex).toBe(-1);
    expect(
      screen
        .getByText('★★★★★')
        .closest('[tabindex="0"], button:not([tabindex])')
    ).toBeNull();
  });
});

describe('the spin', () => {
  test('passes three reviews and lands, starting as the card finishes rising', async () => {
    await renderCard(0);
    expect(animations).toHaveLength(1);
    const [from, to] = spin().keyframes;
    expect(from.transform).toBe('translateX(-500%)');
    expect(to.transform).toBe('translateX(-800%)');
    expect(spin().options.easing).toMatch(/^linear\(/);
    expect(spin().options.delay).toBe(200);
    expect(spin().options.duration).toBe(1000);
  });

  test('screen readers get the landing review from the start', async () => {
    await renderCard(6);
    expect(shown()).toBe(quote(6));
  });

  test('a dot pressed mid-spin ends the spin and goes to its review', async () => {
    await renderCard(0);
    await userEvent.click(dot(4));
    expect(spin().cancelled).toBe(true);
    expect(shown()).toBe(quote(3));
  });

  test('reduced motion: no spin, and it can be moved at once', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) => new FakeMediaQueryList(query, query.includes('reduce'))
    );
    await renderCard(0);
    expect(animations).toHaveLength(0);
    await userEvent.click(dot(2));
    expect(shown()).toBe(quote(1));
  });

  test('a card closed mid-spin stops it', async () => {
    const { store } = await renderCard(0);
    act(() => store.dispatch({ type: 'globalState/closeReviewCard' }));
    expect(spin().cancelled).toBe(true);
  });
});

describe('moving it', () => {
  test('a dot goes to its review', async () => {
    await renderCard(0);
    land();
    await userEvent.click(dot(6));
    expect(shown()).toBe(quote(5));
    expect(dot(6).getAttribute('aria-current')).toBe('true');
  });

  test('the arrow keys step it, round the end', async () => {
    await renderCard(7);
    land();
    dot(8).focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(shown()).toBe(quote(0));
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}');
    expect(shown()).toBe(quote(6));
  });

  test('a drag to the left goes to the next review, to the right the one before', async () => {
    await renderCard(2);
    land();
    const strip = reviews();
    fireEvent.pointerDown(strip, { clientX: 200, pointerId: 1 });
    fireEvent.pointerMove(strip, { clientX: 120, pointerId: 1 });
    fireEvent.pointerUp(strip, { clientX: 120, pointerId: 1 });
    expect(shown()).toBe(quote(3));
    fireEvent.pointerDown(strip, { clientX: 100, pointerId: 1 });
    fireEvent.pointerMove(strip, { clientX: 180, pointerId: 1 });
    fireEvent.pointerUp(strip, { clientX: 180, pointerId: 1 });
    expect(shown()).toBe(quote(2));
  });

  test('a drag begun mid-spin ends the spin and moves it', async () => {
    await renderCard(2);
    const strip = reviews();
    fireEvent.pointerDown(strip, { clientX: 200, pointerId: 1 });
    expect(spin().cancelled).toBe(true);
    fireEvent.pointerMove(strip, { clientX: 120, pointerId: 1 });
    fireEvent.pointerUp(strip, { clientX: 120, pointerId: 1 });
    expect(shown()).toBe(quote(3));
  });

  test('CONTROL: a right-button drag does nothing', async () => {
    await renderCard(2);
    land();
    const strip = reviews();
    fireEvent.pointerDown(strip, { clientX: 200, pointerId: 1, button: 2 });
    fireEvent.pointerMove(strip, { clientX: 120, pointerId: 1, button: 2 });
    fireEvent.pointerUp(strip, { clientX: 120, pointerId: 1, button: 2 });
    expect(shown()).toBe(quote(2));
  });

  test('a short drag springs back', async () => {
    await renderCard(2);
    land();
    const strip = reviews();
    fireEvent.pointerDown(strip, { clientX: 200, pointerId: 1 });
    fireEvent.pointerMove(strip, { clientX: 180, pointerId: 1 });
    fireEvent.pointerUp(strip, { clientX: 180, pointerId: 1 });
    expect(shown()).toBe(quote(2));
  });

  test('a sideways trackpad swipe steps once per swipe', async () => {
    await renderCard(2);
    land();
    fireEvent.wheel(reviews(), { deltaX: 40, deltaY: 2 });
    fireEvent.wheel(reviews(), { deltaX: 40, deltaY: 2 });
    expect(shown()).toBe(quote(3));
  });

  test('CONTROL: scrolling up or down leaves it', async () => {
    await renderCard(2);
    land();
    fireEvent.wheel(reviews(), { deltaX: 2, deltaY: 60 });
    expect(shown()).toBe(quote(2));
  });
});

describe('on its own', () => {
  test('steps to the next review every 4.5 s once landed', async () => {
    vi.useFakeTimers();
    await renderCard(1);
    act(() => vi.advanceTimersByTime(4500));
    expect(shown()).toBe(quote(1));
    land();
    act(() => vi.advanceTimersByTime(4499));
    expect(shown()).toBe(quote(1));
    act(() => vi.advanceTimersByTime(1));
    expect(shown()).toBe(quote(2));
  });

  test('waits while the pointer is over it', async () => {
    vi.useFakeTimers();
    await renderCard(1);
    land();
    fireEvent.mouseEnter(reviews());
    act(() => vi.advanceTimersByTime(9000));
    expect(shown()).toBe(quote(1));
    fireEvent.mouseLeave(reviews());
    act(() => vi.advanceTimersByTime(4500));
    expect(shown()).toBe(quote(2));
  });

  test('waits while focus is inside it', async () => {
    vi.useFakeTimers();
    await renderCard(1);
    land();
    act(() => dot(2).focus());
    act(() => vi.advanceTimersByTime(9000));
    expect(shown()).toBe(quote(1));
  });
});
