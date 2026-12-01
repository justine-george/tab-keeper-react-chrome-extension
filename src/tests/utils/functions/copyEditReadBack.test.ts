import { describe, expect, test } from 'vitest';

import { buildSession } from '../../fixtures/sessionFixture';
import {
  countLinks,
  readBack,
  readBackHtml,
} from '../../../utils/functions/copyEditReadBack';
import {
  linksOnlyHtml,
  linksOnlyList,
  sessionToLinkList,
  type LinkListStrings,
} from '../../../utils/functions/sessionExportHtml';
import type { tabData } from '../../../redux/slices/tabContainerDataStateSlice';

// KAN-1051. Edit on the links-copied toast: the text in the box is read back
// into links and text lines on Copy.

const tab = (overrides: Partial<tabData> = {}): tabData => ({
  tabId: 't',
  favicon: '',
  title: 'Example Domain',
  url: 'https://example.com/',
  ...overrides,
});

// A web tab, a chrome:// tab (text in the rich copy), a tab with no title, a
// title with markup, and a group: every shape the copy writes.
const TABS: tabData[] = [
  tab({
    tabId: 'a',
    title: 'Ryokan near Gion',
    url: 'https://ryokan.example/gion',
  }),
  tab({ tabId: 'b', title: 'Extensions', url: 'chrome://extensions/' }),
  tab({ tabId: 'c', title: '', url: 'https://bus.example/pass' }),
  tab({
    tabId: 'd',
    title: 'Tom & Jerry <3',
    url: 'https://ramen.example/?a=1&b=2',
    chromeGroupId: 'g1',
  }),
  tab({
    tabId: 'e',
    title: 'Nishiki Market',
    url: 'https://nishiki.example/',
    chromeGroupId: 'g1',
  }),
];

const strings: LinkListStrings = {
  windowNumbered: (number: number) => `Window ${number}`,
  tabCountLabel: (count) => `${count} ${count === 1 ? 'Tab' : 'Tabs'}`,
  countsLabel: '2 Windows · 6 Tabs',
  locale: 'en',
};

const SESSION = buildSession({
  title: 'Weekend in Kyoto',
  windowCount: 2,
  tabCount: 6,
  windows: [
    {
      windowId: 'w1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 5,
      title: 'Hotels',
      tabs: TABS,
      chromeTabGroups: [{ groupId: 'g1', title: 'Food', color: 'orange' }],
    },
    {
      windowId: 'w2',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 1,
      title: '',
      tabs: [
        tab({ tabId: 'f', title: 'Weather', url: 'https://weather.example/' }),
      ],
    },
  ],
});

const links = (text: string) =>
  readBack(text).flatMap((line) =>
    line.kind === 'link' ? [[line.url, line.title]] : []
  );

describe('reading edited copy text back (KAN-1051)', () => {
  test('a Links only copy reads back to the same rich list', () => {
    const lines = readBack(linksOnlyList(TABS));
    expect(readBackHtml(lines)).toBe(linksOnlyHtml(TABS));
    expect(countLinks(lines)).toBe(TABS.length);
  });

  test('a With headings copy reads back one link per tab', () => {
    const text = sessionToLinkList(SESSION, strings);
    const lines = readBack(text);
    expect(countLinks(lines)).toBe(6);
    expect(links(text)).toContainEqual([
      'https://ryokan.example/gion',
      'Ryokan near Gion',
    ]);
    expect(links(text)).toContainEqual([
      'https://bus.example/pass',
      'https://bus.example/pass',
    ]);
    // Headings stay text.
    expect(lines[0]).toEqual({ kind: 'text', text: 'Weekend in Kyoto' });
  });

  test('a note line and a broken address are text', () => {
    expect(readBack('Reading for Friday:\nhttps//x.example | X')).toEqual([
      { kind: 'text', text: 'Reading for Friday:' },
      { kind: 'text', text: 'https//x.example | X' },
    ]);
  });

  test('javascript and data addresses are never links', () => {
    const text = 'javascript:alert(1) | x\ndata:text/html,<b>';
    expect(countLinks(readBack(text))).toBe(0);
    expect(readBackHtml(readBack(text))).toBe(
      'javascript:alert(1) | x<br>data:text/html,&lt;b&gt;'
    );
  });

  // The regex lets `javascript://…` through as a link line; linkHtmlFor is the barrier.
  test('a javascript:// line counts as a link but never pastes as one', () => {
    const lines = readBack('javascript://%0Aalert(1) | Click me');
    expect(countLinks(lines)).toBe(1);
    expect(readBackHtml(lines)).not.toContain('href');
    expect(readBackHtml(lines)).toBe('Click me (javascript://%0Aalert(1))');
  });

  test('a quote in an address cannot leave its href', () => {
    expect(readBackHtml(readBack('https://x.example/"onmouseover=1 | T'))).toBe(
      '<a href="https://x.example/&quot;onmouseover=1">T</a>'
    );
  });

  test('markup in a title is escaped', () => {
    expect(
      readBackHtml(readBack('https://a.example | <img src=x onerror=1>'))
    ).toBe('<a href="https://a.example">&lt;img src=x onerror=1&gt;</a>');
  });

  test('a title holding " | " keeps it: the split is at the first one after the address', () => {
    expect(links('https://a.example | Q3 | plan')).toEqual([
      ['https://a.example', 'Q3 | plan'],
    ]);
  });

  test('CRLF and trailing spaces do not stop a line being a link', () => {
    expect(links('https://a.example | A \r\nhttps://b.example  ')).toEqual([
      ['https://a.example', 'A'],
      ['https://b.example', 'https://b.example'],
    ]);
  });

  test('an empty title is the address', () => {
    expect(links('https://a.example | \nhttps://b.example |    ')).toEqual([
      ['https://a.example', 'https://a.example'],
      ['https://b.example', 'https://b.example'],
    ]);
  });

  test('a title line with no address under it is text', () => {
    expect(readBack('- Just a note\nmore text')).toEqual([
      { kind: 'text', text: '- Just a note' },
      { kind: 'text', text: 'more text' },
    ]);
  });

  test('indentation in a text line survives into the rich copy', () => {
    expect(readBackHtml(readBack('  Food (2 Tabs)'))).toBe(
      '&nbsp;&nbsp;Food (2 Tabs)'
    );
  });

  test('empty text has no links', () => {
    expect(countLinks(readBack(''))).toBe(0);
    expect(readBackHtml(readBack(''))).toBe('');
  });

  // KAN-1052. Typed With headings text keeps a group's indent on its links too.
  test('a link line keeps its indent in the rich copy, as a text line does', () => {
    expect(
      readBackHtml(
        readBack('  Food (2 Tabs)\n    - Ramen\n      https://r.example/')
      )
    ).toBe(
      '&nbsp;&nbsp;Food (2 Tabs)<br>&nbsp;&nbsp;&nbsp;&nbsp;<a href="https://r.example/">Ramen</a>'
    );
  });
});
