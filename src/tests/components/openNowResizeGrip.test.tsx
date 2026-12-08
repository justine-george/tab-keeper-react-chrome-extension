import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';

import de from '../../../public/locales/de/translation.json';
import MainContainer from '../../components/MainContainer';
import { OPEN_NOW_RAIL_QUERY } from '../../components/home/opennow/railQuery';
import { renderWithProviders } from '../setup/renderWithProviders';
import { forgetPlatform } from '../../hooks/useIsMac';
import { testI18n } from '../setup/i18nForTests';
import { FakeMediaQueryList } from '../setup/mediaQueryFake';
import { classRulesFor } from '../setup/hoverRules';
import { openNowTrack } from '../setup/openNowTrack';
import { LIGHT_THEME } from '../../hooks/useThemeColors';
import {
  saveToTabContainerInternal,
  selectTabContainer,
} from '../../redux/slices/tabContainerDataStateSlice';
import {
  setFoldSavedSessionInTabView,
  setOpenNowWidth,
} from '../../redux/slices/settingsDataStateSlice';
import {
  closeSettingsPage,
  openSettingsPage,
} from '../../redux/slices/globalStateSlice';
import { buildSession } from '../fixtures/sessionFixture';
import { rgb } from '../setup/hexColor';

// KAN-321 O1a. The grip on the line between the saved session and Open now:
// a focusable role="separator" that a pointer drag and the arrow keys resize,
// and a double-click resets. At 1600px wide the default is 600px and the
// limits are 340..860 beside the list's default 400; at 1440, 540 and
// 340..740; under 1100px there is no grip (paneWidths.ts, KAN-868).
//
// jsdom has no layout and no pointer capture. The drag is driven the way the
// grip reads it: a press on the grip, then moves and the release on `window`.
// What the drag LOOKS like (the cursor, the pill, the 12px hit area on the
// line) is Task 5's real-browser spec.

const NAME = 'Resize the Currently open panel';
const SET_WIDTH = setOpenNowWidth.type;

const ORIGINAL_INNER_WIDTH = window.innerWidth;

const setViewportWidth = (width: number) => {
  act(() => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
    window.dispatchEvent(new Event('resize'));
  });
};

const goToTabView = () => history.replaceState(null, '', '?view=tab');

type Setup = {
  fold?: boolean;
  width?: number;
  platformOs?: chrome.runtime.PlatformInfo['os'];
};

// One saved session, selected; side by side unless `fold`; `width` stored
// before the first render when given.
const renderHome = ({ fold = false, width, platformOs }: Setup = {}) =>
  renderWithProviders(<MainContainer />, {
    seed: platformOs === undefined ? undefined : { platformOs },
    seedStore: (store) => {
      store.dispatch(
        saveToTabContainerInternal(
          buildSession({ tabGroupId: 'first', title: 'First session' })
        )
      );
      store.dispatch(selectTabContainer('first'));
      store.dispatch(setFoldSavedSessionInTabView(fold));
      if (width !== undefined) store.dispatch(setOpenNowWidth(width));
    },
  });

// Waits for the app to mount before any negative query is trusted.
const mounted = () => screen.findByRole('button', { name: 'Sort sessions' });

const grip = () => screen.getByRole('separator', { name: NAME });

// The width as saved on this device: a number, or null for "the default"
// (stored as null, or never stored at all).
function storedWidth(): number | null {
  const raw = localStorage.getItem('settingsData');
  if (raw === null) return null;
  const parsed: unknown = JSON.parse(raw);
  if (
    typeof parsed === 'object' &&
    parsed !== null &&
    'openNowWidth' in parsed &&
    typeof parsed.openNowWidth === 'number'
  ) {
    return parsed.openNowWidth;
  }
  return null;
}

const widthWrites = (seen: string[]) =>
  seen.filter((type) => type === SET_WIDTH).length;

const isResizing = () => document.documentElement.hasAttribute('data-resizing');

const press = (x: number) =>
  fireEvent.pointerDown(grip(), { clientX: x, clientY: 300, button: 0 });
