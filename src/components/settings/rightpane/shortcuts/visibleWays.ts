import type { CaptureScope } from '../../../../utils/functions/capture';
import type { ShortcutItem, ShortcutTask, Way } from './shortcutsContent';

export type ViewTag = 'Full view' | 'Compact view';

/** The ways of one item that apply here, each tagged when it belongs to the other view. */
export function visibleWays(
  item: ShortcutItem,
  isFullView: boolean,
  isMac: boolean,
  defaultSave: CaptureScope
): { way: Way; tag: ViewTag | null }[] {
  const shown: { way: Way; tag: ViewTag | null }[] = [];
  for (const way of item.ways) {
    if (way.platform === (isMac ? 'other' : 'mac')) continue;
    if (way.defaultSave && way.defaultSave !== defaultSave) continue;

    if (way.view === 'compact' && isFullView) continue;
    const tag =
      way.view === 'full' && !isFullView
        ? 'Full view'
        : way.view === 'compact'
          ? 'Compact view'
          : null;
    shown.push({ way, tag });
  }
  return shown;
}

/** The tasks that still have an item, each item with the ways that apply here. */
export function visibleTasks(
  tasks: readonly ShortcutTask[],
  isFullView: boolean,
  isMac: boolean,
  defaultSave: CaptureScope
) {
  return tasks
    .map((task) => ({
      heading: task.heading,
      items: task.items
        .map((item) => ({
          item,
          ways: visibleWays(item, isFullView, isMac, defaultSave),
        }))
        .filter(({ ways }) => ways.length > 0),
    }))
    .filter((task) => task.items.length > 0);
}
