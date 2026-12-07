import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as unknown as { window?: unknown };
  g.window = g.window ?? globalThis;
  (g.window as { screen?: unknown }).screen = { height: 1080, width: 1920 };
});

vi.mock('../../utils/functions/external', () => ({
  loadFromFirestore: vi.fn(),
  saveToFirestore: vi.fn(),
}));

import { makeTestStore } from '../setup/makeStore';
import { newestToast } from '../setup/toasts';
import {
  saveToTabContainerInternal,
  updateTabGroupTitle,
} from '../../redux/slices/tabContainerDataStateSlice';
import { setSessionSort } from '../../redux/slices/settingsDataStateSlice';
import { dropSession } from '../../redux/dropSession';
import { redoStep, undoStep } from '../../redux/undoHistory';
import {
  selectSessionSort,
  selectShownSessions,
} from '../../redux/shownSessions';
import { TOAST_MESSAGES } from '../../utils/constants/common';
import { bySessionRank } from '../../utils/functions/mergeTabData';

// KAN-1095. Sorts are live and per device; a drag under one starts Your order.

const session = (id: string, title: string) => ({
  tabGroupId: id,
  title,
  createdTime: '2026-09-10 12:00:00',
  createdAt: 1,
  windowCount: 1,
  tabCount: 1,
  isAutoSave: false,
  isSelected: false,
  windows: [
    {
      windowId: `${id}-w`,
      windowHeight: 1,
      windowWidth: 1,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 1,
      title: 'Window',
      tabs: [
        { tabId: `${id}-t`, favicon: '', title: 'T', url: 'https://a.co' },
      ],
    },
  ],
});

type Store = ReturnType<typeof makeTestStore>['store'];

const HOUR = 3600_000;
const T0 = Date.UTC(2026, 8, 10, 12, 0, 0);

// Pinned an hour apart, oldest first, so Date edited reads newest first.
const seed = (store: Store, titles: string[]) => {
  vi.useFakeTimers();
  try {
    titles.forEach((t, i) => {
      vi.setSystemTime(T0 - (titles.length - 1 - i) * HOUR);
      store.dispatch(saveToTabContainerInternal(session(`g${i}`, t)));
    });
  } finally {
    vi.useRealTimers();
  }
};

const shown = (store: Store) =>
  selectShownSessions(store.getState()).map((g) => g.title);
const stored = (store: Store) =>
  store.getState().tabContainerDataState.tabGroups;
const sortOf = (store: Store) => selectSessionSort(store.getState());

beforeEach(() => localStorage.clear());

describe('a sort is live', () => {
  test('picking one changes the order shown and no session', () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    const before = stored(store);

    store.dispatch(setSessionSort('name'));

    expect(shown(store)).toEqual(['Apple', 'Banana', 'Cherry']);
    expect(stored(store)).toBe(before);
  });

  test('a rename takes its session to its place by name', () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('name'));

    store.dispatch(
      updateTabGroupTitle({ tabGroupId: 'g2', editableTitle: 'Zucchini' })
    );

    expect(shown(store)).toEqual(['Banana', 'Cherry', 'Zucchini']);
  });

  test('a new session lands in its place, not on top', () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('name'));

    store.dispatch(saveToTabContainerInternal(session('g3', 'Blueberry')));

    expect(shown(store)).toEqual(['Apple', 'Banana', 'Blueberry', 'Cherry']);
  });

  test('Date created shows the created date on the rows; any other sort the edited one', () => {
    const { store } = makeTestStore();
    store.dispatch(setSessionSort('created'));
    expect(store.getState().settingsDataState.sessionDateBasis).toBe('created');
    store.dispatch(setSessionSort('yours'));
    expect(store.getState().settingsDataState.sessionDateBasis).toBe('edited');
  });
});

describe('a drag under a sort starts Your order', () => {
  test('from the order shown, every session ranked so the order syncs', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('name'));

    // Cherry, last by name, dropped first.
    await store.dispatch(dropSession('g1', 0));

    expect(shown(store)).toEqual(['Cherry', 'Apple', 'Banana']);
    expect(sortOf(store)).toBe('yours');
    expect(stored(store).every((g) => g.rank !== undefined)).toBe(true);
    // What the merge rebuilds from the ranks is what is shown.
    expect([...stored(store)].sort(bySessionRank).map((g) => g.title)).toEqual(
      shown(store)
    );
  });

  test('says so, naming the sort it left', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('name'));

    await store.dispatch(dropSession('g1', 0));

    const toast = newestToast(store.getState());
    expect(toast?.text).toBe(TOAST_MESSAGES.SESSIONS_STAY_WHERE_DRAGGED);
    expect(toast?.params).toEqual({ order: 'Name' });
  });

  // The toast's promise, asserted: one undo brings the sort back, and the
  // arrangement Your order had before the drag.
  test('one undo puts the sort and the old Your order back; redo the drag', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    await store.dispatch(dropSession('g0', 0));
    const yoursBefore = shown(store);
    store.dispatch(setSessionSort('name'));

    await store.dispatch(dropSession('g1', 0));
    await store.dispatch(undoStep());

    expect(sortOf(store)).toBe('name');
    expect(shown(store)).toEqual(['Apple', 'Banana', 'Cherry']);
    store.dispatch(setSessionSort('yours'));
    expect(shown(store)).toEqual(yoursBefore);

    store.dispatch(setSessionSort('name'));
    await store.dispatch(undoStep());
    await store.dispatch(redoStep());
    await store.dispatch(redoStep());
    expect(sortOf(store)).toBe('yours');
    expect(shown(store)).toEqual(['Cherry', 'Apple', 'Banana']);
  });

  test('a drop where it started changes nothing, and keeps the sort', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('name'));
    const before = stored(store);

    await store.dispatch(dropSession('g2', 0));

    expect(stored(store)).toBe(before);
    expect(sortOf(store)).toBe('name');
    expect(newestToast(store.getState())).toBeUndefined();
  });

  test('a drag inside Your order says nothing', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    store.dispatch(setSessionSort('yours'));

    await store.dispatch(dropSession('g0', 0));

    expect(shown(store)).toEqual(['Banana', 'Apple', 'Cherry']);
    expect(newestToast(store.getState())).toBeUndefined();
  });

  test('picking a sort keeps Your order for later', async () => {
    const { store } = makeTestStore();
    seed(store, ['Banana', 'Cherry', 'Apple']);
    await store.dispatch(dropSession('g0', 0));
    const yours = shown(store);

    store.dispatch(setSessionSort('edited'));
    expect(shown(store)).toEqual(['Apple', 'Cherry', 'Banana']);
    store.dispatch(setSessionSort('yours'));

    expect(shown(store)).toEqual(yours);
  });
});
