import type { CaptureScope } from '../../../../utils/functions/capture';
import type { ShortcutItem, ShortcutTask, Way } from './shortcutsContent';

/** The view whose ways the page lists: the "Ways for" switch (KAN-1079). */
export type WaysView = 'compact' | 'full';

/** The ways of one item that work in `view`, on this platform, with this Default save. */
export function visibleWays(
  item: ShortcutItem,
  view: WaysView,
  isMac: boolean,
  defaultSave: CaptureScope
): Way[] {
  return item.ways.filter(
    (way) =>
      (way.view === 'both' || way.view === view) &&
      way.platform !== (isMac ? 'other' : 'mac') &&
      (!way.defaultSave || way.defaultSave === defaultSave)
  );
}

/** The tasks that still have an item, each item with the ways that work in `view`. */
export function visibleTasks(
  tasks: readonly ShortcutTask[],
  view: WaysView,
  isMac: boolean,
  defaultSave: CaptureScope
): ShortcutTask[] {
  return tasks
    .map((task) => ({
      heading: task.heading,
      items: task.items
        .map((item) => ({
          what: item.what,
          ways: visibleWays(item, view, isMac, defaultSave),
        }))
        .filter(({ ways }) => ways.length > 0),
    }))
    .filter((task) => task.items.length > 0);
}
