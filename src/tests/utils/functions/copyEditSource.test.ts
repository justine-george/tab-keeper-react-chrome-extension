import type { TFunction } from 'i18next';
import { beforeAll, describe, expect, test } from 'vitest';

import { buildSession } from '../../fixtures/sessionFixture';
import { tFor } from '../../setup/localeT';
import {
  applyEdits,
  outlineOf,
  tabKey,
} from '../../../utils/functions/copyEditSource';
import {
  linkTexts,
  type CopySource,
} from '../../../utils/functions/copySessionLinks';
import type { tabData } from '../../../redux/slices/tabContainerDataStateSlice';

// KAN-1051 H1. The copy editor edits what was copied: renames and removals,
// and an outline of it with live counts, in either layout.

let t: TFunction;
beforeAll(async () => {
  t = await tFor('en');
});

const tab = (id: string, title: string, g?: string): tabData => ({
  tabId: id,
  favicon: '',
  title,
  url: `https://${id}.example/`,
  ...(g ? { chromeGroupId: g } : {}),
});
const win = (id: string, title: string, tabs: tabData[], groups = false) => ({
  windowId: id,
  windowHeight: 1080,
  windowWidth: 1920,
  windowOffsetTop: 0,
  windowOffsetLeft: 0,
  tabCount: tabs.length,
  title,
  tabs,
  ...(groups
    ? {
        chromeTabGroups: [
          { groupId: 'g1', title: 'Food', color: 'orange' as const },
        ],
      }
    : {}),
});
const KYOTO: CopySource = {
  kind: 'session',
  session: buildSession({
    title: 'Kyoto trip',
    windowCount: 2,
    tabCount: 6,
    windows: [
      win(
        'w1',
        'Hotels',
        [
          tab('a', 'Ryokan'),
          tab('c', 'Nishiki', 'g1'),
          tab('b', 'Bus pass'),
          tab('d', 'Ramen', 'g1'),
        ],
        true
      ),
      win('w2', 'Day trips', [tab('e', 'Nara'), tab('f', 'Inari')]),
    ],
  }),
};
const NONE = { removed: [], titles: {} };
const summary = (source: CopySource, layout: 'links-only' | 'with-headings') =>
  outlineOf(source, layout, t, 'en').map((item) =>
    item.kind === 'tab'
      ? `${item.inGroup ? '  ' : ''}${item.tab.title}`
      : item.kind === 'title' || item.kind === 'counts'
        ? item.text
        : `[${item.name}${item.name ? ' · ' : ''}${item.count}]`
  );

describe('what the copy editor edits (KAN-1051 H1)', () => {
  test('With headings outlines the copy as it pastes: windows, a group under its window, counts', () => {
    expect(summary(applyEdits(KYOTO, NONE), 'with-headings')).toEqual([
      'Kyoto trip',
      '2 Windows · 6 Tabs',
      '[WINDOW 1 · Hotels · 4 Tabs]',
      'Ryokan',
      '[Food · 2 Tabs]',
      '  Nishiki',
      '  Ramen',
      'Bus pass',
      '[WINDOW 2 · Day trips · 2 Tabs]',
      'Nara',
      'Inari',
    ]);
  });

  test('removing a tab counts it out everywhere, live', () => {
    const edited = applyEdits(KYOTO, { removed: [tabKey(0, 3)], titles: {} });
    const lines = summary(edited, 'with-headings');
    expect(lines).toContain('2 Windows · 5 Tabs');
    expect(lines).toContain('[WINDOW 1 · Hotels · 3 Tabs]');
    expect(lines).toContain('[Food · 1 Tab]');
    expect(linkTexts(edited, 'with-headings', t, 'en').count).toBe(5);
  });

  test('a group or window with nothing left goes, and the windows count drops', () => {
    const edited = applyEdits(KYOTO, {
      removed: [tabKey(0, 1), tabKey(0, 3), tabKey(1, 0), tabKey(1, 1)],
      titles: {},
    });
    expect(summary(edited, 'with-headings')).toEqual([
      'Kyoto trip',
      '1 Window · 2 Tabs',
      '[WINDOW 1 · Hotels · 2 Tabs]',
      'Ryokan',
      'Bus pass',
    ]);
  });

  test('with every tab removed there is nothing to outline, as there is nothing to copy', () => {
    const all = [0, 1, 2, 3]
      .map((i) => tabKey(0, i))
      .concat([tabKey(1, 0), tabKey(1, 1)]);
    expect(
      outlineOf(
        applyEdits(KYOTO, { removed: all, titles: {} }),
        'with-headings',
        t,
        'en'
      )
    ).toEqual([]);
  });

  // KAN-1057. A heading keeps its key when tabs above it go, so the list moves it rather than drawing it anew.
  test("a heading's key stays when a tab above it is removed, and is its window's and group's ids", () => {
    const keys = (removed: string[]) =>
      outlineOf(
        applyEdits(KYOTO, { removed, titles: {} }),
        'with-headings',
        t,
        'en'
      ).flatMap((item) =>
        item.kind === 'window' || item.kind === 'group' ? [item.key] : []
      );
    expect(keys([])).toEqual(['w1', 'w1/g1', 'w2']);
    // The first window's every tab gone: its headings go, the second's stays.
    expect(keys([0, 1, 2, 3].map((i) => tabKey(0, i)))).toEqual(['w2']);
    expect(keys([tabKey(0, 0)])).toEqual(['w1', 'w1/g1', 'w2']);
  });

  test('a rename shows in the outline and in the copy', () => {
    const edited = applyEdits(KYOTO, {
      removed: [],
      titles: { [tabKey(0, 0)]: 'Ryokan near Gion' },
    });
    expect(summary(edited, 'links-only')[0]).toBe('Ryokan near Gion');
    expect(linkTexts(edited, 'links-only', t, 'en').plain.split('\n')[0]).toBe(
      'https://a.example/ | Ryokan near Gion'
    );
  });

  test('a title cleared to nothing copies as its address', () => {
    const edited = applyEdits(KYOTO, {
      removed: [],
      titles: { [tabKey(0, 0)]: '' },
    });
    expect(linkTexts(edited, 'links-only', t, 'en').plain.split('\n')[0]).toBe(
      'https://a.example/'
    );
  });

  test('Links only outlines the tabs alone, a group pulled up to its first tab', () => {
    expect(summary(applyEdits(KYOTO, NONE), 'links-only')).toEqual([
      'Ryokan',
      'Nishiki',
      'Ramen',
      'Bus pass',
      'Nara',
      'Inari',
    ]);
  });

  test('a window copy outlines its heading and count, then its runs', () => {
    const scope: CopySource = {
      kind: 'scope',
      scope: {
        heading: 'Hotels',
        tabs: [tab('a', 'Ryokan'), tab('c', 'Nishiki', 'g1')],
        groups: [{ groupId: 'g1', title: '', color: 'orange' }],
      },
    };
    expect(summary(applyEdits(scope, NONE), 'with-headings')).toEqual([
      'Hotels',
      '2 Tabs',
      'Ryokan',
      '[1 Tab]',
      '  Nishiki',
    ]);
  });

  test('unedited, the copy is exactly what Copy all links wrote', () => {
    for (const layout of ['links-only', 'with-headings'] as const)
      expect(linkTexts(applyEdits(KYOTO, NONE), layout, t, 'en').plain).toBe(
        linkTexts(KYOTO, layout, t, 'en').plain
      );
  });
});
