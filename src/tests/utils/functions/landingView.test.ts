import { describe, expect, test } from 'vitest';
import { savedItem } from '../../../redux/carriedItem';

import {
  carriedRowId,
  landingView,
  type ShownSession,
} from '../../../utils/functions/carriedView';
import type { CarriedRef } from '../../../redux/slices/tabContainerDataStateSlice';
import { s1, s2, session, tab, win } from '../../fixtures/sessionMoveFixture';
import { NEW_LAST_WINDOW } from '../../../components/home/rightpane/newWindowTarget';

// KAN-350 Task 5: the detail during a carry: the session as the carry leaves it, plus the item as a phantom ("carried:" ids), never the item's own row.
// A tab or group rests in the trailing NEW_LAST_WINDOW (KAN-361/366), so nothing moves for it (a group's only tab at home excepted, KAN-371); a window is first.
// S1: w1 [t1, g1a*g1, g1b*g1, t2, t4*g2], w2 [t3]. S2: d1 [u1, u2*h1, u3*h1], d2 [u4].

const tabRef = (tabId: string, windowId = 'w1'): CarriedRef => ({
  kind: 'tab',
  tabGroupId: 'S1',
  windowId,
  tabId,
});
const groupRef = (groupId: string): CarriedRef => ({
  kind: 'group',
  tabGroupId: 'S1',
  windowId: 'w1',
  groupId,
});
const windowRef = (windowId: string): CarriedRef => ({
  kind: 'window',
  tabGroupId: 'S1',
  windowId,
});

// The last window a view draws: where a tab's or group's phantom rests.
const lastOf = <T>(items: readonly T[] | undefined): T | undefined =>
  items === undefined ? undefined : items[items.length - 1];

const shape = (view: ShownSession | null) =>
  view?.windows.map((w) => ({
    windowId: w.windowId,
    tabs: w.tabs.map((t) => t.tabId + (t.chromeGroupId ? '*' : '')),
    groups: (w.chromeTabGroups ?? []).map((g) => g.groupId),
  }));

