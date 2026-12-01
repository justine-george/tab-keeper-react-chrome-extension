import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, within } from '@testing-library/react';
import { useSelector } from 'react-redux';

import { LIGHT_THEME } from '../../hooks/useThemeColors';
import { PinGuideModal } from '../../components/modals/PinGuideModal';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { ChromeSeed } from '../setup/chrome.fake';
import type { RootState } from '../../redux/store';
import {
  closePinGuide,
  openPinGuide,
  openSetup,
} from '../../redux/slices/globalStateSlice';
import {
  initialState as settingsInitial,
  settingsDataStateSlice,
} from '../../redux/slices/settingsDataStateSlice';

// KAN-7 §4. Mounted behind the same flag MainContainer uses, so a close
// unmounts it as it does in the app.
function Gate() {
  const isOpen = useSelector((s: RootState) => s.globalState.isPinGuideOpen);
  return isOpen ? <PinGuideModal /> : null;
}

const render = (
  action: ChromeSeed['action'] = { isOnToolbar: false },
  i18nMessages?: ChromeSeed['i18nMessages']
) =>
  renderWithProviders(<Gate />, {
    seed: { action, i18nMessages },
    seedStore: (store) => {
      store.dispatch(openPinGuide());
    },
  });

const guide = () =>
  screen.queryByRole('dialog', { name: 'Pin Tab Keeper to your toolbar' });
const openGuide = () =>
  screen.getByRole('dialog', { name: 'Pin Tab Keeper to your toolbar' });

afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('the pin guide', () => {
  test('a line under the title says why to pin, and describes the dialog', async () => {
    await render();
    const why = openGuide().querySelector('[data-pin-why]');
    expect(why).toHaveTextContent(
      'Save your windows or bring back a session in one click, from any tab.'
    );
    expect(why?.previousElementSibling).toContainElement(
      screen.getByRole('heading', { name: 'Pin Tab Keeper to your toolbar' })
    );
    expect(openGuide()).toHaveAccessibleDescription(why?.textContent ?? '');
  });

  test('a pin ticks step 3, says so, and closes after 1.5 s without dismissing', async () => {
    vi.useFakeTimers();
    const { store, chrome } = await render();

    act(() => chrome.setToolbarPin(true));
    expect(screen.getByRole('status')).toHaveTextContent('Pinned. Closing…');
    const third = document.querySelectorAll('[data-pin-step-caption]')[2];
    expect(third.querySelector('.material-symbols-outlined')?.textContent).toBe(
      'check'
    );

    act(() => vi.advanceTimersByTime(1499));
    expect(guide()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(guide()).not.toBeInTheDocument();
    expect(store.getState().settingsDataState.isPinGuideDismissed).toBe(false);
  });

  test('Skip after the pin, before the guide closes itself, closes it once and opens nothing after it', async () => {
    vi.useFakeTimers();
    const { seen, chrome } = await renderWithProviders(<Gate />, {
      seed: { action: { isOnToolbar: false } },
      seedStore: (store) => {
        store.dispatch(
          settingsDataStateSlice.actions.replaceState({
            ...settingsInitial,
            setupState: 'pending',
          })
        );
        store.dispatch(openPinGuide());
      },
    });

    act(() => chrome.setToolbarPin(true));
    fireEvent.click(within(openGuide()).getByRole('button', { name: 'Skip' }));
    act(() => vi.advanceTimersByTime(2000));

    expect(seen.filter((type) => type === openSetup.type)).toHaveLength(0);
    expect(seen.filter((type) => type === closePinGuide.type)).toHaveLength(1);
  });

  // KAN-1053. P12: three soft windows of one height, no ring, badge or arrow.
  describe('the step pictures', () => {
    const step = async (index: number) => {
      await render();
      const li = document.querySelectorAll('dialog[open] ol > li')[index];
      const svg = li.querySelector(':scope > div > svg');
      if (!(svg instanceof SVGSVGElement)) throw new Error('no step svg');
      return svg;
    };
    const part = (svg: Element, name: string) =>
      svg.querySelector<SVGElement>(`[data-toolbar-part="${name}"]`);
    const parts = (svg: Element, name: string) => [
      ...svg.querySelectorAll(`[data-toolbar-part="${name}"]`),
    ];
    // Where the mint square's lower-right corner is, in the picture's coordinates.
    const mintCorner = (svg: Element) => {
      const rect = part(svg, 'mint')?.querySelector('rect');
      if (!rect) throw new Error('no mint');
      let x =
        Number(rect.getAttribute('x')) + Number(rect.getAttribute('width'));
      let y =
        Number(rect.getAttribute('y')) + Number(rect.getAttribute('height'));
      for (
        let el = rect.parentElement;
        el && el !== svg;
        el = el.parentElement
      ) {
        const m = el
          .getAttribute('transform')
          ?.match(/translate\(([-\d.]+) ([-\d.]+)\)/);
        if (m) {
          x += Number(m[1]);
          y += Number(m[2]);
        }
      }
      return { x, y };
    };
    const pointerTip = (svg: Element) => {
      const d = part(svg, 'pointer')?.querySelector('path')?.getAttribute('d');
      const m = d?.match(/^M([\d.]+) ([\d.]+)/);
      if (!m) throw new Error('no pointer');
      return { x: Number(m[1]), y: Number(m[2]) };
    };
    const before = (a: Element | null, b: Element | null) =>
      a !== null &&
      b !== null &&
      (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    test('all three step pictures are the same height', async () => {
      await render();
      const boxes = [
        ...document.querySelectorAll('dialog[open] ol > li > div > svg'),
      ].map((svg) => svg.getAttribute('viewBox'));
      expect(boxes).toEqual(['0 0 236 104', '0 0 236 104', '0 0 236 104']);
    });

    test('step 1: mint behind the puzzle piece, and the pointer at its corner', async () => {
      const svg = await step(0);
      expect(before(part(svg, 'mint'), part(svg, 'puzzle'))).toBe(true);
      expect(svg.querySelector('[data-soft-part="address"]')).not.toBeNull();
      expect(pointerTip(svg)).toEqual(mintCorner(svg));
      // The pointer is the last thing drawn.
      expect(svg.lastElementChild).toBe(part(svg, 'pointer'));
    });

    test('step 2: the menu hangs under the puzzle piece; Tab Keeper’s pin on mint with the pointer; the other extension’s pin in L3', async () => {
      const svg = await step(1);
      expect(before(part(svg, 'puzzle'), part(svg, 'menu'))).toBe(true);
      const menu = part(svg, 'menu');
      expect(menu).toContainElement(part(svg, 'mint'));
      expect(menu).toContainElement(part(svg, 'pin'));
      expect(menu).toContainElement(
        menu?.querySelector('[data-pin-app-name]') ?? null
      );
      expect(before(part(svg, 'mint'), part(svg, 'pin'))).toBe(true);
      expect(parts(svg, 'pin')).toHaveLength(1);
      const other = part(svg, 'other-pin');
      const fillOf = (el: Element | null) =>
        el?.querySelector('path')?.getAttribute('fill')?.toLowerCase();
      expect(fillOf(other)).toBe(LIGHT_THEME.LABEL_L3_COLOR.toLowerCase());
      expect(fillOf(part(svg, 'pin'))).toBe(
        LIGHT_THEME.TEXT_COLOR.toLowerCase()
      );
      expect(pointerTip(svg)).toEqual(mintCorner(svg));
    });

    test('step 3: Tab Keeper’s icon on mint before the puzzle piece, and no pointer', async () => {
      const svg = await step(2);
      expect(before(part(svg, 'mint'), part(svg, 'tab-keeper'))).toBe(true);
      expect(before(part(svg, 'tab-keeper'), part(svg, 'puzzle'))).toBe(true);
      expect(part(svg, 'pointer')).toBeNull();
      expect(parts(svg, 'mint')).toHaveLength(1);
    });

    test('no ring, no badge, no arrow under a step', async () => {
      await render();
      const dialog = openGuide();
      expect(dialog.querySelector('[data-ringed]')).toBeNull();
      expect(dialog.querySelector('[data-pin-step-pointer]')).toBeNull();
      expect(
        dialog.querySelector('foreignObject .material-symbols-outlined')
      ).toBeNull();
    });
  });

  // C5: step 2 draws the name Chrome's puzzle menu shows, on one line.
  describe('the name drawn beside the pin', () => {
    const drawnName = () => document.querySelector('[data-pin-app-name]');

    test('is the localized appName, cut with an ellipsis on one line', async () => {
      await render({ isOnToolbar: false }, { appName: 'Tab Keeper Pro' });
      expect(drawnName()?.textContent).toBe('Tab Keeper Pro');
      expect(drawnName()).toHaveStyle({
        'white-space': 'nowrap',
        'text-overflow': 'ellipsis',
        overflow: 'hidden',
      });
    });

    test.each([
      ['no chrome.i18n', undefined],
      ['an empty appName', { appName: '' }],
    ])('%s: falls back to "Tab Keeper"', async (_name, messages) => {
      await render({ isOnToolbar: false }, messages);
      expect(drawnName()?.textContent).toBe('Tab Keeper');
    });
  });
});
