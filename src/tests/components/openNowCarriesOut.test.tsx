import { createRef } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, screen } from '@testing-library/react';

// Spied, not replaced: the real moves run against the fake.
vi.mock('../../utils/functions/openNowMoves', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('../../utils/functions/openNowMoves')>();
  return {
    ...actual,
    moveOpenTab: vi.fn(actual.moveOpenTab),
    moveOpenGroup: vi.fn(actual.moveOpenGroup),
  };
});

import OpenNowPane from '../../components/home/opennow/OpenNowPane';
import { CarryLayer } from '../../components/home/CarryLayer';
import {
  setHasTabGroupsPermission,
  setSearchInputText,
} from '../../redux/slices/globalStateSlice';
import {
  carryEndedAs,
  carryReceiverAt,
  currentCarry,
  endCarry,
  startCarry,
  setCarryLandsSaved,
} from '../../redux/carry';
import { liveItem } from '../../redux/carriedItem';
import { live } from '../fixtures/liveSnapshotFixture';
import { endDragHold } from '../../redux/dragHold';
import { placedWindowOf } from '../../redux/livePlacement';
import type { OpenWindow } from '../../utils/functions/openNow';
import { moveOpenGroup, moveOpenTab } from '../../utils/functions/openNowMoves';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { ChromeSeed } from '../setup/chrome.fake';
import { standInSessionList } from '../setup/standInSessionList';
import {
  ROW,
  box,
  find,
  layOut,
  snapshot,
  tabRow,
  url,
} from '../setup/openNowDragHarness';

// KAN-280 Part F. Open now as a carry source (spec O12c): a tab, a group and a window hand off; nothing over Open now
// takes the card (N4 A); the live tab is untouched. jsdom: rows laid out by layOut (x 0..300), the session list stood in
// left of x 0, and the pane's scroller given its box so "beside the pane" (P1) is measured against something.

const ON_LIST = -50;

// W1 [11 A*, G50(12 G1, 13 G2)], W2 [21 C*, 22 D]
const groupSeed = (): ChromeSeed => ({
  windows: [
    {
      id: 1,
      tabs: [
        { id: 11, url: url('a'), title: 'A', active: true },
        { id: 12, url: url('g1'), title: 'G1', groupId: 50 },
        { id: 13, url: url('g2'), title: 'G2', groupId: 50 },
      ],
    },
    {
      id: 2,
      tabs: [
        { id: 21, url: url('c'), title: 'C', active: true },
        { id: 22, url: url('d'), title: 'D' },
      ],
    },
  ],
  tabGroups: [{ id: 50, title: 'Research', color: 'blue', windowId: 1 }],
});

const pane = (windows: OpenWindow[] | null) => (
  <>
    <OpenNowPane
      windows={windows}
      titleActions={[]}
      headingId="open-now-heading"
      searchText=""
      onSearchTextChange={() => undefined}
      searchInputRef={createRef<HTMLInputElement>()}
    />
    <CarryLayer />
  </>
);

async function renderPane(seed: ChromeSeed) {
  const result = await renderWithProviders(pane(null), {
    seed,
    seedStore: (store) => store.dispatch(setHasTabGroupsPermission(true)),
  });
  const windows = await snapshot(true);
  result.rerender(pane(windows));
  await screen.findAllByRole('button', { name: /^Switch to tab: / });
  find('[data-open-now-scroller]').getBoundingClientRect = () => box(0, 2000);
  return { ...result, windows, top: layOut(windows) };
}

let unregisterList = () => {};
beforeEach(() => {
  vi.mocked(moveOpenTab).mockClear();
  vi.mocked(moveOpenGroup).mockClear();
  unregisterList = standInSessionList({
    left: -400,
    right: 0,
    top: 0,
    bottom: 2000,
  }).unregister;
});

afterEach(() => {
  unregisterList();
  act(() => endCarry('cancelled'));
  endDragHold();
  cleanup();
  document.documentElement.removeAttribute('data-dragging');
});

const press = (el: HTMLElement, y: number, x = 10) =>
  fireEvent.pointerDown(el, { clientX: x, clientY: y, button: 0 });
const moveTo = (x: number, y: number) =>
  fireEvent.pointerMove(document, { clientX: x, clientY: y });