describe('landingView: a tab', () => {
  test('in another session: a synthetic last window holding it, loose', () => {
    const view = landingView([s1(), s2()], 'S2', savedItem(tabRef('t4')), true);
    expect(view?.tabGroupId).toBe('S2');
    expect(shape(view)).toEqual([
      { windowId: 'd1', tabs: ['u1', 'u2*', 'u3*'], groups: ['h1'] },
      { windowId: 'd2', tabs: ['u4'], groups: [] },
      { windowId: NEW_LAST_WINDOW, tabs: ['carried:t4'], groups: [] },
    ]);
  });

  test('in its own session: gone from its place, and in the synthetic window', () => {
    const view = landingView([s1(), s2()], 'S1', savedItem(tabRef('t2')), true);
    expect(shape(view)).toEqual([
      {
        windowId: 'w1',
        tabs: ['t1', 'g1a*', 'g1b*', 't4*'],
        groups: ['g1', 'g2'],
      },
      { windowId: 'w2', tabs: ['t3'], groups: [] },
      { windowId: NEW_LAST_WINDOW, tabs: ['carried:t2'], groups: [] },
    ]);
  });

  // KAN-371 A. Its band stays drawn, so a release into it keeps the group.
  test('in its own session, a group’s only tab: its phantom at its own place, in its group', () => {
    const view = landingView([s1(), s2()], 'S1', savedItem(tabRef('t4')), true);
    expect(shape(view)).toEqual([
      {
        windowId: 'w1',
        tabs: ['t1', 'g1a*', 'g1b*', 't2', 'carried:t4*'],
        groups: ['g1', 'g2'],
      },
      { windowId: 'w2', tabs: ['t3'], groups: [] },
    ]);
    expect(view?.windows[0].tabs[4].chromeGroupId).toBe('g2');
  });

  test('a group’s only tab with no bands shown: the synthetic window, loose', () => {
    const view = landingView(
      [s1(), s2()],
      'S1',
      savedItem(tabRef('t4')),
      false
    );
    expect(lastOf(shape(view))).toEqual({
      windowId: NEW_LAST_WINDOW,
      tabs: ['carried:t4'],
      groups: [],
    });
  });

  test('a tab whose group has no entry: the synthetic window, loose', () => {
    const source = s1();
    source.windows[0].chromeTabGroups = [];
    const view = landingView([source], 'S1', savedItem(tabRef('t4')), true);
    expect(lastOf(shape(view))).toEqual({
      windowId: NEW_LAST_WINDOW,
      tabs: ['carried:t4'],
      groups: [],
    });
  });

  test('CONTROL: a tab of a group with others goes to the synthetic window, loose', () => {
    const view = landingView(
      [s1(), s2()],
      'S1',
      savedItem(tabRef('g1a')),
      true
    );
    expect(shape(view)).toEqual([
      {
        windowId: 'w1',
        tabs: ['t1', 'g1b*', 't2', 't4*'],
        groups: ['g1', 'g2'],
      },
      { windowId: 'w2', tabs: ['t3'], groups: [] },
      { windowId: NEW_LAST_WINDOW, tabs: ['carried:g1a'], groups: [] },
    ]);
  });

  test('the synthetic window takes its source window’s bounds and no title', () => {
    const phantom = lastOf(
      landingView([s1(), s2()], 'S2', savedItem(tabRef('t1')), true)?.windows
    );
    expect(phantom).toMatchObject({
      windowId: NEW_LAST_WINDOW,
      title: '',
      tabCount: 1,
      windowHeight: 700,
      windowWidth: 1100,
    });
  });

  test('the stored sessions are not changed', () => {
    const source = s1();
    const target = s2();
    const before = JSON.stringify([source, target]);
    landingView([source, target], 'S2', savedItem(tabRef('t4')), true);
    expect(JSON.stringify([source, target])).toBe(before);
  });
});

describe('landingView: a group', () => {
  test('in another session: its tabs and its entry in the synthetic window', () => {
    const view = landingView(
      [s1(), s2()],
      'S2',
      savedItem(groupRef('g1')),
      true
    );
    expect(lastOf(shape(view))).toEqual({
      windowId: NEW_LAST_WINDOW,
      tabs: ['carried:g1a*', 'carried:g1b*'],
      groups: ['carried:g1'],
    });
    // Each phantom tab is in the phantom group.
    expect(lastOf(view?.windows)?.tabs.map((t) => t.chromeGroupId)).toEqual([
      'carried:g1',
      'carried:g1',
    ]);
    expect(
      shape(view)
        ?.slice(0, -1)
        .map((w) => w.windowId)
    ).toEqual(['d1', 'd2']);
  });

  test('in its own session: gone from its window, and in the synthetic one', () => {
    const view = landingView([s1()], 'S1', savedItem(groupRef('g1')), true);
    expect(shape(view)).toEqual([
      { windowId: 'w1', tabs: ['t1', 't2', 't4*'], groups: ['g2'] },
      { windowId: 'w2', tabs: ['t3'], groups: [] },
      {
        windowId: NEW_LAST_WINDOW,
        tabs: ['carried:g1a*', 'carried:g1b*'],
        groups: ['carried:g1'],
      },
    ]);
  });
});

describe('landingView: a window', () => {
  test('in another session: the first window, its content as it is, and no synthetic one', () => {
    const source = s1();
    const view = landingView(
      [source, s2()],
      'S2',
      savedItem(windowRef('w2')),
      true
    );
    expect(shape(view)).toEqual([
      { windowId: 'carried:w2', tabs: ['carried:t3'], groups: [] },
      { windowId: 'd1', tabs: ['u1', 'u2*', 'u3*'], groups: ['h1'] },
      { windowId: 'd2', tabs: ['u4'], groups: [] },
    ]);
    expect(view?.windows[0]).toMatchObject({
      title: source.windows[1].title,
      tabCount: 1,
      windowHeight: source.windows[1].windowHeight,
    });
  });

  test('in its own session: moved from its place to the first', () => {
    const view = landingView([s1()], 'S1', savedItem(windowRef('w2')), true);
    expect(shape(view)?.map((w) => w.windowId)).toEqual(['carried:w2', 'w1']);
  });
});