const moveTo = (x: number) =>
  fireEvent.pointerMove(window, { clientX: x, clientY: 300, buttons: 1 });
const release = (x: number) =>
  fireEvent.pointerUp(window, { clientX: x, clientY: 300 });

beforeEach(() => {
  localStorage.clear();
  setViewportWidth(1600);
  goToTabView();
});

afterEach(() => {
  vi.restoreAllMocks();
  history.replaceState(null, '', '/');
  localStorage.clear();
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: ORIGINAL_INNER_WIDTH,
  });
  // A failing test must not leave the flags for the next one.
  document.documentElement.removeAttribute('data-resizing');
  document.documentElement.removeAttribute('data-dragging');
});

describe('the grip is a separator (O1a)', () => {
  test('named "Resize the Currently open panel", vertical, with the shown width and its limits', async () => {
    await renderHome();
    await mounted();

    const separator = grip();
    expect(separator).toHaveAttribute('aria-orientation', 'vertical');
    expect(separator).toHaveAttribute('aria-valuenow', '600');
    expect(separator).toHaveAttribute('aria-valuemin', '340');
    expect(separator).toHaveAttribute('aria-valuemax', '860');
    expect(separator).toHaveAttribute('tabindex', '0');
    expect(separator).toHaveAttribute('data-resize-grip');
    // A grid child of its own, beside the panes: inside none of them, so no
    // row drag can start from it.
    expect(separator.closest('[data-pane]')).toBeNull();
  });
});

function pane(name: 'detail' | 'open-now'): HTMLElement {
  const el = document.querySelector<HTMLElement>(`[data-pane="${name}"]`);
  if (el === null) throw new Error(`no ${name} pane`);
  return el;
}

describe('the grip comes and goes in place (O1a)', () => {
  // The grip comes and goes (the rail, a fold); Open now must not remount
  // when it does, or its scroll, focus and live-window state are lost.
  test('Open now is not remounted when the grip goes and comes back', async () => {
    const railQuery = new FakeMediaQueryList(OPEN_NOW_RAIL_QUERY, false);
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      query === OPEN_NOW_RAIL_QUERY
        ? railQuery
        : new FakeMediaQueryList(query, false)
    );
    const { store } = await renderHome();
    await mounted();
    const openNow = pane('open-now');

    act(() => railQuery.setMatches(true));
    // PREMISE: the grip went.
    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);
    act(() => railQuery.setMatches(false));
    expect(grip()).toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);

    act(() => {
      store.dispatch(setFoldSavedSessionInTabView(true));
    });
    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);
    act(() => {
      store.dispatch(setFoldSavedSessionInTabView(false));
    });
    expect(grip()).toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);

    // A window under 1100px, read from its width alone (KAN-868).
    setViewportWidth(1099);
    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);
    setViewportWidth(1600);
    expect(grip()).toBeInTheDocument();
    expect(pane('open-now')).toBe(openNow);
  });
});

describe('only side by side (O1a)', () => {
  test('not below 1100px, where Open now is the rail', async () => {
    const railQuery = new FakeMediaQueryList(OPEN_NOW_RAIL_QUERY, true);
    vi.spyOn(window, 'matchMedia').mockImplementation((query: string) =>
      query === OPEN_NOW_RAIL_QUERY
        ? railQuery
        : new FakeMediaQueryList(query, false)
    );
    await renderHome();
    await mounted();
    // PREMISE: the rail is what shows.
    expect(
      await screen.findByRole('button', { name: /^Currently open, / })
    ).toBeInTheDocument();

    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(document.querySelector('[data-resize-grip]')).toBeNull();
  });

  // React reuses the grid element for Settings' own grid (same type, same
  // slot), and the width is a property set on that element. So the property
  // outlives Settings; these two check it is RIGHT when Settings closes.
  test('back from Settings, the grip and the width are back', async () => {
    const { store } = await renderHome({ width: 700 });
    await mounted();
    await act(async () => {
      await store.dispatch(openSettingsPage(undefined));
    });
    // PREMISE: Settings replaced Open now.
    expect(document.querySelector('[data-pane="open-now"]')).toBeNull();

    act(() => {
      store.dispatch(closeSettingsPage());
    });

    expect(grip()).toHaveAttribute('aria-valuenow', '700');
    expect(openNowTrack()).toBe('700px');
  });

  test('not in the popup', async () => {
    history.replaceState(null, '', '/');
    await renderHome();
    await mounted();

    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(document.querySelector('[data-resize-grip]')).toBeNull();
  });
});

