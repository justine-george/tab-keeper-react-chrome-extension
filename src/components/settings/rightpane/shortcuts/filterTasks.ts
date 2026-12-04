import type { ShortcutTask } from './shortcutsContent';

/** The tasks and items whose heading, name or ways contain `query`; `plain` is a string as the reader sees it. */
export function filterTasks(
  tasks: readonly ShortcutTask[],
  query: string,
  plain: (key: string) => string
): readonly ShortcutTask[] {
  const needle = query.trim().toLowerCase();
  if (needle === '') return tasks;
  const has = (key: string) => plain(key).toLowerCase().includes(needle);
  const kept: ShortcutTask[] = [];
  for (const task of tasks) {
    if (has(task.heading)) {
      kept.push(task);
      continue;
    }
    const items = task.items.filter(
      (item) => has(item.what) || item.ways.some((way) => has(way.text))
    );
    if (items.length > 0) kept.push({ heading: task.heading, items });
  }
  return kept;
}
