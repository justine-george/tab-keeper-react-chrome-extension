import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// common.ts reads window.screen at module load. In node, window is made
// globalThis itself, so window.screen is the screen set beside it.
vi.hoisted(() => {
  Object.assign(globalThis, {
    window: globalThis,
    screen: { height: 1080, width: 1920 },
  });
});

vi.mock('../../utils/functions/external', () => ({
  loadFromFirestore: vi.fn(async () => undefined),
  saveToFirestore: vi.fn(async () => undefined),
}));

import { makeTestStore } from '../setup/makeStore';
import { TOAST_MESSAGES } from '../../utils/constants/common';
import {
  replaceState,
  type CarriedRef,
  type TabMasterContainer,
} from '../../redux/slices/tabContainerDataStateSlice';
import { setIsNotDirty } from '../../redux/slices/globalStateSlice';
import { resetHistory } from '../../redux/slices/undoRedoSlice';
import { endDragHold } from '../../redux/dragHold';
import { dropOnTop, type DropOnTop } from '../../redux/dropOnTop';
import { groupDrop, tabDrop, windowDrop } from '../../redux/dropSpecs';
import {
  dropCarriedGroup,
  dropCarriedTab,
  dropCarriedWindow,
} from '../../redux/dropCarried';
import {
  NEW_FIRST_WINDOW,
  NEW_LAST_WINDOW,
} from '../../components/home/rightpane/newWindowTarget';
import {
  T0,
  container,
  group,
  s1,
  s2,
  s3,
  session,
  sessionIn,
  tab,
  tabIds,
  win,
  windowIds,
  windowIn,
} from '../fixtures/sessionMoveFixture';

// KAN-350 Task 5: a carried item let go at an exact spot. The header target (NEW_FIRST_WINDOW, KAN-361): moveToSession, a new first window.
// Its own session: tabDrop / groupDrop / windowDrop from its original window, so their no-op and prune rules hold. Another session: moveToSession at that spot.
// No Moved toast (S5 A); each says whether it moved. S1: w1 [t1, g1a*g1, g1b*g1, t2, t4*g2], w2 [t3]. S2: d1 [u1, u2*h1, u3*h1], d2 [u4].

type Store = ReturnType<typeof makeTestStore>['store'];

const ready = (c: TabMasterContainer = container(undefined, 'S2')) => {
  const made = makeTestStore();
  made.store.dispatch(replaceState(c));
  made.store.dispatch(
    resetHistory({
      tabContainerDataState: made.store.getState().tabContainerDataState,
    })
  );
  made.store.dispatch(setIsNotDirty());
  return made.store;
};

const data = (store: Store) => store.getState().tabContainerDataState;
const toasts = (store: Store) => store.getState().globalState.toasts;
// KAN-1063. The sessions the Moved toasts named, by id.
const movedToasts = (store: Store) =>
  toasts(store)
    .filter((t) => t.text === TOAST_MESSAGES.MOVED_TO_SESSION)
    .map(
      (t) =>
        data(store).tabGroups.find((g) => g.title === t.params?.title)
          ?.tabGroupId
    );

// The result today's builder gives from the same start: what a same-session
// carried drop must equal exactly.
const byBuilder = (drop: DropOnTop) => {
  const store = ready(container(undefined, 'S1'));
  store.dispatch(dropOnTop(drop));
  return data(store);
};

const T1: Extract<CarriedRef, { kind: 'tab' }> = {
  kind: 'tab',
  tabGroupId: 'S1',
  windowId: 'w1',
  tabId: 't1',
};
const T2 = { ...T1, tabId: 't2' };
const G1: Extract<CarriedRef, { kind: 'group' }> = {
  kind: 'group',
  tabGroupId: 'S1',
  windowId: 'w1',
  groupId: 'g1',
};
const W2: Extract<CarriedRef, { kind: 'window' }> = {
  kind: 'window',
  tabGroupId: 'S1',
  windowId: 'w2',
};
const W1 = { ...W2, windowId: 'w1' };

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(T0);
  localStorage.clear();
});