describe('the arrow keys (O1a)', () => {
  test('ArrowLeft makes Open now 16px wider, ArrowRight 16px narrower, each saved', async () => {
    await renderHome();
    await mounted();

    // fireEvent returns false when the handler called preventDefault().
    expect(fireEvent.keyDown(grip(), { key: 'ArrowLeft' })).toBe(false);
    expect(storedWidth()).toBe(616);
    expect(grip()).toHaveAttribute('aria-valuenow', '616');
    expect(openNowTrack()).toBe('616px');

    expect(fireEvent.keyDown(grip(), { key: 'ArrowRight' })).toBe(false);
    expect(storedWidth()).toBe(600);
    expect(grip()).toHaveAttribute('aria-valuenow', '600');
  });

  // Beside the list's 400 the max is 860 (KAN-687: it reads the list).
  test('ArrowLeft stops at the max, 860', async () => {
    await renderHome({ width: 850 });
    await mounted();

    fireEvent.keyDown(grip(), { key: 'ArrowLeft' });
    expect(storedWidth()).toBe(860);
    fireEvent.keyDown(grip(), { key: 'ArrowLeft' });

    expect(storedWidth()).toBe(860);
    expect(grip()).toHaveAttribute('aria-valuenow', '860');
  });

  // O1a: "the stored width is kept". At 1440 a stored 764 shows as the max,
  // 744 (the list gives way to 356); ← there cannot widen anything, so it
  // must not save 744 over 764.
  test('ArrowLeft at a clamped max saves nothing, and widening brings the stored width back', async () => {
    const { seen } = await renderHome({ width: 764 });
    await mounted();
    setViewportWidth(1440);
    // PREMISE: the stored width is clamped to 1440's max.
    expect(grip()).toHaveAttribute('aria-valuenow', '744');
    const writesBefore = widthWrites(seen);

    // Still taken: the page must not scroll under the grip.
    expect(fireEvent.keyDown(grip(), { key: 'ArrowLeft' })).toBe(false);

    expect(widthWrites(seen)).toBe(writesBefore);
    expect(storedWidth()).toBe(764);
    setViewportWidth(1600);
    expect(grip()).toHaveAttribute('aria-valuenow', '764');
    expect(openNowTrack()).toBe('764px');
  });

  // The mirror at the min. Wherever there is a grip (1100px and wider) the
  // min is 340, so the only stored width it can hide is one under 340: one
  // saved while the min was 300, or a hand-edited value (asPaneWidth keeps
  // any positive number).
  test('ArrowRight at a clamped min saves nothing', async () => {
    const { seen } = await renderHome({ width: 300 });
    await mounted();
    // PREMISE: the stored width is clamped up to the min.
    expect(grip()).toHaveAttribute('aria-valuenow', '340');
    const writesBefore = widthWrites(seen);

    expect(fireEvent.keyDown(grip(), { key: 'ArrowRight' })).toBe(false);

    expect(widthWrites(seen)).toBe(writesBefore);
    expect(storedWidth()).toBe(300);
  });
});

