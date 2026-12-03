import { afterEach, describe, expect, test, vi } from 'vitest';
import { liveItem, savedItem } from '../../redux/carriedItem';
import { setSearchInputText } from '../../redux/slices/globalStateSlice';
import { live } from '../fixtures/liveSnapshotFixture';
import { act, fireEvent, screen } from '@testing-library/react';

import { CarryLayer } from '../../components/home/CarryLayer';
import {
  carryCopies,
  currentCarry,
  endCarry,
  registerCarryReceiver,
  rerouteCarry,
  setCarryOpens,
  setCarryOwner,
  setCarryLandsSaved,
  startCarry,
  type CarryCard,
  type CarryReceiver,
} from '../../redux/carry';
import {
  addCurrTabToWindowInternal,
  saveToTabContainerInternal,
  selectTabContainer,
  type CarriedRef,
} from '../../redux/slices/tabContainerDataStateSlice';
import { undo } from '../../redux/slices/undoRedoSlice';
import {
  beginDragHold,
  endDragHold,
  isDragHeld,
  whenDragReleases,
} from '../../redux/dragHold';
import { setDragging } from '../../components/home/rightpane/rowDrag/dropRules';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { makeTestStore } from '../setup/makeStore';
import { s1, s2, tab } from '../fixtures/sessionMoveFixture';
import { carriedRef } from '../setup/carriedRef';
import { dragKindOf } from '../setup/carryKind';

// KAN-350: CarryLayer drives a carry outside every area that can take it: draws the D1 card, asks the receivers, and ends it on Esc, pointercancel or a refused release.

const TAB: CarriedRef = {
  kind: 'tab',
  tabGroupId: 'S1',
  windowId: 'w1',
  tabId: 't1',
};

afterEach(() => {
  endCarry('cancelled');
  endDragHold();
  document.documentElement.removeAttribute('data-dragging');
});

async function renderLayer() {
  return renderWithProviders(<CarryLayer />, {
    seedStore: (store) => {
      store.dispatch(saveToTabContainerInternal(s1()));
      store.dispatch(saveToTabContainerInternal(s2()));
      // A carry starts from the session on screen.
      store.dispatch(selectTabContainer('S1'));
    },
  });
}

// As the engine leaves things at the hand-off: held, kind published, carried.
function handOff(card: CarryCard, carried: CarriedRef = TAB, x = 300, y = 40) {
  setDragging(true, dragKindOf(carried));
  beginDragHold();
  act(() => startCarry(savedItem(carried), card, x, y));
}

type Store = ReturnType<typeof makeTestStore>['store'];

// As a spring-open leaves it: another session on screen, so a cancel is seen showing S1 again.
const showOther = (store: Store) =>
  act(() => {
    store.dispatch(selectTabContainer('S2'));
  });
// Every session field but the selection, which a cancel changes.
const sessionsOf = (store: Store) =>
  store
    .getState()
    .tabContainerDataState.tabGroups.map((g) => ({ ...g, isSelected: false }));

const card = () => document.querySelector<HTMLElement>('[data-carry-card]');
// The card's words, without an icon's ligature.
const cardName = () =>
  document.querySelector('[data-carry-card-name]')?.textContent;

