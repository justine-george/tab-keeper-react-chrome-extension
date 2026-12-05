import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { RootState } from './store';
import {
  closeSetup,
  openPinGuide,
  openSettingsPage,
  openSetup,
  showToast,
} from './slices/globalStateSlice';
import { requestEnding } from './onboardingEnding';
import { SettingsCategory } from './slices/settingsCategoryStateSlice';
import { finishSetup } from './slices/settingsDataStateSlice';
import {
  shouldShowPinGuide,
  shouldShowSetup,
} from '../utils/functions/onboarding';
import { readToolbarPin } from '../utils/functions/toolbarPin';
import { TOAST_MESSAGES } from '../utils/constants/common';

type Thunk<R> = ThunkAction<R, RootState, unknown, UnknownAction>;

// §3. The pin guide, only while unpinned here and not dismissed.
export const offerPinGuide =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const pin = await readToolbarPin();
    if (shouldShowPinGuide(getState().settingsDataState, pin)) {
      dispatch(openPinGuide());
    }
  };

// §3. After a first run's note: setup when pending, else straight to the pin guide.
export const followWithSetup =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    if (shouldShowSetup(getState().settingsDataState)) {
      dispatch(openSetup());
      return;
    }
    await dispatch(offerPinGuide());
  };

// KAN-1075. A replay started from Help ends where it started; the toast, when given, says it finished.
export const backToTourAndSetup =
  (toastText?: string): Thunk<void> =>
  (dispatch) => {
    void dispatch(openSettingsPage(SettingsCategory.TOUR_AND_SETUP));
    if (toastText !== undefined) void dispatch(showToast({ toastText }));
  };

// Done finishes setup; Skip setup, ✕ and Esc dismiss it, after a pick (applied at once, so kept) or not.
export type SetupExit =
  { kind: 'done' } | { kind: 'dismissed'; hasChanged: boolean };

// KAN-1075. Done says it finished; a dismissal says only that picks were kept, and is quiet when there were none.
const replayToast = (exit: SetupExit): string | undefined => {
  if (exit.kind === 'done') return TOAST_MESSAGES.SETUP_REPLAY_DONE;
  return exit.hasChanged ? TOAST_MESSAGES.SETUP_REPLAY_KEPT : undefined;
};

// §3. Either way ends setup for good; the pin guide follows unless Help opened it.
export const leaveSetup =
  (exit: SetupExit): Thunk<Promise<void>> =>
  async (dispatch, getState) => {
    const { doesSetupLeadToPinGuide: leadsToPinGuide, isSetupReplay } =
      getState().globalState;
    dispatch(finishSetup());
    dispatch(closeSetup());
    if (leadsToPinGuide) await dispatch(offerPinGuide());
    if (isSetupReplay) {
      dispatch(backToTourAndSetup(replayToast(exit)));
      return;
    }
    // KAN-879. After the pin guide has opened or not, so the ending waits behind it.
    dispatch(requestEnding());
  };
