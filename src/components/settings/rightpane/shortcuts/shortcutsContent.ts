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
        way('Click it: goes to the tab if it’s already open, or opens it'),
        way('Middle-click or {mod}-click it: opens a copy in the background'),
        way('Right-click › Open in new tab, or Open in new window'),
        full('Drag it onto the Currently open panel')
      ),
      item(
        'A saved group',
        way('Click the Open button on its row'),
        way(
          'Middle-click or {mod}-click the Open button: opens it in the background'
        ),
        way('{menu} › Open in new window'),
        full('Drag it onto the Currently open panel')
      ),
      item(
        'A saved window',
        way('Click the Open button on its row'),
        way(
          '{menu} has the other choice: Open in this window, or Open in new window'
        ),
        full(
          'Drag it onto a window in the Currently open panel to add its tabs there, or onto New window'
        )
      ),
      item(
        'A whole session',
        way('Click the Open button on its row, or at the top of the session'),
        way(
          '{menu} has the other choice: Open session in this window, or in a new window'
        ),
        compact(
          'Click the Switch button on its row: closes your open windows, then opens the session'
        )
      ),
      item(
        'An open tab',
        full('Click it in the Currently open panel'),
        full('Search the Currently open panel, then press {Enter}')
      ),
      item(
        'Choose where saved windows open',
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
          'Click Save, or press {Enter} in the name field',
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
        full('Click Save all at the top of the Currently open panel')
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
          'Click Save, or press {Enter} in the name field',
          'both',
          'both',
          'current-window'
        ),
        way('To make Save do this: Settings › Sessions › Default save')
      ),
      item(
        'One open window or group',
        full('Click Save on its row in the Currently open panel'),
        full('Drag it onto a session, or onto New session')
      ),
      item('One open tab', full('Drag it onto a session, or onto New session')),
      item(
        'Name the session',
        way('Type in the “Name the new session” field, then save')
      ),
      item(
        'Replace a saved window',
        way('{menu} › Replace with current window')
      ),
      item(
        'Replace a whole session',
        way(
          'Click the Replace button on its row: saves your open windows in its place'
        )
      ),
      item(
        'Add the current window',
        way('Click Add current window at the top of the session')
      ),
      item(
        'Add the current tab',
        compact('Click Add current tab on the row of a saved window or group')
      ),
    ],
  },
  {
    heading: 'Move and copy',
    items: [
      item(
        'Reorder',
        way('Drag sessions, windows, groups and tabs'),
        way(
          'Click the sort icon at the top of the list to put sessions in order'
        )
      ),
      item(
        'Move to another session',
        way('Drag it onto that session in the list'),
        way(
          'Drag it over the session and wait until it opens, then drop it where you want'
        )
      ),
      item(
        'Move into a new window',
        way('Drag it onto New window at the top of the session')
      ),
      item('Start a new session', way('Drag it onto New session')),
      item(
        'Copy instead of move',
        way(
          'Hold {copy} as you start dragging. A + on what you drag means it copies.'
        )
      ),
      item(
        'Move open tabs between windows',
        full(
          'Drag them in the Currently open panel. Hold {copy} as you start dragging to copy instead.'
        )
      ),
      item('Cancel a drag', way('Press {Esc} while dragging')),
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
      item(
        'Save or cancel the new name',
        way('Press {Enter} to save, or {Esc} to cancel')
      ),
    ],
  },
  {
    heading: 'Delete and undo',
    items: [
      item(
        'A saved tab',
        way('Point at it, then click the trash icon'),
        way('Right-click › Delete tab')
      ),
      item(
        'A group or window',
        way('{menu} › Delete window or Delete tab group')
      ),
      item(
        'A session',
        way('{menu} › Delete session'),
        way('Click its row, then press {backspace}')
      ),
      item(
        'Close open tabs, groups or windows',
        full('Click × on a tab, or {menu} › Close window or Close group')
      ),
      item(
        'Undo',
        way('{mod}{Z}'),
        way(
          'Click the undo arrow at the top of the list, or Undo on the message that appears'
        )
      ),
      item(
        'Redo',
        way('{mod}{shift}{Z}', 'both', 'mac'),
        way('{mod}{Y} or {mod}{shift}{Z}', 'both', 'other'),
        way('Click the redo arrow at the top of the list')
      ),
      item('Bring back a deleted session', way('Settings › Recently deleted')),
    ],
  },
  {
    heading: 'Find',
    items: [
      item(
        'Search your sessions',
        way(
          'Press {/} or click the search field. It matches names, tab titles and links.'
        )
      ),
      item(
        'Search open tabs',
        full(
          'Click in the Currently open panel, then press {/} to search it. Press {↓} to move into the results, or {Enter} to go to the first tab.'
        )
      ),
      item('Clear a search', way('Press {Esc} or click × in the field')),
    ],
  },
  {
    heading: 'Organize',
    items: [
      item(
        'Sort sessions',
        way(
          'Click the sort icon at the top of the list: by date edited, date created, name or tab count'
        )
      ),
      item('Sort tabs', way('{menu} › Sort tabs by site')),
      item(
        'Collapse windows',
        way('Click the arrow next to a window’s name'),
        way('Click Collapse all windows at the top of the session')
      ),
      item('Change a group’s color', way('Click its color strip')),
      item('Remove duplicate tabs', way('{menu} › Remove duplicate tabs')),
      item('End a split view', way('Right-click › End split view')),
      item(
        'Resize the panes',
        full('Drag the line between the panels. Double-click it to reset.')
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
      item(
        'Change what you copied',
        way('Click Edit on the “links copied” message')
      ),
      item('Make a PDF', way('{menu} › Save as PDF…')),
    ],
  },
  {
    heading: 'Get around',
    items: [
      item(
        'Open the full view',
        compact('Click the full view icon at the top of the list'),
        way('Press {cmd:open-full-view} anywhere in Chrome')
      ),
      item(
        'Open the compact view',
        way(
          'Press {cmd:open-compact-view} anywhere in Chrome. Press it again to close it.'
        )
      ),
      item(
        'The toolbar icon’s menu',
        way(
          'Right-click the Tab Keeper icon in Chrome’s toolbar: full view, compact view, Settings, Help, Share feedback'
        )
      ),
      item(
        'Menus from the keyboard',
        // Shift+F10 is the Windows, Linux and ChromeOS menu key; a Mac has none.
        way(
          'Press {shift}{F10} on a row to open its menu. Arrow keys move, {Esc} closes.',
          'both',
          'other'
        )
      ),
      item('Change the keyboard shortcuts', way('Settings › Quick access')),
    ],
  },
];
