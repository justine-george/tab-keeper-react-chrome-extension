import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { endSavedSessionPeek } from './slices/globalStateSlice';
import { setFoldSavedSessionInTabView } from './slices/settingsDataStateSlice';
import { selectIsSavedSessionFolded } from './savedSessionFold';
import { selectRunHere } from './firstRun';
import { isTabView } from '../utils/functions/viewMode';
import { runPaneMotion } from '../components/home/paneMotion';
import type { RootState } from './store';

// KAN-1038 (his pick 11-29). A save in the folded full view unfolds the saved
// session for good, as its fold button does, so the new session shows. The
// tour keeps the layout it is walking through.
export const unfoldForNewSession =
  (): ThunkAction<void, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const state = getState();
    if (!isTabView() || !state.settingsDataState.foldSavedSessionInTabView)
      return;
    if (selectRunHere(state) !== null) return;
    const unfold = () => {
      dispatch(setFoldSavedSessionInTabView(false));
      dispatch(endSavedSessionPeek());
    };
    // Peeking, the pane is already on screen: only the setting changes.
    if (selectIsSavedSessionFolded(state))
      runPaneMotion(unfold, 'saved', 'unfold');
    else unfold();
  };
