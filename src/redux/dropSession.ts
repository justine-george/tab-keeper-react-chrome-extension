import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import i18next from 'i18next';

import type { RootState } from './store';
import { dropOnTopMoved } from './dropOnTop';
import { sessionDrop } from './dropSpecs';
import { selectSessionSort } from './shownSessions';
import { noteSortSwitch } from './sortSwitchSteps';
import { showToast } from './slices/globalStateSlice';
import { setSessionSort } from './slices/settingsDataStateSlice';
import { TOAST_MESSAGES } from '../utils/constants/common';
import { SORT_LABEL } from '../utils/functions/sessionOrder';

// KAN-1095. A session dropped in the list. Under a sort, the drop starts Your
// order from the order shown, says so, and its undo puts the sort back.
export const dropSession =
  (
    tabGroupId: string,
    toIndex: number
  ): ThunkAction<void, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const sort = selectSessionSort(getState());
    if (sort === 'yours') {
      dispatch(dropOnTopMoved(sessionDrop(tabGroupId, toIndex)));
      return;
    }
    const moved = dispatch(
      dropOnTopMoved(
        sessionDrop(tabGroupId, toIndex, { sort, locale: i18next.language })
      )
    );
    if (!moved) return;
    const step = getState().undoRedo.present.savedStepId ?? null;
    dispatch(setSessionSort('yours'));
    if (step !== null) noteSortSwitch(step, sort);
    void dispatch(
      showToast({
        toastText: TOAST_MESSAGES.SESSIONS_STAY_WHERE_DRAGGED,
        // The menu's own name for it, translated as the toast draws: $t({{order}}).
        toastParams: { order: SORT_LABEL[sort] },
        announcesSavedChange: true,
        announcesStep: step,
      })
    );
  };