describe('the card follows the pointer (D1 A)', () => {
  test('no carry, no card', async () => {
    await renderLayer();
    expect(card()).toBeNull();
  });

  test('a tab: its favicon and title, fixed at the pointer, never hit', async () => {
    await renderLayer();
    handOff({
      kind: 'tab',
      title: 'Nishiki Market guide',
      faviconUrl: 'https://f.test/i.png',
    });

    const el = card();
    expect(cardName()).toBe('Nishiki Market guide');
    expect(el?.querySelector('img')?.getAttribute('src')).toBe(
      'https://f.test/i.png'
    );
    // Portalled to the body, so no pane can clip it.
    expect(el?.parentElement).toBe(document.body);
    const style = el === null ? null : getComputedStyle(el);
    expect(style?.position).toBe('fixed');
    expect(style?.pointerEvents).toBe('none');
    expect(style?.width).toBe('230px');
  });

  test('a group: its colour and "Title · N Tabs"', async () => {
    await renderLayer();
    handOff({
      kind: 'group',
      title: 'Research',
      color: '#3B82F6',
      tabCount: 2,
    });

    expect(cardName()).toBe('Research · 2 Tabs');
    const dot = card()?.querySelector<HTMLElement>('[data-carry-card-dot]');
    expect(
      dot === null || dot === undefined
        ? null
        : getComputedStyle(dot).backgroundColor
    ).toBe('rgb(59, 130, 246)');
  });

  test('an unnamed group, with one tab', async () => {
    await renderLayer();
    handOff({ kind: 'group', title: '', color: '#3B82F6', tabCount: 1 });
    expect(cardName()).toBe('Unnamed group · 1 Tab');
  });

  // Named as its header names it (WindowEntryContainer): by its title.
  test('a titled window: "Title · N Tabs", the title as it is', async () => {
    await renderLayer();
    handOff({
      kind: 'window',
      title: 'Kyoto <trip> & more',
      number: 1,
      tabCount: 3,
    });
    expect(cardName()).toBe('Kyoto <trip> & more · 3 Tabs');
  });

  // KAN-394 D3: an untitled window is named "Window N", as its header is.
  test('an untitled window: "Window N · N Tabs"', async () => {
    await renderLayer();
    handOff({ kind: 'window', title: '', number: 2, tabCount: 1 });
    expect(cardName()).toBe('Window 2 · 1 Tab');
  });

  test('it moves with the pointer', async () => {
    await renderLayer();
    handOff({ kind: 'tab', title: 'T', faviconUrl: '' }, TAB, 300, 40);
    const before = card()?.style.transform;

    fireEvent.pointerMove(window, { clientX: 350, clientY: 90 });

    expect(currentCarry()?.x).toBe(350);
    expect(currentCarry()?.y).toBe(90);
    expect(card()?.style.transform).not.toBe(before);
    // Just below and right of the pointer, as the mock draws it (8px, 4px).
    expect(card()?.style.transform).toBe('translate(358px, 94px)');
  });
});

const TAB_CARD: CarryCard = { kind: 'tab', title: 't1', faviconUrl: '' };