// KAN-409. Duplicate ids from legacy data or an import: a session that already
// holds one of the carried item's ids still offers an exact spot, under the
// phantom's own ids. The move re-mints what collides.
describe('landingView with ids the session already holds', () => {
  const clash = (windows: ReturnType<typeof win>[]) =>
    session('S2', 'Target', 0, windows);

  test.each<[string, CarriedRef, ReturnType<typeof clash>]>([
    ['a tab id already shown', tabRef('t2'), clash([win('d1', [tab('t2')])])],
    [
      'a group id already shown',
      groupRef('g1'),
      clash([
        win(
          'd1',
          [tab('u9', 'g1')],
          [{ groupId: 'g1', title: 'G', color: 'red' }]
        ),
      ]),
    ],
    [
      'a tab of a carried group already shown',
      groupRef('g1'),
      clash([win('d1', [tab('g1b')])]),
    ],
    [
      'a window id already shown',
      windowRef('w2'),
      clash([win('w2', [tab('z')])]),
    ],
    [
      'a tab of a carried window already shown',
      windowRef('w2'),
      clash([win('d1', [tab('t3')])]),
    ],
  ])('%s', (_what, carried, target) => {
    const view = landingView([s1(), target], 'S2', savedItem(carried), true);
    const phantom =
      carried.kind === 'window' ? view?.windows[0] : lastOf(shape(view));
    expect(phantom?.windowId).toBe(
      carried.kind === 'window' ? 'carried:w2' : NEW_LAST_WINDOW
    );
    // The session's own rows stay as they are, beside the phantom.
    expect(view?.windows).toEqual(expect.arrayContaining(target.windows));
  });

  test('a group’s only tab whose id its own session holds twice', () => {
    const source = s1();
    source.windows[1].tabs.push(tab('t4'));
    const view = landingView([source], 'S1', savedItem(tabRef('t4')), true);
    expect(lastOf(shape(view))).toEqual({
      windowId: NEW_LAST_WINDOW,
      tabs: ['carried:t4'],
      groups: [],
    });
  });

  test('no session has the shown id', () => {
    expect(
      landingView([s1()], 'nope', savedItem(tabRef('t1')), true)
    ).toBeNull();
  });

  test('the carried item is no longer there', () => {
    expect(
      landingView([s1(), s2()], 'S2', savedItem(tabRef('gone')), true)
    ).toBeNull();
    expect(
      landingView([s1(), s2()], 'S2', savedItem(groupRef('nope')), true)
    ).toBeNull();
    expect(
      landingView([s1(), s2()], 'S2', savedItem(windowRef('w9')), true)
    ).toBeNull();
  });
});

describe('carriedRowId: the id the phantom row goes by in its list', () => {
  test.each<[CarriedRef, string]>([
    [tabRef('t2'), 'carried:t2'],
    [groupRef('g1'), 'group:carried:g1'],
    [windowRef('w2'), 'carried:w2'],
  ])('%j', (carried, rowId) => {
    expect(carriedRowId(savedItem(carried))).toBe(rowId);
  });
});

