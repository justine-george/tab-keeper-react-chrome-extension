import type { tabContainerData } from '../../redux/slices/tabContainerDataStateSlice';
import { contentInstant, createdInstant } from './mergeTabData';
import { nameCollator } from './nameCollator';

// KAN-1095. The order the saved list is shown in, picked per device. The
// first four are live: the list keeps to them as sessions change. 'yours' is
// the order drags made, stored as ranks, which sync.
export type SessionSort = 'edited' | 'created' | 'name' | 'tabCount' | 'yours';

export const SESSION_SORTS: readonly SessionSort[] = [
  'edited',
  'created',
  'name',
  'tabCount',
  'yours',
];

// A stored pick, else none: stored settings are unvalidated.
export const asSessionSort = (value: unknown): SessionSort | null =>
  SESSION_SORTS.find((sort) => sort === value) ?? null;

// Each sort's name as the menu shows it: a translation key.
export const SORT_LABEL: Record<SessionSort, string> = {
  edited: 'Date edited',
  created: 'Date created',
  name: 'Name',
  tabCount: 'Tab count',
  yours: 'Your order',
};

// The live sorts the sort button marks with a dot: a rule other than the
// default is ordering the list. Your order is the user's own doing.
export const isMarkedSort = (sort: SessionSort): boolean =>
  sort === 'created' || sort === 'name' || sort === 'tabCount';

// The sort in effect when this device never picked one: what the list showed
// before sorts were live. Any rank means a sort or a drag pinned the list.
export function sortInEffect(
  picked: SessionSort | null,
  groups: readonly tabContainerData[]
): SessionSort {
  if (picked !== null) return picked;
  return groups.some((g) => g.rank !== undefined) ? 'yours' : 'edited';
}

const compareIds = (a: string, b: string): number =>
  a < b ? -1 : a > b ? 1 : 0;

// The sessions in the order `sort` shows them. tabGroupId breaks ties, so two
// devices showing the same data in the same sort agree.
export function shownSessions(
  groups: readonly tabContainerData[],
  sort: SessionSort,
  locale: string
): tabContainerData[] {
  // As stored: the reducers and the merge keep the array in rank order.
  if (sort === 'yours') return [...groups];
  const collator = sort === 'name' ? nameCollator(locale) : null;
  const key = (a: tabContainerData, b: tabContainerData): number => {
    if (collator !== null) return collator.compare(a.title, b.title);
    if (sort === 'created') return createdInstant(b) - createdInstant(a);
    if (sort === 'tabCount') return b.tabCount - a.tabCount;
    return contentInstant(b) - contentInstant(a);
  };
  return [...groups].sort(
    (a, b) => key(a, b) || compareIds(a.tabGroupId, b.tabGroupId)
  );
}
