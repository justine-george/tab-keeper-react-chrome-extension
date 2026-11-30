import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import type { RootState } from './store';
import { isDragHeld, whenDragReleases } from './dragHold';
import { prepareArrivalGlide } from './arrivalGlide';
import { hydrateFromOtherPage } from './slices/tabContainerDataStateSlice';
import {
  asCloudDeletedElsewhere,
  asConsentTime,
  asPaneWidth,
  asTimeFormat,
  asDefaultSaveScope,
  asCopyLinksLayout,
  asOpenSavedWindowsIn,
  asShippedLanguage,
  guardOnboarding,
  hydrateSettingsFromOtherPage,
  type Language,
  type SettingsData,
} from './slices/settingsDataStateSlice';
import { resetHistory } from './slices/undoRedoSlice';
import { withUnsavedSettings } from './unsavedSettings';
import {
  asPartialSettings,
  isValidTabMasterContainer,
  loadFromLocalStorage,
} from '../utils/functions/local';
import { asTheme } from '../utils/constants/theme';
import { asToolbarIcon } from '../utils/functions/toolbarIcon';
import { readUnansweredCard } from '../utils/functions/reviewAsk';
import { readLocalSessions } from '../utils/functions/localSessions';
import { noteStoredSettingsSeen } from '../utils/functions/localSettings';
import {
  sameContainerData,
  sameIgnoringKeyOrder,
} from '../utils/functions/sameContainerData';
import { withOwnSelection } from '../utils/functions/withOwnSelection';

// KAN-279 D9. Another page (the popup, or the pop-out tab) wrote a slice to
// the shared localStorage. This page takes it in only when the DATA changed,
// keeps its own view state, and never writes back: a write here would fire a
// storage event in the other page, and the two would echo forever.

type Thunk<R> = ThunkAction<R, RootState, unknown, UnknownAction>;

// No hold check: this is what the drag-hold queue runs, and what dropOnTop
// re-reads with, both with the hold still on. Reads localStorage when it
// RUNS, so a held apply takes the latest write, not the one that queued it.
export const hydrateSessionsFromStorage =
  (): Thunk<void> => (dispatch, getState) => {
    const incoming = readLocalSessions(getState().tabContainerDataState);
    // Absent is no value to take in, not an invalid one: nothing to warn of.
    if (incoming === undefined) return;
    if (!isValidTabMasterContainer(incoming)) {
      console.warn(
        'Ignoring unreadable tabContainerData written by another page.'
      );
      return;
    }
    const current = getState().tabContainerDataState;
    if (sameContainerData(incoming, current)) return;

    const next = withOwnSelection(incoming, current.selectedTabGroupId);
    prepareArrivalGlide(getState(), next);
    // Also ends this page's placeholder sessions (KAN-294, globalState's
    // extraReducers): from here its selection is its own, so a later sync
    // or startup load keeps it rather than taking the last writer's.
    dispatch(hydrateFromOtherPage(next));
    // D12: a change this page did not make leaves nothing an undo may reverse.
    dispatch(resetHistory({ tabContainerDataState: next }));
  };

// While a row is held the change waits for the release (D12): applying it
// would move the list under the pointer. The queued closure calls the inner
// thunk, never this one -- this one would see the hold still on during the
// drop's flush and queue itself again, and the drop would land in the old list.
export const applyOtherPageSessions = (): Thunk<void> => (dispatch) => {
  if (isDragHeld()) {
    whenDragReleases(() => dispatch(hydrateSessionsFromStorage()));
    return;
  }
  dispatch(hydrateSessionsFromStorage());
};

export interface OtherPageSettingsResult {
  // The language the other page switched to, for the caller to hand to
  // i18n.changeLanguage; null when the language did not change.
  languageChanged: Language | null;
}

