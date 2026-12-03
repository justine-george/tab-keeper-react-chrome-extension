import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/functions/external', () => ({
  loadFromFirestore: vi.fn(async () => undefined),
  saveToFirestore: vi.fn(async () => undefined),
}));

import { makeTestStore } from '../setup/makeStore';
import {
  replaceState,
  type CarriedRef,
  type TabMasterContainer,
} from '../../redux/slices/tabContainerDataStateSlice';
import { setIsNotDirty } from '../../redux/slices/globalStateSlice';
import { resetHistory, undo } from '../../redux/slices/undoRedoSlice';
import { endDragHold } from '../../redux/dragHold';
import {
  carryCopies,
  endCarry,
  noteCarryOverOpenNow,
  noteCarrySourceShown,
  setCarryOwner,
  setCopyKeyHeld,
  startCarry,
} from '../../redux/carry';
import { liveItem, savedItem } from '../../redux/carriedItem';
import { live } from '../fixtures/liveSnapshotFixture';
import {
  carryToNewSession,
  carryToSessionRow,
  carryToSpot,
  carryWindowTo,
} from '../../redux/commitCarry';
import {
  T0,
  container,
  sessionIn,
  tabIds,
  windowIn,
} from '../fixtures/sessionMoveFixture';

// KAN-1062. A saved carry let go with Option/Ctrl held copies: its source keeps the item. A .tsx file so it runs under jsdom (a carry marks the document).

const TAB: CarriedRef = {
  kind: 'tab',
  tabGroupId: 'S1',
  windowId: 'w1',
  tabId: 't1',
};
const GROUP: CarriedRef = {
  kind: 'group',
  tabGroupId: 'S1',
  windowId: 'w1',
  groupId: 'g1',
};
const WINDOW: CarriedRef = { kind: 'window', tabGroupId: 'S1', windowId: 'w2' };
const CARD = { kind: 'tab', title: 't1', faviconUrl: '' } as const;

const ready = () => {
  localStorage.clear();
  const { store } = makeTestStore();
  store.dispatch(replaceState(container()));
  store.dispatch(
    resetHistory({
      tabContainerDataState: store.getState().tabContainerDataState,
    })
  );
  store.dispatch(setIsNotDirty());
  return store;
};
type Store = ReturnType<typeof ready>;
const data = (s: Store): TabMasterContainer =>
  s.getState().tabContainerDataState;
const toastTexts = (s: Store) =>
  s.getState().globalState.toasts.map((t) => t.text);

// A saved carry, the key held as the release lands it.
const carrying = (ref: CarriedRef, held = true) => {
  startCarry(savedItem(ref), CARD, 0, 0);
  setCopyKeyHeld(held);
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
});
afterEach(() => {
  endCarry('cancelled');
  setCopyKeyHeld(false);
  noteCarrySourceShown(false);
  endDragHold();
  vi.useRealTimers();
});

describe('carryCopies (KAN-1062)', () => {
  it('is on for a saved carry with the key held, and only then', () => {
    expect(carryCopies()).toBe(false);
    setCopyKeyHeld(true);
    // No carry yet: a key held before it counts once it starts.
    expect(carryCopies()).toBe(false);
    startCarry(savedItem(TAB), CARD, 0, 0);
    expect(carryCopies()).toBe(true);
    setCopyKeyHeld(false);
    expect(carryCopies()).toBe(false);
  });

  it('is off for a live carry: that copies anyway', () => {
    setCopyKeyHeld(true);
    startCarry(
      liveItem({
        pick: { kind: 'tab', windowId: 'live-w', tabId: 'l1' },
        window: live(),
        chromeWindowId: 7,
      }),
      CARD,
      0,
      0
    );
    expect(carryCopies()).toBe(false);
  });

  it('is off once crossed into Currently open, and on while a list drives it', () => {
    carrying(TAB);
    setCarryOwner('area');
    expect(carryCopies()).toBe(true);
    setCarryOwner('layer');
    noteCarryOverOpenNow(true);
    expect(carryCopies()).toBe(false);
  });
});

describe('its own list driving the carry (KAN-1062)', () => {
  it('goes by the key as it took the carry over, until the carry leaves it', () => {
    noteCarrySourceShown(true);
    carrying(TAB, false);
    setCarryOwner('area');
    setCopyKeyHeld(true);
    expect(carryCopies()).toBe(false);
    setCarryOwner('layer');
    expect(carryCopies()).toBe(true);
    setCarryOwner('area');
    setCopyKeyHeld(false);
    expect(carryCopies()).toBe(true);
  });

  it("another session's list goes by the key as it is now", () => {
    carrying(TAB, false);
    setCarryOwner('area');
    setCopyKeyHeld(true);
    expect(carryCopies()).toBe(true);
    setCopyKeyHeld(false);
    expect(carryCopies()).toBe(false);
  });

  it('a new carry starts with nothing latched', () => {
    noteCarrySourceShown(true);
    carrying(TAB, false);
    setCarryOwner('area');
    endCarry('cancelled');
    carrying(TAB, true);
    expect(carryCopies()).toBe(true);
  });
});