// KAN-942. A saved pair leaves its source whole, and its group's band stays when it is the band's only row.
describe('a carried pair (KAN-942)', () => {
  const half = (tabId: string, chromeGroupId?: string) => ({
    ...tab(tabId, chromeGroupId),
    splitId: 's',
  });
  const pair: CarriedRef = {
    kind: 'pair',
    tabGroupId: 'P',
    windowId: 'w',
    tabId: 'h1',
    partnerTabId: 'h2',
  };
  const inWindow = (tabs: ReturnType<typeof tab>[], groups = false) =>
    session('P', 'Pair', 1, [
      win(
        'w',
        tabs,
        groups ? [{ groupId: 'g', title: 'G', color: 'blue' }] : []
      ),
    ]);

  test('the source leaves out both halves, and the phantom rests in the trailing block', () => {
    const view = landingView(
      [inWindow([tab('a'), half('h1'), half('h2')])],
      'P',
      savedItem(pair),
      true
    );
    expect(view?.windows[0].tabs.map((t) => t.tabId)).toEqual(['a']);
    expect(lastOf(view?.windows)?.windowId).toBe(NEW_LAST_WINDOW);
    expect(lastOf(view?.windows)?.tabs.map((t) => t.tabId)).toEqual([
      carriedRowId(savedItem(pair)),
    ]);
  });

  test('a group whose only row is the pair keeps its band at home', () => {
    const view = landingView(
      [inWindow([tab('a'), half('h1', 'g'), half('h2', 'g')], true)],
      'P',
      savedItem(pair),
      true
    );
    expect(view?.windows).toHaveLength(1);
    expect(view?.windows[0].tabs.map((t) => t.tabId)).toEqual([
      'a',
      carriedRowId(savedItem(pair)),
      'carried:h2',
    ]);
    expect(view?.windows[0].tabs[1].chromeGroupId).toBe('g');
    expect(view?.windows[0].tabs[2].splitId).toBe('s');
  });

  test('a group with a third tab leaves no pair at home', () => {
    const view = landingView(
      [inWindow([half('h1', 'g'), half('h2', 'g'), tab('m', 'g')], true)],
      'P',
      savedItem(pair),
      true
    );
    expect(view?.windows[0].tabs.map((t) => t.tabId)).toEqual(['m']);
  });

  test('the session on screen holding the second half keeps its row beside the phantom', () => {
    const other = session('O', 'Other', 2, [win('v', [tab('h2')])]);
    const view = landingView(
      [inWindow([half('h1'), half('h2')]), other],
      'O',
      savedItem(pair),
      true
    );
    expect(view?.windows[0].tabs.map((t) => t.tabId)).toEqual(['h2']);
    expect(view?.windows[1].windowId).toBe(NEW_LAST_WINDOW);
  });
});

// KAN-1062. A copy (Option/Ctrl held) in its own session: the item stays at its place, beside its phantom.
describe('landingView for a copy in its own session', () => {
  test('a tab stays in its window, and its phantom rests in the synthetic window', () => {
    const view = landingView(
      [s1(), s2()],
      'S1',
      savedItem(tabRef('t2')),
      true,
      true
    );
    expect(shape(view)).toEqual([
      {
        windowId: 'w1',
        tabs: ['t1', 'g1a*', 'g1b*', 't2', 't4*'],
        groups: ['g1', 'g2'],
      },
      { windowId: 'w2', tabs: ['t3'], groups: [] },
      { windowId: NEW_LAST_WINDOW, tabs: ['carried:t2'], groups: [] },
    ]);
  });

  test("a group's only tab is not drawn at home: its phantom rests in the synthetic window", () => {
    const view = landingView(
      [s1(), s2()],
      'S1',
      savedItem(tabRef('t4')),
      true,
      true
    );
    expect(lastOf(view?.windows)?.tabs.map((t) => t.tabId)).toEqual([
      'carried:t4',
    ]);
    expect(view?.windows[0].tabs.map((t) => t.tabId)).toContain('t4');
  });

  test('a window stays, and its phantom is first', () => {
    const view = landingView(
      [s1(), s2()],
      'S1',
      savedItem(windowRef('w2')),
      true,
      true
    );
    expect(view?.windows.map((w) => w.windowId)).toEqual([
      'carried:w2',
      'w1',
      'w2',
    ]);
  });
});
