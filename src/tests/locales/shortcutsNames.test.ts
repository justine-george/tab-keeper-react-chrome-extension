import { describe, expect, test } from 'vitest';

import { SHORTCUT_TASKS } from '../../components/settings/rightpane/shortcuts/shortcutsContent';
import { dictFor, localeDicts } from '../setup/localeT';

// KAN-1066. A Shortcuts & gestures way that names a button, menu item or
// Settings row must use that locale's own label for it, or the user looks for
// words that aren't on screen. Each way maps to the keys of the labels it names.
const NAMES: Record<string, readonly string[]> = {
  'Drag it onto Currently open': ['Open now'],
  'Right-click › Open in new tab, or Open in new window': [
    'Open in new tab',
    'Open in new window',
  ],
  'Open on its row': ['Open'],
  '{mod}-click or middle-click Open: in the background': ['Open'],
  '{menu} › Open in new window': ['Open in new window'],
  "{menu} › Open in this window or Open in new window, whichever Open doesn't do":
    ['Open in this window', 'Open in new window', 'Open'],
  'Drag it onto an open window to add its tabs, or onto New window': [
    'CarryNewWindowTarget',
  ],
  'Open on its row or in its header': ['Open'],
  'Switch closes your windows and opens it': ['Switch'],
  'Click it in Currently open': ['Open now'],
  'Save, or {Enter} in the name field': ['Save'],
  '{menu} next to Save › Save all open windows as a session': [
    'Save',
    'Save every open window as a session',
  ],
  'Save all in the Currently open header': ['SaveAllShort', 'Open now'],
  '{menu} next to Save › Save current window as a session': [
    'Save',
    'Save current window as a session',
  ],
  'Save on its row in Currently open': ['Save', 'Open now'],
  '{menu} › Replace with current window': ['Replace with current window'],
  'Replace on its row': ['Replace'],
  'Add current window in the session’s header': ['Add window'],
  'Add current tab on a saved window or group': ['Add current tab'],
  'Drop it on New window in the session’s header': ['CarryNewWindowTarget'],
  'Drag them in Currently open. Hold {copy} as you start the drag to duplicate.':
    ['Open now'],
  '{menu} › Rename': ['Rename'],
  'Right-click › Rename tab': ['Rename tab'],
  'Right-click › Delete tab': ['Delete tab'],
  '{menu} › Delete window or Delete tab group': [
    'Delete window',
    'Delete tab group',
  ],
  '{menu} › Delete session': ['Delete session'],
  '× on a tab, or {menu} › Close window or Close group': [
    'Close window',
    'Close group',
  ],
  'Undo in the header, or on the message that appears': ['Undo'],
  'Redo in the header': ['Redo'],
  '{/} in Currently open. {↓} goes to the results, {Enter} switches to the first.':
    ['Open now'],
  '{menu} › Sort tabs by site': ['Sort tabs by site'],
  'Collapse all windows in the session’s header': ['Collapse all windows'],
  'Right-click › End split view': ['End split view'],
  '{menu} › Copy all links': ['Copy all links'],
  'Right-click a tab › Copy link': ['Copy link'],
  'Edit on the “links copied” message': ['Edit'],
  '{menu} › Save as PDF…': ['Save as PDF'],
  'Right-click it: full view, compact view, Settings, Help, Share feedback': [
    'Settings',
    'Help',
    'Share feedback',
  ],
};

// Settings paths read Settings › Section › Row, each part as shown.
const PATHS: Record<string, readonly string[]> = {
  'Settings › Sessions › Open saved windows': [
    'Sessions',
    'Open saved windows',
  ],
  'Make it what Save does: Settings › Sessions › Default save': [
    'Sessions',
    'Default save',
  ],
  'Settings › Recently deleted': ['Recently deleted'],
  'Settings › Sync & backup': ['Sync & Backup'],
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
      expect(dict[label], `${lang} has no ${label}`).toBeTruthy();
      expect(dict[key], label).toContain(dict[label]);
    }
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