// Settings are laid over this page's, field by field, and taken in when that
// changes anything. The object shape is all that is checked, as every
// settings reader does -- except the language, which reaches i18next: an
// unshipped one would make it fetch a locale file that does not exist (#42),
// so it keeps this page's instead (never the UI language: this page already
// chose one).
export const applyOtherPageSettings =
  (): Thunk<OtherPageSettingsResult> => (dispatch, getState) => {
    const current = getState().settingsDataState;
    const loaded = loadFromLocalStorage('settingsData');
    if (loaded === undefined) return { languageChanged: null };
    if (
      typeof loaded !== 'object' ||
      loaded === null ||
      Array.isArray(loaded)
    ) {
      console.warn('Ignoring unreadable settingsData written by another page.');
      return { languageChanged: null };
    }
    const incoming = asPartialSettings<SettingsData>(loaded);
    const laid: SettingsData = {
      ...current,
      ...incoming,
      language: asShippedLanguage(incoming.language) ?? current.language,
      // Guarded like the language: a width is laid straight into the grid.
      // Absent means an older page wrote this; keep ours.
      openNowWidth:
        'openNowWidth' in incoming
          ? asPaneWidth(incoming.openNowWidth)
          : current.openNowWidth,
      // KAN-687. Guarded the same way.
      listWidth:
        'listWidth' in incoming
          ? asPaneWidth(incoming.listWidth)
          : current.listWidth,
      // KAN-932. Guarded like the widths; absent means an older page, keep ours.
      toolbarIcon:
        'toolbarIcon' in incoming
          ? asToolbarIcon(incoming.toolbarIcon)
          : current.toolbarIcon,
      // KAN-459. A flag another page wrote; absent means an older page, keep ours.
      pinTabKeeperInNewWindows:
        'pinTabKeeperInNewWindows' in incoming
          ? incoming.pinTabKeeperInNewWindows === true
          : current.pinTabKeeperInNewWindows,
      // KAN-808. Absent means an older page wrote this; keep ours. Off beside a
      // folded saved session: one fold at a time.
      foldOpenNowInTabView:
        ('foldOpenNowInTabView' in incoming
          ? incoming.foldOpenNowInTabView === true
          : current.foldOpenNowInTabView) &&
        !(
          incoming.foldSavedSessionInTabView ??
          current.foldSavedSessionInTabView
        ),
      // KAN-587. Absent means an older page wrote this; keep ours.
      timeFormat:
        'timeFormat' in incoming
          ? asTimeFormat(incoming.timeFormat)
          : current.timeFormat,
      // KAN-635. Absent means an older page wrote this; keep ours.
      defaultSaveScope:
        'defaultSaveScope' in incoming
          ? asDefaultSaveScope(incoming.defaultSaveScope)
          : current.defaultSaveScope,
      // KAN-859. Absent means an older page wrote this; keep ours.
      copyLinksLayout:
        'copyLinksLayout' in incoming
          ? asCopyLinksLayout(incoming.copyLinksLayout)
          : current.copyLinksLayout,
      // KAN-892. Absent means an older page wrote this; keep ours.
      openSavedWindowsIn:
        'openSavedWindowsIn' in incoming
          ? asOpenSavedWindowsIn(incoming.openSavedWindowsIn)
          : current.openSavedWindowsIn,
      // KAN-906. Absent means an older page wrote this; keep ours.
      skipDuplicateTabs:
        'skipDuplicateTabs' in incoming
          ? incoming.skipDuplicateTabs === true
          : current.skipDuplicateTabs,
      // KAN-910. Absent means an older page wrote this; keep ours.
      skipTabsAlreadyOpen:
        'skipTabsAlreadyOpen' in incoming
          ? incoming.skipTabsAlreadyOpen === true
          : current.skipTabsAlreadyOpen,
      // KAN-1047. Absent means an older page wrote this; keep ours.
      unansweredReviewCard:
        'unansweredReviewCard' in incoming
          ? readUnansweredCard(incoming.unansweredReviewCard)
          : current.unansweredReviewCard,
      // KAN-731. A theme this build does not know gets the default; absent, keep ours.
      theme: 'theme' in incoming ? asTheme(incoming.theme) : current.theme,
      // KAN-731. Guarded like the pin flag.
      isChalkCharcoalMoveApplied:
        'isChalkCharcoalMoveApplied' in incoming
          ? incoming.isChalkCharcoalMoveApplied === true
          : current.isChalkCharcoalMoveApplied,
      // KAN-759. Guarded like the rest; absent means an older page, keep ours.
      cloudConsentGrantedAt:
        'cloudConsentGrantedAt' in incoming
          ? asConsentTime(incoming.cloudConsentGrantedAt)
          : current.cloudConsentGrantedAt,
      cloudDeletedElsewhere:
        'cloudDeletedElsewhere' in incoming
          ? asCloudDeletedElsewhere(incoming.cloudDeletedElsewhere)
          : current.cloudDeletedElsewhere,
      // KAN-7. Same rule for the onboarding answers.
      ...guardOnboarding(loaded, current),
    };
    // KAN-661. Storage as laid here is what this page's saves now merge against.
    noteStoredSettingsSeen(laid);
    // KAN-615. A field this page changed while its saves were refused stays.
    const next = withUnsavedSettings(laid, current);
    if (sameIgnoringKeyOrder(next, current)) return { languageChanged: null };

    dispatch(hydrateSettingsFromOtherPage(next));
    return {
      languageChanged:
        next.language !== current.language ? next.language : null,
    };
  };
