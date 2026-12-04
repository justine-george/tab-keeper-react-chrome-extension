import type { CaptureScope } from '../../../../utils/functions/capture';

// KAN-1066. Settings › Shortcuts & gestures: every way to do a thing, by task.
// Each way was proven in code and e2e (ledgers/2026-12-04-shortcuts-proof.md).

// Where a way shows: both views, the full view only, or the compact view only.
export type WayView = 'both' | 'full' | 'compact';
export type WayPlatform = 'both' | 'mac' | 'other';

export interface Way {
  // An i18n key (its English). {tokens} draw as keycaps, see keycaps.ts.
  text: string;
  view: WayView;
  platform: WayPlatform;
  // Show this way only while Settings › Sessions › Default save is this scope.
  defaultSave?: CaptureScope;
}
export interface ShortcutItem {
  what: string;
  ways: readonly Way[];
}
export interface ShortcutTask {
  heading: string;
  items: readonly ShortcutItem[];
}

const way = (
  text: string,
  view: WayView = 'both',
  platform: WayPlatform = 'both',
  defaultSave?: CaptureScope
): Way =>
  defaultSave
    ? { text, view, platform, defaultSave }
    : { text, view, platform };
const full = (text: string): Way => way(text, 'full');
const compact = (text: string): Way => way(text, 'compact');
const item = (what: string, ...ways: Way[]): ShortcutItem => ({ what, ways });

