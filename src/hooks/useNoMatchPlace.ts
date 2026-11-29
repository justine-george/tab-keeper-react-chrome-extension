import { useSelector } from 'react-redux';

import type { RootState } from '../redux/store';
import { filterTabGroups } from '../utils/functions/local';
import { useHasDetailPane } from './useHasDetailPane';
import { useSavedSearch } from './useSavedSearch';

export interface NoMatchPlace {
  // The trimmed query.
  query: string;
  // Where the no-match block draws: the detail pane when one is drawn, else the
  // list; null when something matches or nothing is typed.
  place: 'detail' | 'list' | null;
}

// Both panes read this, so exactly one of them draws the block.
export function useNoMatchPlace(): NoMatchPlace {
  const { text, term, isSearching } = useSavedSearch();
  const tabGroups = useSelector(
    (state: RootState) => state.tabContainerDataState.tabGroups
  );
  const hasTabGroupsPermission = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );
  const hasDetailPane = useHasDetailPane();

  const matchesNothing =
    isSearching &&
    term !== null &&
    filterTabGroups(term, tabGroups, hasTabGroupsPermission).length === 0;
  if (!matchesNothing) return { query: text.trim(), place: null };

  return { query: text.trim(), place: hasDetailPane ? 'detail' : 'list' };
}