const handle = (windowId: number) =>
  find(`[data-open-window-id="${windowId}"] [data-open-window-drag-handle]`);

describe('Open now hands its rows to the carry (KAN-280 Part F)', () => {
  // KAN-611: shown by its card from pick-up, as a saved list's drag is (KAN-354); the row waits invisible in its room.
  test('a tab is shown by its card from pick-up, then carried as a live copy from beside it, its row back in place', async () => {
    const { top } = await renderPane(groupSeed());
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y);
    moveTo(10, y + 8);
    expect(tabRow(22).hasAttribute('data-drag-held')).toBe(true);
    expect(tabRow(22).hasAttribute('data-held-as-card')).toBe(true);
    expect(currentCarry()).toBeNull();
    moveTo(ON_LIST, y + 8);
    const carry = currentCarry();
    if (carry === null || carry.item.source !== 'live') {
      throw new Error('no live carry');
    }
    expect(carry.item.live.chromeWindowId).toBe(2);
    expect(carry.card).toMatchObject({ kind: 'tab', title: 'D' });
    expect(tabRow(22).hasAttribute('data-drag-held')).toBe(false);
    expect(tabRow(22).hasAttribute('data-held-as-card')).toBe(false);
    expect(moveOpenTab).not.toHaveBeenCalled();
  });

  test('a group title row hands its group', async () => {
    const { top } = await renderPane(groupSeed());
    const y = (top.get('group:50') ?? 0) + ROW / 2;
    press(find('[data-fixed-row-id="50"]'), y);
    moveTo(10, y + 8);
    moveTo(ON_LIST, y + 8);
    expect(currentCarry()?.card).toMatchObject({
      kind: 'group',
      title: 'Research',
      tabCount: 2,
    });
    expect(moveOpenGroup).not.toHaveBeenCalled();
  });

  test('a window row is a carry from its first 5px; the chevron never starts one (D3 A)', async () => {
    const { top } = await renderPane(groupSeed());
    const y = (top.get('window:2') ?? 0) + ROW / 2;
    const chevron = screen.getByRole('button', { name: /^Collapse: Window 2/ });
    press(chevron, y);
    moveTo(10, y + 8);
    expect(currentCarry()).toBeNull();
    fireEvent.pointerUp(document, { clientX: 10, clientY: y + 8 });
    press(handle(2), y);
    moveTo(10, y + 6);
    expect(currentCarry()?.card).toEqual({
      kind: 'window',
      title: '',
      number: 2,
      tabCount: 2,
    });
    expect(document.querySelector('[data-drag-held]')).toBeNull();
  });

  test('a click on the window row with no movement still goes to the window (O15)', async () => {
    const { top } = await renderPane(groupSeed());
    const focus = vi.spyOn(chrome.windows, 'update');
    const y = (top.get('window:2') ?? 0) + ROW / 2;
    press(handle(2), y);
    fireEvent.pointerUp(document, { clientX: 10, clientY: y });
    fireEvent.click(
      screen.getByRole('button', { name: 'Go to window: Window 2' })
    );
    expect(focus).toHaveBeenCalledWith(2, { focused: true });
  });

  test('carried back over Open now and let go, the carry is cancelled and nothing moves (N4 A)', async () => {
    const { top, store } = await renderPane(groupSeed());
    const before = store.getState().tabContainerDataState;
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y);
    moveTo(10, y + 8);
    moveTo(ON_LIST, y + 8);
    const item = currentCarry()?.item;
    if (item === undefined) throw new Error('no carry');
    moveTo(10, y);
    fireEvent.pointerUp(document, { clientX: 10, clientY: y });
    expect(currentCarry()).toBeNull();
    expect(carryEndedAs(item)).toBe('cancelled');
    expect(moveOpenTab).not.toHaveBeenCalled();
    expect(store.getState().tabContainerDataState).toBe(before);
  });

  // Review Focus 3.
  test('the live tab closing mid-carry changes nothing', async () => {
    const { top, rerender } = await renderPane(groupSeed());
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y);
    moveTo(10, y + 8);
    moveTo(ON_LIST, y + 8);
    const item = currentCarry()?.item;
    if (item === undefined || item.source !== 'live') {
      throw new Error('no live carry');
    }
    const urls = item.live.window.tabs.map((t) => t.url);
    await act(async () => {
      await chrome.tabs.remove(22);
    });
    // The pane re-drawn from Chrome's next read, which no longer lists the tab.
    const next = await snapshot(true);
    expect(next.flatMap((w) => w.tabs.map((t) => t.id))).not.toContain(22);
    rerender(pane(next));
    expect(currentCarry()?.item).toBe(item);
    expect(item.live.window.tabs.map((t) => t.url)).toEqual(urls);
    expect(urls).toContain(url('d'));
  });

  // P6. Open now's list is not re-read on a bounds change, so the carry reads the window's place itself.
  test("a window carry reads its window's place from Chrome when it starts", async () => {
    const { top, windows } = await renderPane(groupSeed());
    const listed = windows.find((w) => w.id === 2)?.bounds;
    await chrome.windows.update(2, {
      left: 333,
      top: 44,
      width: 555,
      height: 466,
    });
    const y = (top.get('window:2') ?? 0) + ROW / 2;
    press(handle(2), y);
    moveTo(10, y + 6);
    const item = currentCarry()?.item;
    if (item === undefined || item.source !== 'live') {
      throw new Error('no live carry');
    }
    expect(item.live.window.windowOffsetLeft).toBe(listed?.left ?? 0);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(placedWindowOf(item.live)).toMatchObject({
      windowOffsetLeft: 333,
      windowOffsetTop: 44,
      windowWidth: 555,
      windowHeight: 466,
    });
  });

  // N4 A on the real page: a saved detail that adopted the carry hands it back here (receiverAt), and a release cancels.
  test('Open now receives a live carry, and takes nothing (N4 A)', async () => {
    const { container } = await renderPane(groupSeed());
    const root = container.querySelector<HTMLElement>('[role="region"]');
    if (root === null) throw new Error('no Open now region');
    root.getBoundingClientRect = () => box(0, 2000);
    // No carry: an in-pane drag is never handed off here.
    expect(carryReceiverAt(10, 50)).toBeNull();
    // A saved carry over Open now opens a copy (KAN-815): openNowCarryIn.test.tsx.
    act(() =>
      startCarry(
        liveItem({
          pick: { kind: 'tab', windowId: 'live-w', tabId: 'l1' },
          window: live(),
          chromeWindowId: 7,
        }),
        { kind: 'tab', title: 'l1', faviconUrl: '' },
        10,
        50
      )
    );
    const here = carryReceiverAt(10, 50);
    expect(here).not.toBeNull();
    expect(here?.take()).toBe(false);
    // Outside its box, nothing.
    expect(carryReceiverAt(400, 50)).toBeNull();
  });

  // A source comment once landed inside the windows list's row as JSX text, drawn above every window.
  test('the window row wrapper holds the window block and nothing else', async () => {
    await renderPane(groupSeed());
    const wrapper = find('[data-drag-row-id="1"]');
    const text = [...wrapper.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent ?? '')
      .join('')
      .trim();
    expect(text).toBe('');
    expect(wrapper.firstElementChild?.hasAttribute('data-open-window-id')).toBe(
      true
    );
  });

  // Review Important 1. A drawer sent away answers nothing, even to a hit measured before it went.
  test('its receiver answers nothing once its drawer is away, read when asked', async () => {
    const { container } = await renderPane(groupSeed());
    const root = container.querySelector<HTMLElement>('[role="region"]');
    if (root === null || root.parentElement === null) {
      throw new Error('no Open now region');
    }
    root.getBoundingClientRect = () => box(0, 2000);
    act(() =>
      startCarry(
        liveItem({
          pick: { kind: 'tab', windowId: 'live-w', tabId: 'l1' },
          window: live(),
          chromeWindowId: 7,
        }),
        { kind: 'tab', title: 'l1', faviconUrl: '' },
        10,
        50
      )
    );
    const here = carryReceiverAt(10, 50);
    const measured = here?.measureHit?.();
    expect(measured?.(10, 50)).toBe(true);
    root.parentElement.setAttribute('data-carry-away', '');
    expect(measured?.(10, 50)).toBe(false);
    expect(carryReceiverAt(10, 50)).toBeNull();
  });

  // KAN-610: while the saved search is active, Open now hands nothing to the saved side.
  test('under the saved search a tab is not carried out beside the pane, and a window does not pick up', async () => {
    const { top, store } = await renderPane(groupSeed());
    act(() => {
      store.dispatch(setSearchInputText('test'));
    });
    const saved = store.getState().tabContainerDataState;
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y);
    moveTo(10, y + 8);
    moveTo(ON_LIST, y + 8);
    expect(currentCarry()).toBeNull();
    // Still Open now's own drag, as before Part F.
    expect(tabRow(22).hasAttribute('data-drag-held')).toBe(true);
    fireEvent.pointerUp(document, { clientX: 10, clientY: y });

    const wy = (top.get('window:2') ?? 0) + ROW / 2;
    press(handle(2), wy);
    moveTo(10, wy + 8);
    expect(currentCarry()).toBeNull();
    expect(document.querySelector('[data-drag-held]')).toBeNull();
    fireEvent.pointerUp(document, { clientX: 10, clientY: wy + 8 });
    expect(store.getState().tabContainerDataState).toBe(saved);
  });

  // Justine's pick A (2026-10-15): back over Open now the card dims and loses its +; a release there cancels (N4 A).
  // The card itself stays opaque: see-through, the rows behind showed through it like a glitch (his 02:09 capture).
  // KAN-1005: outside it, the + shows only where letting go saves it.
  test('back over Open now the card dims and loses its +; outside it the name is whole, and the + only where it saves', async () => {
    const { top } = await renderPane(groupSeed());
    const region = document.querySelector<HTMLElement>('[role="region"]');
    if (region === null) throw new Error('no Open now region');
    region.getBoundingClientRect = () => box(0, 2000);
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y);
    moveTo(10, y + 8);
    moveTo(ON_LIST, y + 8);
    const card = find('[data-carry-card]');
    const name = find('[data-carry-card] [data-carry-card-name]');
    // Shown, not just present: over Open now its CSS hides it.
    const badgeShown = () => {
      const badge = document.querySelector('[data-carry-card-badge]');
      return badge !== null && getComputedStyle(badge).display !== 'none';
    };
    expect(getComputedStyle(card).opacity).toBe('1');
    expect(getComputedStyle(name).opacity).toBe('1');
    // Nothing on the saved side takes it here.
    expect(badgeShown()).toBe(false);
    // A saved-side target that would save it says so.
    act(() => setCarryLandsSaved(true));
    expect(badgeShown()).toBe(true);

    moveTo(10, y + 8);
    expect(getComputedStyle(card).opacity).toBe('1');
    expect(getComputedStyle(name).opacity).toBe('0.45');
    expect(badgeShown()).toBe(false);

    moveTo(ON_LIST, y + 8);
    expect(getComputedStyle(name).opacity).toBe('1');

    moveTo(10, y + 8);
    fireEvent.pointerUp(document, { clientX: 10, clientY: y + 8 });
    expect(currentCarry()).toBeNull();
    expect(
      document.documentElement.hasAttribute('data-carry-over-open-now')
    ).toBe(false);
  });

  // Justine, 02:16: one boundary for out and back. The hand-off is at Open now's own edge, the same box its receiver
  // dims the card in; its list's margin inside Open now is still Open now's drag.
  test("in Open now's margin, outside its list, the drag is still Open now's; past Open now's edge it is a copy", async () => {
    const { top } = await renderPane(groupSeed());
    const region = document.querySelector<HTMLElement>('[role="region"]');
    if (region === null) throw new Error('no Open now region');
    // Open now x 0..300; its list inset to x 20..280.
    region.getBoundingClientRect = () => box(0, 2000);
    // As measured on the real build: Open now x 836, its list x 845. Inline, so the engine finds the list as jsdom
    // would not from emotion's class alone.
    const scroller = find('[data-open-now-scroller]');
    scroller.style.overflowY = 'auto';
    scroller.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 20, y: 0, width: 260, height: 2000 });
    const y = (top.get('22') ?? 0) + ROW / 2;
    press(tabRow(22), y, 40);
    moveTo(40, y + 8);
    moveTo(10, y + 8);
    expect(currentCarry()).toBeNull();
    expect(tabRow(22).hasAttribute('data-drag-held')).toBe(true);
    expect(
      document.documentElement.hasAttribute('data-carry-over-open-now')
    ).toBe(false);
    moveTo(ON_LIST, y + 8);
    expect(currentCarry()?.item.source).toBe('live');
  });
});