describe('Esc and the popup (KAN-403)', () => {
  const escape = () =>
    new KeyboardEvent('keydown', {
      key: 'Escape',
      bubbles: true,
      cancelable: true,
    });

  test('the Esc that cancels a carry is prevented, so the popup stays open', async () => {
    await renderLayer();
    handOff(TAB_CARD);
    const event = escape();

    act(() => {
      window.dispatchEvent(event);
    });

    expect(currentCarry()).toBeNull();
    expect(event.defaultPrevented).toBe(true);
  });

  test('an Esc with no carry is left alone, so the popup closes', async () => {
    await renderLayer();
    const event = escape();

    act(() => {
      window.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(false);
  });
});

describe('Esc, a release over nothing and pointercancel end the carry, and nothing moves', () => {
  test.each([
    ['Esc', () => fireEvent.keyDown(window, { key: 'Escape' })],
    [
      'a release over nothing',
      () => fireEvent.pointerUp(window, { clientX: 300, clientY: 40 }),
    ],
    ['pointercancel', () => fireEvent.pointerCancel(window)],
  ])('%s', async (_how, end) => {
    const { store } = await renderLayer();
    handOff(TAB_CARD);
    showOther(store);
    const held = vi.fn();
    whenDragReleases(held);
    const before = sessionsOf(store);

    act(end);

    expect(currentCarry()).toBeNull();
    expect(card()).toBeNull();
    // endDragHold ran: the held change applied, the kind unpublished.
    expect(isDragHeld()).toBe(false);
    expect(held).toHaveBeenCalledTimes(1);
    expect(document.documentElement.hasAttribute('data-dragging')).toBe(false);
    expect(sessionsOf(store)).toEqual(before);
    // Cancelled, so the source is shown again (KAN-406).
    expect(store.getState().tabContainerDataState.selectedTabGroupId).toBe(
      'S1'
    );
  });
});

describe('receivers (Ruling 2)', () => {
  // Hit on x < 100, the way a session list to the left would be.
  const fake = (take: boolean) => {
    const calls: string[] = [];
    const r: CarryReceiver = {
      hit: (x) => x < 100,
      hover: (x, y) => calls.push(`hover ${x},${y}`),
      leave: () => calls.push('leave'),
      take: () => {
        calls.push('take');
        return take;
      },
    };
    return { r, calls };
  };

  test('the receiver hit hears hovers, and leave when the pointer goes', async () => {
    await renderLayer();
    const { r, calls } = fake(true);
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);

    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });
    fireEvent.pointerMove(window, { clientX: 60, clientY: 20 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 20 });

    expect(calls).toEqual(['hover 50,10', 'hover 60,20', 'leave']);
    off();
  });

  test('a reroute routes the resting pointer', async () => {
    await renderLayer();
    let hit = false;
    const { r, calls } = fake(true);
    const off = registerCarryReceiver({ ...r, hit: () => hit });
    handOff(TAB_CARD, TAB, 50, 50);
    hit = true;
    // CONTROL: the pointer did not move, so nothing routed it.
    expect(calls).toEqual([]);

    act(() => rerouteCarry());

    expect(calls).toEqual(['hover 50,50']);
    off();
  });

  test('the first receiver hit, in registration order, owns the pointer', async () => {
    await renderLayer();
    const first = fake(true);
    const second = fake(true);
    const offs = [first.r, second.r].map(registerCarryReceiver);
    handOff(TAB_CARD);

    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });

    expect(first.calls).toEqual(['hover 50,10']);
    expect(second.calls).toEqual([]);
    offs.forEach((off) => off());
  });

  test('a release it takes: take, then leave, and the carry ends', async () => {
    await renderLayer();
    const { r, calls } = fake(true);
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);

    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });
    act(() => {
      fireEvent.pointerUp(window, { clientX: 50, clientY: 10 });
    });

    expect(calls).toEqual(['hover 50,10', 'hover 50,10', 'take', 'leave']);
    expect(currentCarry()).toBeNull();
    expect(isDragHeld()).toBe(false);
    off();
  });

  test('a release it refuses is cancelled', async () => {
    const { store } = await renderLayer();
    const { r, calls } = fake(false);
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);
    showOther(store);
    const before = sessionsOf(store);

    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });
    act(() => {
      fireEvent.pointerUp(window, { clientX: 50, clientY: 10 });
    });

    expect(calls).toContain('take');
    expect(currentCarry()).toBeNull();
    expect(isDragHeld()).toBe(false);
    expect(sessionsOf(store)).toEqual(before);
    expect(store.getState().tabContainerDataState.selectedTabGroupId).toBe(
      'S1'
    );
    off();
  });

  test('a release over no receiver asks none to take it', async () => {
    await renderLayer();
    const { r, calls } = fake(true);
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);

    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });
    act(() => {
      fireEvent.pointerUp(window, { clientX: 300, clientY: 10 });
    });

    expect(calls).not.toContain('take');
    expect(currentCarry()).toBeNull();
    off();
  });

  test('a receiver that throws in take still ends the carry', async () => {
    await renderLayer();
    const r: CarryReceiver = {
      hit: () => true,
      hover: () => {},
      leave: () => {},
      take: () => {
        throw new Error('receiver failed');
      },
    };
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);
    // jsdom reports a listener's throw as a window `error` event.
    const reported: unknown[] = [];
    const onError = (e: ErrorEvent) => {
      reported.push(e.error);
      e.preventDefault();
    };
    window.addEventListener('error', onError);
    try {
      act(() => {
        fireEvent.pointerUp(window, { clientX: 50, clientY: 10 });
      });
    } finally {
      window.removeEventListener('error', onError);
    }

    expect(reported).toHaveLength(1);
    expect(currentCarry()).toBeNull();
    expect(isDragHeld()).toBe(false);
    // KAN-394: the save row is back.
    expect(document.documentElement.hasAttribute('data-carrying')).toBe(false);
    off();
  });

  test('once an area owns the carry, the layer asks no receiver', async () => {
    await renderLayer();
    const { r, calls } = fake(true);
    const off = registerCarryReceiver(r);
    handOff(TAB_CARD);
    fireEvent.pointerMove(window, { clientX: 50, clientY: 10 });

    // As an adopting area will (Task 5).
    act(() => setCarryOwner('area'));
    fireEvent.pointerMove(window, { clientX: 60, clientY: 10 });
    fireEvent.pointerUp(window, { clientX: 60, clientY: 10 });

    expect(calls).toEqual(['hover 50,10', 'leave']);
    // The area's release is the area's: the carry is still on here.
    expect(currentCarry()?.owner).toBe('area');
    off();
  });
});

