import i18next from 'i18next';

import type { RootState } from './store';
import type { tabContainerData } from './slices/tabContainerDataStateSlice';
import {
  shownSessions,
  sortInEffect,
  type SessionSort,
} from '../utils/functions/sessionOrder';

// KAN-1095. The sort this device shows the saved list in.
export const selectSessionSort = (state: RootState): SessionSort =>
  sortInEffect(
    state.settingsDataState.sessionSort,
    state.tabContainerDataState.tabGroups
  );

let last: {
  groups: readonly tabContainerData[];
  sort: SessionSort;
  locale: string;
  shown: tabContainerData[];
} | null = null;

// The saved sessions in the order the list shows them. The same array back
// while nothing it depends on changed, so a selector using it does not
// re-render on every store change.
export function selectShownSessions(state: RootState): tabContainerData[] {
  const groups = state.tabContainerDataState.tabGroups;
  const sort = selectSessionSort(state);
  const locale = i18next.language;
  if (
    last !== null &&
    last.groups === groups &&
    last.sort === sort &&
    last.locale === locale
  ) {
    return last.shown;
  }
  const shown = shownSessions(groups, sort, locale);
  last = { groups, sort, locale, shown };
  return shown;
}
