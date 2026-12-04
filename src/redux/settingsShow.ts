import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { AppDispatch, RootState } from './store';
import { openSettingsPage } from './slices/globalStateSlice';
import { SettingsCategory } from './slices/settingsCategoryStateSlice';
import type { DialogEntry } from '../utils/functions/dialogQueue';
import type { SettingsShow } from '../utils/functions/toolbarMenu';

// KAN-1026. The toolbar menu's Settings (the gear's category) or Help, in either view.
export const openSettingsFor =
  (
    show: SettingsShow
  ): ThunkAction<void, RootState, undefined, UnknownAction> =>
  (dispatch) => {
    void dispatch(
      openSettingsPage(
        show === 'help'
          ? SettingsCategory.TOUR_AND_SETUP
          : SettingsCategory.DISPLAY
      )
    );
  };

// A compact view opened on Settings or Help decides only that, as a full view opened for a dialog does.
export const settingsShowEntry = (
  show: SettingsShow,
  dispatch: AppDispatch
): DialogEntry => ({
  id: show,
  decide: () => () => dispatch(openSettingsFor(show)),
});