afterEach(() => {
  endDragHold();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a carried tab', () => {
  it('into another session, at the exact spot', () => {
    const store = ready();
    const moved = store.dispatch(
      dropCarriedTab(T1, { tabGroupId: 'S2', toWindowId: 'd1', toIndex: 1 })
    );
    expect(moved).toBe(true);
    expect(tabIds(windowIn(data(store), 'S2', 'd1'))).toEqual([
      'u1',
      't1',
      'u2',
      'u3',
    ]);
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).not.toContain('t1');
    expect(movedToasts(store)).toEqual(['S2']);
  });

  it('into another session, joining the band it was let go in', () => {
    const store = ready();
    store.dispatch(
      dropCarriedTab(T1, {
        tabGroupId: 'S2',
        toWindowId: 'd1',
        toIndex: 2,
        toChromeGroupId: 'h1',
      })
    );
    const d1 = windowIn(data(store), 'S2', 'd1');
    expect(d1.tabs.map((t) => [t.tabId, t.chromeGroupId])).toEqual([
      ['u1', undefined],
      ['u2', 'h1'],
      ['t1', 'h1'],
      ['u3', 'h1'],
    ]);
  });

  it('into its own session: exactly what tabDrop does, from its own window', () => {
    const store = ready(container(undefined, 'S1'));
    const moved = store.dispatch(
      dropCarriedTab(T2, { tabGroupId: 'S1', toWindowId: 'w2', toIndex: 0 })
    );
    expect(moved).toBe(true);
    expect(data(store)).toEqual(
      byBuilder(
        tabDrop({
          tabGroupId: 'S1',
          tabId: 't2',
          fromWindowId: 'w1',
          toWindowId: 'w2',
          toIndex: 0,
        })
      )
    );
    // The premise: it moved.
    expect(tabIds(windowIn(data(store), 'S1', 'w2'))).toEqual(['t2', 't3']);
    expect(toasts(store)).toEqual([]);
  });

  it('into its own window at a new place: exactly what tabDrop does', () => {
    const store = ready(container(undefined, 'S1'));
    store.dispatch(
      dropCarriedTab(T2, { tabGroupId: 'S1', toWindowId: 'w1', toIndex: 0 })
    );
    expect(data(store)).toEqual(
      byBuilder(
        tabDrop({
          tabGroupId: 'S1',
          tabId: 't2',
          fromWindowId: 'w1',
          toWindowId: 'w1',
          toIndex: 0,
        })
      )
    );
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))[0]).toBe('t2');
  });

  it('back where it was: nothing moves, and it says so', () => {
    const store = ready(container(undefined, 'S1'));
    const before = data(store);
    // t2 sits at 3 among w1's other tabs.
    const moved = store.dispatch(
      dropCarriedTab(T2, { tabGroupId: 'S1', toWindowId: 'w1', toIndex: 3 })
    );
    expect(moved).toBe(false);
    expect(data(store)).toBe(before);
  });
});

describe('a carried group', () => {
  it('into another session, at the exact spot among the items', () => {
    const store = ready();
    const moved = store.dispatch(
      dropCarriedGroup(G1, { tabGroupId: 'S2', toWindowId: 'd2', toIndex: 1 })
    );
    expect(moved).toBe(true);
    expect(tabIds(windowIn(data(store), 'S2', 'd2'))).toEqual([
      'u4',
      'g1a',
      'g1b',
    ]);
    expect(movedToasts(store)).toEqual(['S2']);
  });

  it('into its own session: exactly what groupDrop does, from its own window', () => {
    const store = ready(container(undefined, 'S1'));
    const moved = store.dispatch(
      dropCarriedGroup(G1, { tabGroupId: 'S1', toWindowId: 'w2', toIndex: 0 })
    );
    expect(moved).toBe(true);
    expect(data(store)).toEqual(
      byBuilder(
        groupDrop({
          tabGroupId: 'S1',
          groupId: 'g1',
          fromWindowId: 'w1',
          toWindowId: 'w2',
          toIndex: 0,
        })
      )
    );
    expect(tabIds(windowIn(data(store), 'S1', 'w2'))).toEqual([
      'g1a',
      'g1b',
      't3',
    ]);
  });
});

describe('a carried window', () => {
  it('into another session, between its windows', () => {
    const store = ready();
    const moved = store.dispatch(
      dropCarriedWindow(W2, { tabGroupId: 'S2', toIndex: 1 })
    );
    expect(moved).toBe(true);
    expect(windowIds(sessionIn(data(store), 'S2'))).toEqual(['d1', 'w2', 'd2']);
    expect(movedToasts(store)).toEqual(['S2']);
  });

  it('into its own session: exactly what windowDrop does', () => {
    const store = ready(container(undefined, 'S1'));
    const moved = store.dispatch(
      dropCarriedWindow(W2, { tabGroupId: 'S1', toIndex: 0 })
    );
    expect(moved).toBe(true);
    expect(data(store)).toEqual(byBuilder(windowDrop('S1', 'w2', 0)));
    expect(windowIds(sessionIn(data(store), 'S1'))).toEqual(['w2', 'w1']);
  });

  it('back where it was: nothing moves, and it says so', () => {
    const store = ready(container(undefined, 'S1'));
    const before = data(store);
    const moved = store.dispatch(
      dropCarriedWindow(W1, { tabGroupId: 'S1', toIndex: 0 })
    );
    expect(moved).toBe(false);
    expect(data(store)).toBe(before);
  });
});

