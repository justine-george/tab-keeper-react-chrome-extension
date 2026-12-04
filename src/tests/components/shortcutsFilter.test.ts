import { describe, expect, test } from 'vitest';

import { filterTasks } from '../../components/settings/rightpane/shortcuts/filterTasks';
import type { ShortcutTask } from '../../components/settings/rightpane/shortcuts/shortcutsContent';

// KAN-1066. The page's search keeps the items whose heading, name or ways contain the text.

const way = (text: string) =>
  ({ text, view: 'both', platform: 'both' }) as const;
const TASKS: readonly ShortcutTask[] = [
  {
    heading: 'Move and copy',
    items: [
      {
        what: 'Copy a tab',
        ways: [way('Hold {copy} as you drop'), way('Drag it')],
      },
      { what: 'Move a tab', ways: [way('Drag it')] },
    ],
  },
  {
    heading: 'Open',
    items: [{ what: 'Open a session', ways: [way('Double-click (it opens)')] }],
  },
];
const ctrl = (key: string) => key.replace('{copy}', 'Ctrl');
const option = (key: string) => key.replace('{copy}', '⌥');
const whats = (tasks: readonly ShortcutTask[]) =>
  tasks.flatMap((task) => task.items.map((i) => i.what));

describe('filterTasks', () => {
  test('a straight or curly apostrophe in the query or the way matches either', () => {
    const tasks: readonly ShortcutTask[] = [
      {
        heading: 'H',
        items: [{ what: 'Color', ways: [way('Click a group’s strip')] }],
      },
    ];
    expect(whats(filterTasks(tasks, "group's", ctrl))).toEqual(['Color']);
    expect(whats(filterTasks(tasks, 'group’s', ctrl))).toEqual(['Color']);
    const straight: readonly ShortcutTask[] = [
      {
        heading: 'H',
        items: [{ what: 'Color', ways: [way("Click a group's strip")] }],
      },
    ];
    expect(whats(filterTasks(straight, 'group’s', ctrl))).toEqual(['Color']);
  });

  test('an empty or blank query returns every task', () => {
    expect(filterTasks(TASKS, '', ctrl)).toEqual(TASKS);
    expect(filterTasks(TASKS, '   ', ctrl)).toEqual(TASKS);
  });

  test('matches a substring of an item name, any case', () => {
    expect(whats(filterTasks(TASKS, 'SESSION', ctrl))).toEqual([
      'Open a session',
    ]);
  });

  test('a heading match keeps the whole task', () => {
    expect(whats(filterTasks(TASKS, 'move and', ctrl))).toEqual([
      'Copy a tab',
      'Move a tab',
    ]);
  });

  test('an item match keeps that item with all its ways', () => {
    const [task] = filterTasks(TASKS, 'copy a', ctrl);
    expect(task.items).toHaveLength(1);
    expect(task.items[0].ways).toHaveLength(2);
  });

  test('a way match keeps its item', () => {
    expect(whats(filterTasks(TASKS, 'as you drop', ctrl))).toEqual([
      'Copy a tab',
    ]);
  });

  test('( and ? match as plain text and do not throw', () => {
    expect(whats(filterTasks(TASKS, '(', ctrl))).toEqual(['Open a session']);
    expect(filterTasks(TASKS, '?', ctrl)).toEqual([]);
  });

  test('ctrl matches the copy way when it renders as Ctrl, and ⌥ when it renders as ⌥', () => {
    expect(whats(filterTasks(TASKS, 'ctrl', ctrl))).toEqual(['Copy a tab']);
    expect(filterTasks(TASKS, 'ctrl', option)).toEqual([]);
    expect(whats(filterTasks(TASKS, '⌥', option))).toEqual(['Copy a tab']);
  });

  test('a query that matches nothing returns none', () => {
    expect(filterTasks(TASKS, 'zzqx', ctrl)).toEqual([]);
  });

  test('searches the plain text, not the key', () => {
    expect(filterTasks(TASKS, '{copy}', ctrl)).toEqual([]);
  });
});