describe('commitCarry with the key held (KAN-1062)', () => {
  it('a session row drop copies the tab, group or window as the first window, and says Copied', () => {
    for (const ref of [TAB, GROUP, WINDOW]) {
      const store = ready();
      const s1Before = sessionIn(data(store), 'S1');
      carrying(ref);
      expect(store.dispatch(carryToSessionRow(savedItem(ref), 'S2'))).toBe(
        true
      );
      expect(sessionIn(data(store), 'S1')).toEqual(s1Before);
      expect(sessionIn(data(store), 'S2').windows).toHaveLength(3);
      expect(toastTexts(store)).toHaveLength(1);
      expect(toastTexts(store)[0]).toMatch(/^Copied/);
      endCarry('committed');
    }
  });

  it('one undo takes the copy back and nothing else', () => {
    const store = ready();
    const before = data(store);
    carrying(TAB);
    store.dispatch(carryToSessionRow(savedItem(TAB), 'S2'));
    store.dispatch(undo());
    expect(data(store).tabGroups.map((g) => g.windows)).toEqual(
      before.tabGroups.map((g) => g.windows)
    );
  });

  it('the save row makes a new session holding a copy', () => {
    const store = ready();
    const s1Before = sessionIn(data(store), 'S1');
    carrying(TAB);
    expect(
      store.dispatch(carryToNewSession(savedItem(TAB), 'New Tab Group'))
    ).toBe(true);
    expect(data(store).tabGroups).toHaveLength(4);
    expect(tabIds(data(store).tabGroups[0].windows[0])).toEqual(['t1']);
    expect(data(store).tabGroups[0].title).toBe('t1');
    expect(sessionIn(data(store), 'S1')).toEqual(s1Before);
  });

  it('a tab at a spot, and a window between windows, land a copy there', () => {
    const store = ready();
    carrying(TAB);
    expect(
      store.dispatch(
        carryToSpot(savedItem(TAB), {
          tabGroupId: 'S2',
          toWindowId: 'd2',
          toIndex: 0,
        })
      )
    ).toBe(true);
    expect(tabIds(windowIn(data(store), 'S2', 'd2'))).toEqual(['t1', 'u4']);
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).toContain('t1');
    endCarry('committed');

    carrying(WINDOW);
    expect(
      store.dispatch(
        carryWindowTo(savedItem(WINDOW), { tabGroupId: 'S2', toIndex: 1 })
      )
    ).toBe(true);
    expect(sessionIn(data(store), 'S2').windows[1].windowId).toBe('w2');
    expect(sessionIn(data(store), 'S1').windows.map((w) => w.windowId)).toEqual(
      ['w1', 'w2']
    );
  });

  it('its own session takes a copy too: on its row, at a spot, and between its windows', () => {
    const store = ready();
    const w1Before = tabIds(windowIn(data(store), 'S1', 'w1'));
    carrying(TAB);
    expect(store.dispatch(carryToSessionRow(savedItem(TAB), 'S1'))).toBe(true);
    // A new first window holding a copy, under a fresh id; the original stays.
    const s1 = sessionIn(data(store), 'S1');
    expect(s1.windows).toHaveLength(3);
    expect(s1.windows[0].tabs.map((t) => t.title)).toEqual(['t1']);
    expect(s1.windows[0].tabs[0].tabId).not.toBe('t1');
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).toEqual(w1Before);
    expect(toastTexts(store)[0]).toMatch(/^Copied/);
    endCarry('committed');

    carrying(TAB);
    expect(
      store.dispatch(
        carryToSpot(savedItem(TAB), {
          tabGroupId: 'S1',
          toWindowId: 'w1',
          toIndex: 0,
        })
      )
    ).toBe(true);
    const w1 = windowIn(data(store), 'S1', 'w1');
    expect(w1.tabs).toHaveLength(w1Before.length + 1);
    expect(tabIds(w1).slice(1)).toEqual(w1Before);
    expect(new Set(tabIds(w1)).size).toBe(w1.tabs.length);
    endCarry('committed');

    carrying(WINDOW);
    expect(
      store.dispatch(
        carryWindowTo(savedItem(WINDOW), { tabGroupId: 'S1', toIndex: 0 })
      )
    ).toBe(true);
    const ws = sessionIn(data(store), 'S1').windows;
    expect(ws).toHaveLength(4);
    expect(ws[0].windowId).not.toBe('w2');
    expect(tabIds(ws[0])).not.toEqual(
      tabIds(windowIn(data(store), 'S1', 'w2'))
    );
    expect(ws.some((w) => w.windowId === 'w2')).toBe(true);
  });

  it('a copy of an item no longer stored is refused, changing nothing', () => {
    const store = ready();
    const before = data(store);
    const gone: CarriedRef = { ...TAB, tabId: 'nope' };
    carrying(gone);
    expect(store.dispatch(carryToSessionRow(savedItem(gone), 'S2'))).toBe(
      false
    );
    expect(data(store)).toBe(before);
  });

  it('without the key it moves, as before', () => {
    const store = ready();
    carrying(TAB, false);
    expect(store.dispatch(carryToSessionRow(savedItem(TAB), 'S2'))).toBe(true);
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).not.toContain('t1');
  });
});