describe('the pointer drag (O1a, Review Focus 4)', () => {
  // The window narrows under a drag: the limits follow it at once, not at
  // the next pointermove.
  test('a window narrowed mid-drag clamps the live width before the next move', async () => {
    await renderHome();
    await mounted();

    press(1000);
    moveTo(900);
    // PREMISE: the drag shows a width above 1280's max, 584.
    expect(openNowTrack()).toBe('700px');

    setViewportWidth(1280);

    expect(openNowTrack()).toBe('584px');
    expect(grip()).toHaveAttribute('aria-valuenow', '584');
    release(900);
  });

  // KAN-334. The width saved is the one the user chose, whether or not the pointer moved after the window narrowed.
  test.each([false, true])(
    'a window narrowed mid-drag saves the chosen width (a move after it: %s)',
    async (movedAfter) => {
      await renderHome();
      await mounted();

      press(1000);
      moveTo(900);
      setViewportWidth(1280);
      // PREMISE: drawn at the narrow window's limit.
      expect(openNowTrack()).toBe('584px');
      if (movedAfter) moveTo(900);
      expect(openNowTrack()).toBe('584px');
      release(900);

      expect(storedWidth()).toBe(700);
    }
  );

  test('a window narrowed mid-drag: a width past the limit the drag began with is still held to it', async () => {
    await renderHome();
    await mounted();

    press(1000);
    moveTo(900);
    setViewportWidth(1280);
    moveTo(0);
    release(0);

    expect(storedWidth()).toBe(860);
  });

  test('a window widened mid-drag: the wider limit is the one that holds', async () => {
    setViewportWidth(1280);
    await renderHome();
    await mounted();

    press(1000);
    setViewportWidth(1600);
    moveTo(0);
    release(0);

    expect(storedWidth()).toBe(860);
  });

  // Narrowed under 1100px mid-drag, the range is gone and so is the grip.
  // Its unmount must end the drag like a cancel: nothing saved, no root
  // flag, and no live width left on the grid.
  test('a window narrowed to 1099 mid-drag ends the drag, and saves nothing', async () => {
    const { seen } = await renderHome();
    await mounted();
    const writesBefore = widthWrites(seen);

    press(1000);
    moveTo(900);
    expect(openNowTrack()).toBe('700px');
    expect(isResizing()).toBe(true);

    setViewportWidth(1099);

    // PREMISE: the grip is gone mid-drag.
    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();
    expect(isResizing()).toBe(false);
    expect(openNowTrack()).toBe('340px');
    // The drag is over: a later move and release do nothing.
    moveTo(800);
    release(800);
    expect(widthWrites(seen)).toBe(writesBefore);
    expect(storedWidth()).toBeNull();

    // Widened again, no live width was left behind: the default, not 700.
    setViewportWidth(1600);
    expect(openNowTrack()).toBe('600px');
    expect(grip()).toHaveAttribute('aria-valuenow', '600');
    expect(grip()).not.toHaveAttribute('data-active');
  });

  test('the Esc that ends a resize is prevented; one with no resize is not (KAN-403)', async () => {
    await renderHome();
    await mounted();
    const escape = () =>
      new KeyboardEvent('keydown', {
        key: 'Escape',
        bubbles: true,
        cancelable: true,
      });
    const idle = escape();
    window.dispatchEvent(idle);
    expect(idle.defaultPrevented).toBe(false);

    press(1000);
    moveTo(900);
    const live = escape();
    act(() => {
      window.dispatchEvent(live);
    });

    expect(isResizing()).toBe(false);
    expect(live.defaultPrevented).toBe(true);
  });

  // KAN-333. Only the pointer that started the drag drives it.
  describe('a second pointer during a drag', () => {
    const FIRST = 1;
    const SECOND = 2;
    const pressBy = (id: number, x: number) =>
      fireEvent.pointerDown(grip(), {
        pointerId: id,
        clientX: x,
        clientY: 300,
        button: 0,
      });
    const moveBy = (id: number, x: number) =>
      fireEvent.pointerMove(window, {
        pointerId: id,
        clientX: x,
        clientY: 300,
        buttons: 1,
      });
    const releaseBy = (id: number, x: number) =>
      fireEvent.pointerUp(window, {
        pointerId: id,
        clientX: x,
        clientY: 300,
      });

    test('its press leaves the width where it is, and the drag goes on from the first', async () => {
      await renderHome();
      await mounted();
      pressBy(FIRST, 1000);
      moveBy(FIRST, 900);
      expect(openNowTrack()).toBe('700px');

      pressBy(SECOND, 880);
      moveBy(FIRST, 895);

      expect(openNowTrack()).toBe('705px');
      releaseBy(FIRST, 895);
      expect(storedWidth()).toBe(705);
    });

    test('its moves do nothing', async () => {
      await renderHome();
      await mounted();
      pressBy(FIRST, 1000);
      moveBy(FIRST, 900);

      moveBy(SECOND, 500);

      expect(openNowTrack()).toBe('700px');
      releaseBy(FIRST, 900);
    });

    test('its release or cancel does not end the drag', async () => {
      await renderHome();
      await mounted();
      pressBy(FIRST, 1000);
      moveBy(FIRST, 900);
      pressBy(SECOND, 880);

      releaseBy(SECOND, 880);
      fireEvent.pointerCancel(window, { pointerId: SECOND });

      expect(isResizing()).toBe(true);
      expect(storedWidth()).toBe(null);
      releaseBy(FIRST, 900);
      expect(isResizing()).toBe(false);
      expect(storedWidth()).toBe(700);
    });

    test('after the drag ends, a new press starts one', async () => {
      await renderHome();
      await mounted();
      pressBy(FIRST, 1000);
      moveBy(FIRST, 900);
      releaseBy(FIRST, 900);

      pressBy(SECOND, 1100);
      moveBy(SECOND, 1050);
      releaseBy(SECOND, 1050);

      expect(storedWidth()).toBe(750);
    });
  });

  // KAN-332. A native menu can swallow a release. Seen with a real Ctrl+click: no pointerup, and the next click saved a width.
  test('a move with the button up ends a drag whose release was lost, and saves nothing', async () => {
    const { seen } = await renderHome();
    await mounted();
    const writesBefore = widthWrites(seen);
    press(1000);
    moveTo(900);
    expect(openNowTrack()).toBe('700px');

    fireEvent.pointerMove(window, { clientX: 880, clientY: 300, buttons: 0 });

    expect(isResizing()).toBe(false);
    expect(openNowTrack()).toBe('600px');
    release(880);
    expect(widthWrites(seen)).toBe(writesBefore);
  });

  describe('a Ctrl+press', () => {
    afterEach(forgetPlatform);

    const ctrlPress = () =>
      fireEvent.pointerDown(grip(), {
        clientX: 1000,
        clientY: 300,
        button: 0,
        ctrlKey: true,
      });

    test('on a Mac is a right-click: no drag starts', async () => {
      forgetPlatform();
      await renderHome({ platformOs: 'mac' });
      await mounted();
      // Lets useMacKeys' getPlatformInfo answer land before the press.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      ctrlPress();

      expect(isResizing()).toBe(false);
    });

    test('elsewhere is a left press: the drag starts', async () => {
      forgetPlatform();
      await renderHome({ platformOs: 'win' });
      await mounted();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 0));
      });

      ctrlPress();

      expect(isResizing()).toBe(true);
      release(1000);
    });
  });

  test('Escape mid-drag puts the width back and saves nothing', async () => {
    const { seen } = await renderHome();
    await mounted();
    const writesBefore = widthWrites(seen);

    press(1000);
    moveTo(900);
    // PREMISE: the drag is showing.
    expect(openNowTrack()).toBe('700px');

    fireEvent.keyDown(window, { key: 'Escape' });

    expect(openNowTrack()).toBe('600px');
    expect(storedWidth()).toBeNull();
    expect(widthWrites(seen)).toBe(writesBefore);
    expect(isResizing()).toBe(false);
    // The drag is over: a later move and release do nothing.
    moveTo(800);
    release(800);
    expect(openNowTrack()).toBe('600px');
    expect(storedWidth()).toBeNull();
  });

  test('pointercancel mid-drag ends it and saves nothing', async () => {
    const { seen } = await renderHome();
    await mounted();
    const writesBefore = widthWrites(seen);

    press(1000);
    moveTo(900);
    expect(isResizing()).toBe(true);

    fireEvent.pointerCancel(window);

    expect(storedWidth()).toBeNull();
    expect(widthWrites(seen)).toBe(writesBefore);
    expect(isResizing()).toBe(false);
    expect(openNowTrack()).toBe('600px');
  });

  test('the window losing focus mid-drag ends it and saves nothing', async () => {
    const { seen } = await renderHome();
    await mounted();
    const writesBefore = widthWrites(seen);

    press(1000);
    moveTo(900);
    expect(isResizing()).toBe(true);

    fireEvent.blur(window);

    expect(widthWrites(seen)).toBe(writesBefore);
    expect(isResizing()).toBe(false);
    expect(openNowTrack()).toBe('600px');
  });

  test('only the main button starts a drag', async () => {
    await renderHome();
    await mounted();

    fireEvent.pointerDown(grip(), { clientX: 1000, clientY: 300, button: 2 });
    moveTo(900);

    expect(isResizing()).toBe(false);
    expect(openNowTrack()).toBe('600px');
  });
});

