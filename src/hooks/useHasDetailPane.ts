import { useSelector } from 'react-redux';

import { selectIsSavedSessionFolded } from '../redux/savedSessionFold';
import { isTabView } from '../utils/functions/viewMode';

// Only the tab view folds its detail column away.
export function hasDetailPane(
  isTabViewPage: boolean,
  folded: boolean
): boolean {
  return !(isTabViewPage && folded);
}

export function useHasDetailPane(): boolean {
  const folded = useSelector(selectIsSavedSessionFolded);
  return hasDetailPane(isTabView(), folded);
}
