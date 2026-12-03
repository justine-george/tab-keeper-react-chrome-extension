import { beforeEach, describe, expect, it, vi } from 'vitest';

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

import reducer, {
  copyToNewSessionInternal,
  copyToSessionInternal,
  replaceState,
  type TabMasterContainer,
  type windowGroupData,
} from '../../redux/slices/tabContainerDataStateSlice';
import type { CarriedPick } from '../../redux/carriedItem';
import {
  T0,
  W1_BOUNDS,
  container,
  s1,
  s2,
  s3,
  session,
  sessionIn,
  tab,
  tabIds,
  win,
  windowIn,
} from '../fixtures/sessionMoveFixture';

// KAN-1062. A saved item copied (Option/Ctrl held): the move's landing, its source untouched.
const NS = '0b7c2f8e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
const NOW = T0 + 5_000;
const base = (c = container()): TabMasterContainer =>
  reducer(undefined, replaceState(c));
const sourceWindow = (c: TabMasterContainer, windowId: string) =>
  structuredClone(windowIn(c, 'S1', windowId)) as windowGroupData;
const T1: Extract<CarriedPick, { kind: 'tab' }> = {
  kind: 'tab',
  windowId: 'w1',
  tabId: 't1',
};

beforeEach(() => localStorage.clear());

describe('copyToSessionInternal from a saved session (KAN-1062)', () => {
  it('a tab lands at the spot and its source keeps it', () => {
    const before = base();
    const after = reducer(
      before,
      copyToSessionInternal(
        { pick: T1, to: { tabGroupId: 'S2', windowId: 'd1', toIndex: 1 } },
        sourceWindow(before, 'w1'),
        NS,
        NOW,
        'saved'
      )
    );
    expect(tabIds(windowIn(after, 'S2', 'd1'))).toEqual([
      'u1',
      't1',
      'u2',
      'u3',
    ]);
    expect(sessionIn(after, 'S1')).toEqual(sessionIn(before, 'S1'));
    expect(sessionIn(after, 'S2').contentModified).toBe(NOW);
  });

  it('a tab saved from an incognito window lands in a normal one, and a new window it makes is unmarked, as a move', () => {
    const marked = session('S1', 'Source', T0, [
      {
        ...win('w1', [tab('t1'), tab('t2')], undefined, W1_BOUNDS),
        incognito: true,
      },
    ]);
    const before = base(container([s3(), s2(), marked]));
    const into = reducer(
      before,
      copyToSessionInternal(
        { pick: T1, to: { tabGroupId: 'S2', windowId: 'd1', toIndex: 0 } },
        sourceWindow(before, 'w1'),
        NS,
        NOW,
        'saved'
      )
    );
    expect(tabIds(windowIn(into, 'S2', 'd1'))).toEqual([
      't1',
      'u1',
      'u2',
      'u3',
    ]);
    const asNew = reducer(
      before,
      copyToSessionInternal(
        { pick: T1, to: { tabGroupId: 'S2', newWindowId: 'nw', at: 'first' } },
        sourceWindow(before, 'w1'),
        NS,
        NOW,
        'saved'
      )
    );
    expect(sessionIn(asNew, 'S2').windows[0]).toMatchObject({
      windowId: 'nw',
      windowHeight: W1_BOUNDS.height,
      tabs: [{ tabId: 't1' }],
    });
    expect(sessionIn(asNew, 'S2').windows[0].incognito).toBeUndefined();
  });

  it('a whole window keeps its title, groups and incognito mark', () => {
    const marked = session('S1', 'Source', T0, [
      { ...s1().windows[0], incognito: true },
    ]);
    const before = base(container([s3(), s2(), marked]));
    const after = reducer(
      before,
      copyToSessionInternal(
        {
          pick: { kind: 'window', windowId: 'w1' },
          to: { tabGroupId: 'S2', toIndex: 1 },
        },
        sourceWindow(before, 'w1'),
        NS,
        NOW,
        'saved'
      )
    );
    const landed = sessionIn(after, 'S2').windows[1];
    expect(landed).toMatchObject({
      windowId: 'w1',
      title: 'Window w1',
      incognito: true,
    });
    expect(landed.chromeTabGroups?.map((g) => g.groupId)).toEqual(['g1', 'g2']);
    expect(sessionIn(after, 'S1')).toEqual(sessionIn(before, 'S1'));
  });

  it('a group copied into a session that already holds its ids lands with new ids', () => {
    const before = base();
    const once = reducer(
      before,
      copyToSessionInternal(
        {
          pick: { kind: 'group', windowId: 'w1', groupId: 'g1' },
          to: { tabGroupId: 'S2', windowId: 'd2', toIndex: 1 },
        },
        sourceWindow(before, 'w1'),
        NS,
        NOW,
        'saved'
      )
    );
    const twice = reducer(
      once,
      copyToSessionInternal(
        {
          pick: { kind: 'group', windowId: 'w1', groupId: 'g1' },
          to: { tabGroupId: 'S2', windowId: 'd2', toIndex: 2 },
        },
        sourceWindow(once, 'w1'),
        NS,
        NOW + 1,
        'saved'
      )
    );
    const d2 = windowIn(twice, 'S2', 'd2');
    expect(d2.tabs).toHaveLength(5);
    expect(new Set(tabIds(d2)).size).toBe(5);
    expect(new Set(d2.chromeTabGroups?.map((g) => g.groupId)).size).toBe(2);
  });
});

describe('copyToNewSessionInternal from a saved session (KAN-1062)', () => {
  it('makes a session holding the copy, named as a move would name it, its source untouched', () => {
    const before = base();
    const after = reducer(
      before,
      copyToNewSessionInternal(
        T1,
        sourceWindow(before, 'w1'),
        'New Tab Group',
        '',
        { tabGroupId: 'N', newWindowId: 'nw', remintNamespace: NS, now: NOW },
        'saved'
      )
    );
    const made = sessionIn(after, 'N');
    expect(made.title).toBe('t1');
    expect(made.windows.map(tabIds)).toEqual([['t1']]);
    expect(after.selectedTabGroupId).toBe('N');
    expect(sessionIn(after, 'S1')).toEqual(sessionIn(before, 'S1'));
  });
});