describe('the double-click (O1a, Review Focus 5)', () => {
  test('a double-click resets a saved width to null, and its presses save nothing', async () => {
    const { seen } = await renderHome({ width: 700 });
    await mounted();
    // PREMISE: the saved width shows.
    expect(storedWidth()).toBe(700);
    expect(openNowTrack()).toBe('700px');
    const writesBefore = widthWrites(seen);

    press(1000);
    release(1000);
    press(1000);
    release(1000);
    // The presses alone wrote nothing.
    expect(widthWrites(seen)).toBe(writesBefore);

    fireEvent.doubleClick(grip());

    expect(widthWrites(seen)).toBe(writesBefore + 1);
    expect(storedWidth()).toBeNull();
    expect(openNowTrack()).toBe('600px');
    expect(grip()).toHaveAttribute('aria-valuenow', '600');
  });
});

// jsdom applies no :hover or :focus-visible, so what can be said here is the
// rules Emotion injected (hoverRules.ts); the painted colours are Task 5's.
// Light is the store's default theme.

// The declarations of every injected rule whose selector list includes
// exactly `selector`, joined, or null when no rule has it. Every rule: one
// state's declarations can be split over several (the focus ring is a rule
// of its own, beside the one it shares with hover).
function declarationsFor(el: Element, selector: string): string | null {
  const found: string[] = [];
  for (const rule of classRulesFor(el).split('\n')) {
    const open = rule.indexOf('{');
    const selectors = rule
      .slice(0, open)
      .split(',')
      .map((part) => part.trim());
    if (selectors.includes(selector)) found.push(rule.slice(open));
  }
  return found.length === 0 ? null : found.join('\n');
}