// KAN-361 (N1 B). The session header's New window target names its own
// window, NEW_FIRST_WINDOW: a new first window of the session on screen, one
// move, saying Moved only from another session (KAN-1063).
describe('on the header’s New window target (KAN-361)', () => {
  it.each([
    ['another session', 'S2'],
    ['its own session', 'S1'],
  ])('a carried tab, in %s: a new first window', (_what, shown) => {
    const store = ready(container(undefined, shown));
    const moved = store.dispatch(
      dropCarriedTab(T1, {
        tabGroupId: shown,
        toWindowId: NEW_FIRST_WINDOW,
        toIndex: 0,
      })
    );
    expect(moved).toBe(true);
    const first = sessionIn(data(store), shown).windows[0];
    expect(tabIds(first)).toEqual(['t1']);
    expect(first.windowId).not.toBe(NEW_FIRST_WINDOW);
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).not.toContain('t1');
    expect(movedToasts(store)).toEqual(shown === 'S1' ? [] : ['S2']);
  });

  it('a carried group: a new first window with its entry', () => {
    const store = ready();
    const moved = store.dispatch(
      dropCarriedGroup(G1, {
        tabGroupId: 'S2',
        toWindowId: NEW_FIRST_WINDOW,
        toIndex: 0,
      })
    );
    expect(moved).toBe(true);
    const first = sessionIn(data(store), 'S2').windows[0];
    expect(tabIds(first)).toEqual(['g1a', 'g1b']);
    expect(first.chromeTabGroups?.map((g) => g.groupId)).toEqual(['g1']);
    expect(first.windowId).not.toBe(NEW_FIRST_WINDOW);
    expect(movedToasts(store)).toEqual(['S2']);
  });
});

// KAN-366 B: the trailing block is NEW_LAST_WINDOW, where an adopted phantom rests, so a release at its own place makes a new last window: one move, saying Moved only from another session (KAN-1063).
describe('in the list’s trailing block (KAN-366 B)', () => {
  it.each([
    ['another session', 'S2', ['d1', 'd2']],
    ['its own session', 'S1', ['w1', 'w2']],
  ])('a carried tab, in %s: a new last window', (_what, shown, kept) => {
    const store = ready(container(undefined, shown));
    const moved = store.dispatch(
      dropCarriedTab(T1, {
        tabGroupId: shown,
        toWindowId: NEW_LAST_WINDOW,
        toIndex: 0,
      })
    );
    expect(moved).toBe(true);
    const windows = sessionIn(data(store), shown).windows;
    // Every window it had, in its order, then the new one.
    expect(windows.slice(0, -1).map((w) => w.windowId)).toEqual(kept);
    const last = windows[windows.length - 1];
    expect(tabIds(last)).toEqual(['t1']);
    expect(last.windowId).not.toBe(NEW_LAST_WINDOW);
    expect(tabIds(windowIn(data(store), 'S1', 'w1'))).not.toContain('t1');
    expect(movedToasts(store)).toEqual(shown === 'S1' ? [] : ['S2']);
  });

  it('a carried group: a new last window with its entry', () => {
    const store = ready();
    const moved = store.dispatch(
      dropCarriedGroup(G1, {
        tabGroupId: 'S2',
        toWindowId: NEW_LAST_WINDOW,
        toIndex: 0,
      })
    );
    expect(moved).toBe(true);
    const windows = sessionIn(data(store), 'S2').windows;
    expect(windows.slice(0, -1).map((w) => w.windowId)).toEqual(['d1', 'd2']);
    const last = windows[windows.length - 1];
    expect(tabIds(last)).toEqual(['g1a', 'g1b']);
    expect(last.chromeTabGroups?.map((g) => g.groupId)).toEqual(['g1']);
    expect(movedToasts(store)).toEqual(['S2']);
  });

  // The worst path: the sole tab of its session's LAST window, let go in its
  // own session's trailing block. The new last window would stand exactly
  // where that window stands, holding exactly it: no move (Task 1's guard).
  it('the sole tab of its own last window: no move, and it says so', () => {
    const store = ready(container(undefined, 'S1'));
    const before = data(store);
    // PREMISE: t3 is w2's only tab, and w2 is S1's last window.
    expect(tabIds(windowIn(before, 'S1', 'w2'))).toEqual(['t3']);
    expect(windowIds(sessionIn(before, 'S1')).slice(-1)).toEqual(['w2']);
    const moved = store.dispatch(
      dropCarriedTab(
        { ...T1, windowId: 'w2', tabId: 't3' },
        { tabGroupId: 'S1', toWindowId: NEW_LAST_WINDOW, toIndex: 0 }
      )
    );
    expect(moved).toBe(false);
    expect(data(store)).toBe(before);
  });

  // The same for a GROUP that is all its session's last window: the new
  // last window would hold exactly that window's tabs and entry.
  it('the sole group of its own last window: no move, and it says so', () => {
    const grouped = session('S9', 'Grouped', T0, [
      win('w9a', [tab('t9')]),
      win('w9b', [tab('g9a', 'g9'), tab('g9b', 'g9')], [group('g9')]),
    ]);
    const store = ready(container([s3(), s2(), s1(), grouped], 'S9'));
    const before = data(store);
    const moved = store.dispatch(
      dropCarriedGroup(
        { kind: 'group', tabGroupId: 'S9', windowId: 'w9b', groupId: 'g9' },
        { tabGroupId: 'S9', toWindowId: NEW_LAST_WINDOW, toIndex: 0 }
      )
    );
    expect(moved).toBe(false);
    expect(data(store)).toBe(before);
  });
});