export const SHORTCUT_TASKS: readonly ShortcutTask[] = [
  {
    heading: 'Open',
    items: [
      item(
        'A saved tab',
        way('Click it: it switches to the tab if it’s open, or opens it'),
        way('Middle-click or {mod}-click: a new copy in the background'),
        way('Right-click › Open in new tab, or Open in new window'),
        full('Drag it onto Currently open')
      ),
      item(
        'A saved group',
        way('Open on its row'),
        way('{mod}-click or middle-click Open: in the background'),
        way('{menu} › Open in new window'),
        full('Drag it onto Currently open')
      ),
      item(
        'A saved window',
        way('Open on its row'),
        way(
          "{menu} › Open in this window or Open in new window, whichever Open doesn't do"
        ),
        full('Drag it onto an open window to add its tabs, or onto New window')
      ),
      item(
        'A whole session',
        way('Open on its row or in its header'),
        way('{menu} › open it the other way'),
        compact('Switch closes your windows and opens it')
      ),
      item(
        'An open tab',
        full('Click it in Currently open'),
        full('Search open tabs, then {Enter}')
      ),
      item(
        'Where saved windows open',
        way('Settings › Sessions › Open saved windows')
      ),
    ],
  },
  {
    heading: 'Save',
    items: [
      item(
        'All open windows',
        way(
          'Save, or {Enter} in the name field',
          'both',
          'both',
          'all-windows'
        ),
        way(
          '{menu} next to Save › Save all open windows as a session',
          'both',
          'both',
          'current-window'
        ),
        full('Save all in the Currently open header')
      ),
      item(
        'The current window',
        way(
          '{menu} next to Save › Save current window as a session',
          'both',
          'both',
          'all-windows'
        ),
        way(
          'Save, or {Enter} in the name field',
          'both',
          'both',
          'current-window'
        ),
        way('Make it what Save does: Settings › Sessions › Default save')
      ),
      item(
        'One open window or group',
        full('Save on its row in Currently open'),
        full('Drag it onto a session, or onto New session')
      ),
      item('One open tab', full('Drag it onto a session, or onto New session')),
      item('Name it', way('Type a name before you save')),
      item(
        'Replace a saved window',
        way('{menu} › Replace with current window')
      ),
      item('Replace a whole session', way('Replace on its row')),
      item(
        'Add the current window',
        way('Add current window in the session’s header')
      ),
      item(
        'Add the current tab',
        compact('Add current tab on a saved window or group')
      ),
    ],
  },
  {
    heading: 'Move and copy',
    items: [
      item(
        'Reorder',
        way('Drag sessions, windows, groups and tabs'),
        way('Sort in the header orders sessions for you')
      ),
      item(
        'Move to another session',
        way('Drop it on that session in the list'),
        way('Rest on the session to open it, then drop it where you want')
      ),
      item(
        'Move into a new window',
        way('Drop it on New window in the session’s header')
      ),
      item('Start a new session', way('Drop it on New session')),
      item(
        'Copy instead of move',
        way('Hold {copy} as you start the drag. A + shows on what you carry.')
      ),
      item(
        'Move open tabs between windows',
        full(
          'Drag them in Currently open. Hold {copy} as you start the drag to duplicate.'
        )
      ),
      item('Cancel a drag', way('{Esc}')),
    ],
  },
  {
    heading: 'Rename',
    items: [
      item(
        'A session, window or group',
        way('Click its title'),
        way('{menu} › Rename')
      ),
      item('A saved tab', way('Right-click › Rename tab')),
      item('Finish', way('{Enter} saves, {Esc} cancels')),
    ],
  },
  {
    heading: 'Delete and undo',
    items: [
      item(
        'A saved tab',
        way('The bin on its row'),
        way('Right-click › Delete tab')
      ),
      item(
        'A group or window',
        way('{menu} › Delete window or Delete tab group')
      ),
      item(
        'A session',
        way('{menu} › Delete session'),
        way('{backspace} after you click its row')
      ),
      item(
        'Close open tabs, groups or windows',
        full('× on a tab, or {menu} › Close window or Close group')
      ),
      item(
        'Undo',
        way('{mod}{Z}'),
        way('Undo in the header, or on the message that appears')
      ),
      item(
        'Redo',
        way('{mod}{shift}{Z}', 'both', 'mac'),
        way('{mod}{Y}, or {mod}{shift}{Z}', 'both', 'other'),
        way('Redo in the header')
      ),
      item('Bring back a deleted session', way('Settings › Recently deleted')),
    ],
  },
  {
    heading: 'Find',
    items: [
      item(
        'Search your sessions',
        way('{/}, or the search field. It matches names, titles and links.')
      ),
      item(
        'Search open tabs',
        full(
          '{/} in Currently open. {↓} goes to the results, {Enter} switches to the first.'
        )
      ),
      item('Clear a search', way('{Esc}, or × in the field')),
    ],
  },
  {
    heading: 'Organize',
    items: [
      item(
        'Sort sessions',
        way('Sort in the header: date edited, date created, name or tab count')
      ),
      item('Sort tabs', way('{menu} › Sort tabs by site')),
      item(
        'Fold windows',
        way('The arrow by a window'),
        way('Collapse all windows in the session’s header')
      ),
      item('Change a group’s color', way('Click its color strip')),
      item('Remove duplicate tabs', way('{menu} › Remove duplicate tabs')),
      item('End a split view', way('Right-click › End split view')),
      item(
        'Resize the panes',
        full('Drag the edge. Double-click it to reset.')
      ),
    ],
  },
  {
    heading: 'Share',
    items: [
      item(
        'Copy links',
        way('{menu} › Copy all links'),
        way('Right-click a tab › Copy link')
      ),
      item('Change what you copied', way('Edit on the “links copied” message')),
      item('Make a PDF', way('{menu} › Save as PDF…')),
    ],
  },
  {
    heading: 'Get around',
    items: [
      item(
        'Open the full view',
        compact('The full view button in the header'),
        way('{cmd:open-full-view} anywhere in Chrome')
      ),
      item(
        'Open the compact view',
        way(
          '{cmd:open-compact-view} anywhere in Chrome. Press it again to close.'
        )
      ),
      item(
        'The toolbar icon’s menu',
        way(
          'Right-click it: full view, compact view, Settings, Help, Share feedback'
        )
      ),
      item(
        'Menus from the keyboard',
        // Shift+F10 is the Windows, Linux and ChromeOS menu key; a Mac has none.
        way(
          '{shift}{F10} opens a row’s menu. Arrows move, {Esc} closes.',
          'both',
          'other'
        )
      ),
      item('Change Chrome shortcuts', way('Settings › Quick access')),
    ],
  },
];
