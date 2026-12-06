import { describe, expect, test } from 'vitest';

import { UNSET_WAY } from '../../components/settings/rightpane/shortcuts/keycaps';
import { SHORTCUT_TASKS } from '../../components/settings/rightpane/shortcuts/shortcutsContent';
import { dictFor, localeDicts } from '../setup/localeT';

// KAN-1066. A Shortcuts & gestures way that names a button, menu item or
// Settings row must use that locale's own label for it, or the user looks for
// words that aren't on screen. Each way maps to the keys of the labels it names.
const NAMES: Record<string, readonly string[]> = {
  'Drag it onto the Currently open panel': ['Open now'],
  'Right-click › Open in new tab, or Open in new window': [
    'Open in new tab',
    'Open in new window',
  ],
  'Click the Open button on its row': ['Open'],
  'Middle-click or {mod}-click the Open button: opens it in the background': [
    'Open',
  ],
  '{menu} › Open in new window': ['Open in new window'],
  '{menu} has the other choice: Open in this window, or Open in new window': [
    'Open in this window',
    'Open in new window',
    'Open',
  ],
  'Drag it onto a session, or onto New session': ['CarryNewSessionTarget'],
  'Drag it onto a window in the Currently open panel to add its tabs there, or onto New window':
    ['CarryNewWindowTarget'],
  'Click the Open button on its row, or at the top of the session': ['Open'],
  'Click the Switch button on its row: closes your open windows, then opens the session':
    ['Switch'],
  'Click it in the Currently open panel': ['Open now'],
  'Click Save, or press {Enter} in the name field': ['Save'],
  '{menu} next to Save › Save all open windows as a session': [
    'Save',
    'Save every open window as a session',
  ],
  'Click Save all at the top of the Currently open panel': [
    'SaveAllShort',
    'Open now',
  ],
  '{menu} next to Save › Save current window as a session': [
    'Save',
    'Save current window as a session',
  ],
  'Click Save on its row in the Currently open panel': ['Save', 'Open now'],
  '{menu} › Replace with current window': ['Replace with current window'],
  'Click the Replace button on its row: saves your open windows in its place': [
    'Replace',
  ],
  'Click Add current window at the top of the session': ['Add window'],
  'Click Add current tab on the row of a saved window or group': [
    'Add current tab',
  ],
  'Drag it onto New window at the top of the session': ['CarryNewWindowTarget'],
  'Drag it onto New session': ['CarryNewSessionTarget'],
  'Drag them in the Currently open panel. Hold {copy} as you start dragging to copy instead.':
    ['Open now'],
  '{menu} › Rename': ['Rename'],
  'Right-click › Rename tab': ['Rename tab'],
  'Right-click › Delete tab': ['Delete tab'],
  '{menu} › Delete window or Delete tab group': [
    'Delete window',
    'Delete tab group',
  ],
  '{menu} › Delete session': ['Delete session'],
  'Click × on a tab, or {menu} › Close window or Close group': [
    'Close window',
    'Close group',
  ],
  'Click the undo arrow at the top of the list, or Undo on the message that appears':
    ['Undo'],
  // An icon, named by its look; its tooltip is the only label.
  'Click the redo arrow at the top of the list': [],
  'Click in the Currently open panel, then press {/} to search it. Press {↓} to move into the results, or {Enter} to go to the first tab.':
    ['Open now'],
  '{menu} › Sort tabs by site': ['Sort tabs by site'],
  'Click Collapse all windows at the top of the session': [
    'Collapse all windows',
  ],
  'Right-click › End split view': ['End split view'],
  '{menu} › Copy all links': ['Copy all links'],
  'Right-click a tab › Copy link': ['Copy link'],
  'Click Edit on the “links copied” message': ['Edit'],
  // The session menu's item (sessionMenuItems.ts), not the export page's button.
  '{menu} › Save as PDF…': ['Save session as PDF'],
  'Right-click the Tab Keeper icon in Chrome’s toolbar: full view, compact view, Settings, Help, Share feedback':
    ['Full view', 'Compact view', 'Settings', 'Help', 'Share feedback'],
};

// Inside a list the two views read in lower case, as en's "full view, compact view" does.
const LOWER_IN_A_LIST = new Set(['Full view', 'Compact view']);

// ru declines a drop target after "на": «Новая сессия» reads «Новую сессию».
const DECLINED: Partial<Record<string, Record<string, string>>> = {
  ru: { CarryNewSessionTarget: 'Новую сессию' },
};

// Settings paths read Settings › Section › Row, each part as shown.
const PATHS: Record<string, readonly string[]> = {
  'Settings › Sessions › Open saved windows': [
    'Sessions',
    'Open saved windows',
  ],
  'To make Save do this: Settings › Sessions › Default save': [
    'Sessions',
    'Default save',
  ],
  'Settings › Recently deleted': ['Recently deleted'],
  'Settings › Quick access': ['Quick access'],
};

const ways = new Set(
  SHORTCUT_TASKS.flatMap((task) =>
    task.items.flatMap((item) => item.ways.map((w) => w.text))
  )
);

test('every mapped way is on the page, so none is checked against nothing', () => {
  const stale = [...Object.keys(NAMES), ...Object.keys(PATHS)].filter(
    (key) => !ways.has(key)
  );
  expect(stale).toEqual([]);
});

describe.each(localeDicts)('%s', (lang, dict) => {
  test.each(Object.entries(NAMES))('%s names its labels', (key, labels) => {
    for (const label of labels) {
      const shown = dict[label];
      expect(shown, `${lang} has no ${label}`).toBeTruthy();
      const expected = DECLINED[lang]?.[label] ?? shown ?? '';
      const value = dict[key] ?? '';
      if (LOWER_IN_A_LIST.has(label)) {
        expect(value.toLowerCase(), label).toContain(expected.toLowerCase());
      } else {
        expect(value, label).toContain(expected);
      }
    }
  });

  // Shown in place of a way whose Chrome shortcut is cleared (keycaps.ts).
  test('the Not set line says Not set and names Settings › Quick access', () => {
    const value = dict[UNSET_WAY] ?? '';
    expect(value).toContain(dict['Not set']);
    expect(value).toContain([dict.Settings, dict['Quick access']].join(' › '));
  });

  test.each(Object.entries(PATHS))(
    '%s names its Settings path',
    (key, parts) => {
      const path = [dict.Settings, ...parts.map((p) => dict[p])].join(' › ');
      expect(dict[key]).toContain(path);
    }
  );
});

test('en itself passes, so the labels are the ones the app shows', () => {
  const en = dictFor('en');
  expect(en['Open now']).toBe('Currently open');
  expect(en['Save every open window as a session']).toBe(
    'Save all open windows as a session'
  );
});
