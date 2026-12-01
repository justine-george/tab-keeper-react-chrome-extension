import { describe, expect, test } from 'vitest';

import { buildSession } from '../../fixtures/sessionFixture';
import {
  moveRow,
  rowsFromText,
  rowsToText,
  type EditRow,
} from '../../../utils/functions/copyEditRows';
import {
  countLinks,
  readBack,
} from '../../../utils/functions/copyEditReadBack';
import {
  linksOnlyList,
  sessionToLinkList,
  type LinkListStrings,
} from '../../../utils/functions/sessionExportHtml';
import type { tabData } from '../../../redux/slices/tabContainerDataStateSlice';

// KAN-1051 C2. The list editor's rows: the copied text in, the text to copy out.

const tab = (
  tabId: string,
  title: string,
  url: string,
  chromeGroupId?: string
): tabData => ({
  tabId,
  favicon: '',
  title,
  url,
  ...(chromeGroupId ? { chromeGroupId } : {}),
});

const TABS = [
  tab('a', 'Ryokan near Gion', 'https://ryokan.example/gion'),
  tab('b', '', 'https://bus.example/pass'),
  tab('c', 'Q3 | plan', 'https://plan.example/', 'g1'),
  tab('d', 'Extensions', 'chrome://extensions/', 'g1'),
];

const strings: LinkListStrings = {
  windowNumbered: (number: number) => `Window ${number}`,
  tabCountLabel: (count) => `${count} ${count === 1 ? 'Tab' : 'Tabs'}`,
  countsLabel: '1 Window · 4 Tabs',
  locale: 'en',
};

const SESSION = buildSession({
  title: 'Kyoto',
  windowCount: 1,
  tabCount: 4,
  windows: [
    {
      windowId: 'w1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 4,
      title: 'Hotels',
      tabs: TABS,
      chromeTabGroups: [{ groupId: 'g1', title: 'Food', color: 'orange' }],
    },
  ],
});

const link = (id: number, url: string, title: string): EditRow => ({
  id,
  kind: 'link',
  url,
  title,
  indent: '',
});
const note = (id: number, text: string): EditRow => ({
  id,
  kind: 'note',
  text,
});

describe('the list editor rows (KAN-1051 C2)', () => {
  test('a Links only copy round-trips through rows unchanged', () => {
    const text = linksOnlyList(TABS);
    expect(rowsToText(rowsFromText(text), 'links-only')).toBe(text);
  });

  test('a With headings copy keeps one link per tab, and its headings as notes', () => {
    const rows = rowsFromText(sessionToLinkList(SESSION, strings));
    expect(rows.filter((r) => r.kind === 'link')).toHaveLength(4);
    expect(rows[0]).toEqual(note(0, 'Kyoto'));
    const out = rowsToText(rows, 'with-headings');
    expect(countLinks(readBack(out))).toBe(4);
    expect(out.split('\n')).toContain('- Ryokan near Gion');
    expect(out.split('\n')).toContain('  https://ryokan.example/gion');
  });

  test('an untouched With headings copy round-trips exactly, group indents included', () => {
    const text = sessionToLinkList(SESSION, strings);
    expect(text).toContain('    - Q3 | plan');
    expect(rowsToText(rowsFromText(text), 'with-headings')).toBe(text);
  });

  test('a title cleared to nothing copies as its address, in either layout', () => {
    const rows = [link(0, 'https://a.example/', '   ')];
    expect(rowsToText(rows, 'links-only')).toBe('https://a.example/');
    expect(rowsToText(rows, 'with-headings')).toBe('- https://a.example/');
  });

  test('notes copy as their text, between links in order', () => {
    expect(
      rowsToText(
        [note(0, 'For Friday:'), link(1, 'https://a.example/', 'A')],
        'links-only'
      )
    ).toBe('For Friday:\nhttps://a.example/ | A');
  });

  test('trailing blank lines are dropped, an inner blank line is a note', () => {
    expect(rowsFromText('https://a.example/ | A\n\nNote\n\n')).toEqual([
      link(0, 'https://a.example/', 'A'),
      note(1, ''),
      note(2, 'Note'),
    ]);
  });

  test('moveRow moves down, up, in place, and clamps out of range', () => {
    const rows = [note(0, 'a'), note(1, 'b'), note(2, 'c')];
    const texts = (r: EditRow[]) =>
      r.map((x) => (x.kind === 'note' ? x.text : ''));
    expect(texts(moveRow(rows, 0, 2))).toEqual(['b', 'c', 'a']);
    expect(texts(moveRow(rows, 2, 0))).toEqual(['c', 'a', 'b']);
    expect(texts(moveRow(rows, 1, 1))).toEqual(['a', 'b', 'c']);
    expect(texts(moveRow(rows, 0, 9))).toEqual(['b', 'c', 'a']);
    expect(texts(moveRow(rows, 2, -1))).toEqual(['c', 'a', 'b']);
  });
});