// `color` itself: a bare substring would also match `background-color`.
const ownColour = (value: string) =>
  new RegExp(`(?<![-\\w])color: ${value.replace(/[()]/g, '\\$&')}`);

const gripClass = (el: Element) => {
  const cls = [...el.classList].find((c) => c.startsWith('css-'));
  if (cls === undefined) throw new Error('the grip has no emotion class');
  return `.${cls}`;
};

describe('the grip lights on hover and during its drag (O1a G A)', () => {
  // KAN-790. The three dots grow by 1.15 in TEXT_COLOR (KAN-747's pill grew 1.2).
  test('hovered, the dots grow and are TEXT_COLOR', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());

    const hovered = declarationsFor(grip(), `${cls}:hover>span`);
    expect(hovered).toContain('transform: scale(1.15)');
    expect(hovered).toMatch(ownColour(rgb(LIGHT_THEME.TEXT_COLOR)));
  });

  // O1a: on hover, keyboard focus and during the drag it looks the same,
  // plus the app's focus ring on keyboard focus. Only while navigating by
  // keyboard (KAN-689).
  test("keyboard-focused, it looks hovered and has the app's focus ring", async () => {
    await renderHome();
    await mounted();
    const cls = `html[data-key-nav] ${gripClass(grip())}`;

    const focused = declarationsFor(grip(), `${cls}:focus-visible>span`);
    expect(focused).toContain('transform: scale(1.15)');
    expect(focused).toMatch(ownColour(rgb(LIGHT_THEME.TEXT_COLOR)));
    // The app's ring (dialogButtons.ts): 2px of TEXT_COLOR, round the dots.
    // jsdom keeps an outline shorthand's colour as written (hex), unlike a
    // background-color, which it serialises as rgb().
    expect(
      declarationsFor(grip(), `${cls}:focus-visible>span`)?.toLowerCase()
    ).toContain(`outline: 2px solid ${LIGHT_THEME.TEXT_COLOR.toLowerCase()}`);
  });

  test('during its drag ([data-active]) it looks hovered', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());

    const active = declarationsFor(grip(), `${cls}[data-active]>span`);
    expect(active).toContain('transform: scale(1.15)');
    expect(active).toMatch(ownColour(rgb(LIGHT_THEME.TEXT_COLOR)));
  });

  // KAN-791, KAN-1099. The gap's line, melted from the dots: after 300ms of
  // hover, at once while dragged.
  test('hovered, the dots melt into the line after 300ms; dragged, at once', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());

    const atRest = declarationsFor(grip(), cls);
    expect(atRest).toContain('--fuse-wait: 120ms');
    expect(atRest).toContain('--run-wait: 0ms');
    const hovered = declarationsFor(grip(), `${cls}:hover`);
    expect(hovered).toContain('--fuse-wait: 300ms');
    expect(hovered).toContain('--fuse-ms: 160ms');
    expect(hovered).toContain('--run-ms: 220ms');
    expect(hovered).toContain('--run-wait: calc(300ms + 160ms)');
    const active = declarationsFor(grip(), `${cls}[data-active]`);
    expect(active).toContain('--fuse-wait: 0ms');
    expect(active).toContain('--run-wait: 200ms');
  });

  test('during its drag it is marked active, and not after', async () => {
    await renderHome();
    await mounted();
    expect(grip()).not.toHaveAttribute('data-active');

    press(1000);
    expect(grip()).toHaveAttribute('data-active');
    release(1000);

    expect(grip()).not.toHaveAttribute('data-active');
  });
});