describe('the click Chrome synthesizes after the release', () => {
  const Clickable = ({ onClick }: { onClick: () => void }) => (
    <button type="button" onClick={onClick}>
      Row under the pointer
    </button>
  );

  async function renderWithRow() {
    const clicked = vi.fn();
    const result = await renderWithProviders(
      <>
        <CarryLayer />
        <Clickable onClick={clicked} />
      </>,
      // The carried tab has to exist, or the layer ends the carry at once.
      { seedStore: (store) => store.dispatch(saveToTabContainerInternal(s1())) }
    );
    return { ...result, clicked };
  }

  test('is swallowed once, and the next real click is not', async () => {
    const { clicked } = await renderWithRow();
    const row = screen.getByRole('button', { name: 'Row under the pointer' });
    handOff(TAB_CARD);

    act(() => {
      fireEvent.pointerUp(row, { clientX: 300, clientY: 40 });
    });
    fireEvent.click(row);
    expect(clicked).not.toHaveBeenCalled();

    // The user's own click starts with a press of its own.
    fireEvent.pointerDown(row, { button: 0 });
    fireEvent.pointerUp(row, { button: 0 });
    fireEvent.click(row);
    expect(clicked).toHaveBeenCalledTimes(1);
  });

  // KAN-177's case. Chrome dispatches no click for a release whose row moved
  // inside the pointerup, so a suppression judged by the clock alone ate the
  // user's next click instead -- very often Undo. The next press disarms it.
  test('a release with no click of its own does not eat the next press’s click', async () => {
    const { clicked } = await renderWithRow();
    const row = screen.getByRole('button', { name: 'Row under the pointer' });
    handOff(TAB_CARD);

    act(() => {
      fireEvent.pointerUp(window, { clientX: 300, clientY: 40 });
    });
    // No synthesized click. The user's own, well inside 400ms:
    fireEvent.pointerDown(row, { button: 0 });
    fireEvent.pointerUp(row, { button: 0 });
    fireEvent.click(row);

    expect(clicked).toHaveBeenCalledTimes(1);
  });

  test('after Esc, the click that follows the later release is swallowed too', async () => {
    const { clicked } = await renderWithRow();
    const row = screen.getByRole('button', { name: 'Row under the pointer' });
    handOff(TAB_CARD);

    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' });
    });
    expect(currentCarry()).toBeNull();
    // The press is still down; its release comes MUCH later (KAN-335: 800ms
    // measured), then its click. A 400ms window started at the Esc would be
    // long over.
    const later = performance.now() + 800;
    vi.spyOn(performance, 'now').mockReturnValue(later);
    fireEvent.pointerUp(row, { clientX: 300, clientY: 40 });
    fireEvent.click(row);

    expect(clicked).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  // The same rule as Esc: a carry ended by its item vanishing (⌘Z, here)
  // ends with the press still down, and that press's click comes later.
  test('after the carried item is removed, the click that follows the later release is swallowed', async () => {
    const { clicked, store } = await renderWithRow();
    const row = screen.getByRole('button', { name: 'Row under the pointer' });
    act(() => {
      store.dispatch(
        addCurrTabToWindowInternal({
          tabGroupId: 'S1',
          windowId: 'w2',
          tabData: tab('t9'),
        })
      );
    });
    handOff(
      { kind: 'tab', title: 't9', faviconUrl: '' },
      { kind: 'tab', tabGroupId: 'S1', windowId: 'w2', tabId: 't9' }
    );

    act(() => {
      store.dispatch(undo());
    });
    expect(currentCarry()).toBeNull();
    const later = performance.now() + 800;
    vi.spyOn(performance, 'now').mockReturnValue(later);
    fireEvent.pointerUp(row, { clientX: 300, clientY: 40 });
    fireEvent.click(row);

    expect(clicked).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  test('CONTROL: with no carry, a click reaches the row', async () => {
    const { clicked } = await renderWithRow();
    const row = screen.getByRole('button', { name: 'Row under the pointer' });
    fireEvent.pointerDown(row, { button: 0 });
    fireEvent.pointerUp(row, { button: 0 });
    fireEvent.click(row);
    expect(clicked).toHaveBeenCalledTimes(1);
  });
});

describe('a change on this page that removes the carried item ends the carry', () => {
  test('⌘Z takes back the tab being carried', async () => {
    const { store } = await renderLayer();
    act(() => {
      store.dispatch(
        addCurrTabToWindowInternal({
          tabGroupId: 'S1',
          windowId: 'w2',
          tabData: tab('t9'),
        })
      );
    });
    const carried: CarriedRef = {
      kind: 'tab',
      tabGroupId: 'S1',
      windowId: 'w2',
      tabId: 't9',
    };
    handOff({ kind: 'tab', title: 't9', faviconUrl: '' }, carried);
    const held = vi.fn();
    whenDragReleases(held);

    act(() => {
      store.dispatch(undo());
    });

    expect(currentCarry()).toBeNull();
    expect(isDragHeld()).toBe(false);
    expect(held).toHaveBeenCalledTimes(1);
  });

  test('CONTROL: a change that leaves it there keeps the carry', async () => {
    const { store } = await renderLayer();
    handOff(TAB_CARD);

    act(() => {
      store.dispatch(
        addCurrTabToWindowInternal({
          tabGroupId: 'S1',
          windowId: 'w2',
          tabData: tab('t9'),
        })
      );
    });

    expect(carriedRef()).toEqual(TAB);
  });
});

describe('a live carry (KAN-280 Part F)', () => {
  const LIVE_ITEM = () =>
    liveItem({
      pick: { kind: 'tab', windowId: 'live-w', tabId: 'l1' },
      window: live(),
      chromeWindowId: 7,
    });
  const LIVE_CARD: CarryCard = {
    kind: 'tab',
    title: 'Live l1',
    faviconUrl: '',
  };
  const badge = () =>
    document.querySelector('[data-carry-card] [data-carry-card-badge]');

  // KAN-1005 (his rule): the + says letting go here saves it, so only then.
  test("its card wears the + only while letting go would save it; a saved carry's never by that (D1 A)", async () => {
    await renderLayer();
    act(() => startCarry(LIVE_ITEM(), LIVE_CARD, 10, 10));
    expect(badge()).toBeNull();
    act(() => setCarryLandsSaved(true));
    expect(badge()?.textContent).toBe('add');
    act(() => setCarryLandsSaved(false));
    expect(badge()).toBeNull();
    act(() => endCarry('cancelled'));
    act(() => startCarry(savedItem(TAB), LIVE_CARD, 10, 10));
    act(() => setCarryLandsSaved(true));
    expect(card()).not.toBeNull();
    expect(badge()).toBeNull();
  });

  // KAN-486. A1: two rows, one name each.
  test('the card shows both names, in strip order', async () => {
    await renderLayer();
    act(() =>
      startCarry(
        LIVE_ITEM(),
        {
          kind: 'pair',
          first: { title: 'Left page', faviconUrl: '' },
          second: { title: 'Right page', faviconUrl: '' },
        },
        10,
        10
      )
    );
    const names = [...document.querySelectorAll('[data-carry-card-name]')].map(
      (name) => name.textContent
    );
    expect(names).toEqual(['Left page', 'Right page']);
  });

  // KAN-815. A saved carry's + says letting go here opens a copy in Chrome.
  test("a saved carry's card wears it only while letting go would open something", async () => {
    await renderLayer();
    act(() => startCarry(savedItem(TAB), LIVE_CARD, 10, 10));
    expect(badge()).toBeNull();
    act(() => setCarryOpens(true));
    expect(badge()?.textContent).toBe('add');
    act(() => setCarryOpens(false));
    expect(badge()).toBeNull();
  });

  test("a live carry's + follows whether it would be saved, not the opens marker", async () => {
    await renderLayer();
    act(() => startCarry(LIVE_ITEM(), LIVE_CARD, 10, 10));
    act(() => setCarryOpens(true));
    expect(badge()).toBeNull();
  });

  test('a hand-off between the layer and a list clears it: the new owner says again', async () => {
    await renderLayer();
    act(() => startCarry(LIVE_ITEM(), LIVE_CARD, 10, 10));
    act(() => setCarryLandsSaved(true));
    act(() => setCarryOwner('area'));
    expect(badge()).toBeNull();
  });

  test('cancelled, it re-selects nothing (P3)', async () => {
    const { store } = await renderLayer();
    showOther(store);
    act(() => startCarry(LIVE_ITEM(), LIVE_CARD, 10, 10));
    act(() => endCarry('cancelled'));
    expect(store.getState().tabContainerDataState.selectedTabGroupId).toBe(
      'S2'
    );
  });

  // KAN-610 (reverses D5 A): under the saved search nothing is carried into the saved side, a live carry included.
  test('a live carry is cancelled when the saved search starts, as a saved one is', async () => {
    const { store } = await renderLayer();
    const item = LIVE_ITEM();
    act(() => startCarry(item, LIVE_CARD, 10, 10));
    expect(currentCarry()?.item).toBe(item);
    act(() => {
      store.dispatch(setSearchInputText('t'));
    });
    expect(currentCarry()).toBeNull();
  });
});

// KAN-1062. Option on a Mac, Ctrl elsewhere: a saved carry over another session copies, and wears the + then.
describe('the copy key', () => {
  const badge = () =>
    document.querySelector('[data-carry-card] [data-carry-card-badge]');
  const CARD: CarryCard = { kind: 'tab', title: 't1', faviconUrl: '' };
  const key = (type: 'keyDown' | 'keyUp', init: KeyboardEventInit) =>
    act(() => {
      fireEvent[type](window, init);
    });

  test('held with a saved carry over the saved side, the card wears the +; let go, it goes', async () => {
    await renderLayer();
    handOff(CARD);
    act(() => setCarryLandsSaved(true));
    expect(badge()).toBeNull();
    key('keyDown', { key: 'Control', ctrlKey: true });
    expect(carryCopies()).toBe(true);
    expect(badge()?.textContent).toBe('add');
    key('keyUp', { key: 'Control', ctrlKey: false });
    expect(carryCopies()).toBe(false);
    expect(badge()).toBeNull();
  });

  test('held over nothing that lands it, no +', async () => {
    await renderLayer();
    handOff(CARD);
    key('keyDown', { key: 'Control', ctrlKey: true });
    expect(carryCopies()).toBe(true);
    expect(badge()).toBeNull();
  });

  test('a pointer event says it too: a key pressed before the window had focus counts', async () => {
    await renderLayer();
    handOff(CARD);
    act(() => setCarryLandsSaved(true));
    act(() => {
      fireEvent.pointerMove(window, {
        clientX: 20,
        clientY: 20,
        ctrlKey: true,
      });
    });
    expect(badge()?.textContent).toBe('add');
    act(() => {
      window.dispatchEvent(new Event('blur'));
    });
    expect(badge()).toBeNull();
  });

  test('on a Mac it is Option, and Ctrl does nothing', async () => {
    await renderWithProviders(<CarryLayer />, {
      seed: { platformOs: 'mac' },
      seedStore: (store) => {
        store.dispatch(saveToTabContainerInternal(s1()));
        store.dispatch(selectTabContainer('S1'));
      },
    });
    // The platform answers after the first render.
    await act(async () => {});
    handOff(CARD);
    act(() => setCarryLandsSaved(true));
    key('keyDown', { key: 'Control', ctrlKey: true });
    expect(badge()).toBeNull();
    key('keyDown', { key: 'Alt', altKey: true });
    expect(badge()?.textContent).toBe('add');
  });

  test('a window a list drives wears it with nothing lit: the window list always lands it', async () => {
    await renderLayer();
    handOff(
      { kind: 'window', title: '', number: 2, tabCount: 1 },
      {
        kind: 'window',
        tabGroupId: 'S1',
        windowId: 'w2',
      }
    );
    key('keyDown', { key: 'Control', ctrlKey: true });
    act(() => setCarryOwner('area'));
    expect(badge()?.textContent).toBe('add');
  });
});