// KAN-1099 G1. The dots melt into the line: each swells into its piece of
// one bar, then the end pieces run to the gap's ends. Not under a row drag.
describe('the dots melt into the line (KAN-1099)', () => {
  const pieces = (cls: string, which: string) => [
    `html:not([data-dragging]) ${cls}:hover>span>b>i${which}`,
    `${cls}[data-active]>span>b>i${which}`,
  ];

  test('in use, every piece is full height and the end pieces reach the gap’s ends', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());
    for (const selector of pieces(cls, '')) {
      expect(declarationsFor(grip(), selector)).toContain('scale: 1 1');
    }
    for (const selector of pieces(cls, ':first-child')) {
      expect(declarationsFor(grip(), selector)).toContain('top: 0');
    }
    for (const selector of pieces(cls, ':last-child')) {
      expect(declarationsFor(grip(), selector)).toContain('bottom: 0');
    }
  });

  test('a bare hover rule melts nothing, so a row drag over the grip leaves the dots', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());
    expect(declarationsFor(grip(), `${cls}:hover>span>b>i`)).toBeNull();
  });

  test('the ink is drawn through its own filter, which takes no pointer', async () => {
    await renderHome();
    await mounted();
    const cls = gripClass(grip());
    const layer = declarationsFor(grip(), `${cls}>span>b`);
    expect(layer).toContain('filter: url("#grip-goo-openNow")');
    expect(layer).toContain('pointer-events: none');
    expect(document.getElementById('grip-goo-openNow')?.tagName).toBe('filter');
    expect(grip().querySelectorAll(':scope > span > b > i')).toHaveLength(3);
  });
});

describe('the name in another language', () => {
  test('in German the separator is named in German', async () => {
    await renderHome();
    await mounted();
    // After the render: renderWithProviders resets the language.
    testI18n.addResourceBundle('de', 'translation', de, true, true);
    await act(async () => {
      await testI18n.changeLanguage('de');
    });

    expect(
      screen.getByRole('separator', {
        name: 'Breite des Bereichs „Offene Tabs“ ändern',
      })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('separator', { name: NAME })
    ).not.toBeInTheDocument();

    // The i18n instance is shared: back to English while still mounted, in
    // act, so no later test runs in German.
    await act(async () => {
      await testI18n.changeLanguage('en');
    });
  });
});
