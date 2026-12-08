import { useEffect, useState } from 'react';

import { useDispatch, useSelector, useStore } from 'react-redux';

import { css } from '@emotion/react';

import { APP_WIDTH } from './utils/constants/common';
import { ensureCloudSession } from './config/firebase';
import MainContainer from './components/MainContainer';
import { AppDispatch, RootState } from './redux/store';
import { setPresentStartup } from './redux/slices/undoRedoSlice';
import { useThemeColors } from './hooks/useThemeColors';
import { useDocumentTheme } from './hooks/useDocumentTheme';
import { useOtherPageChanges } from './hooks/useOtherPageChanges';
import { useToolbarIconMode } from './hooks/useToolbarIconMode';
import { useFullViewShowRequests } from './hooks/useFullViewShowRequests';
import { useTabCloudReads } from './hooks/useTabCloudReads';
import { useDocumentTitle } from './hooks/useDocumentTitle';
import { useMirroredLanguage } from './hooks/useMirroredLanguage';
import { useReviewAskRelease } from './hooks/useReviewAskRelease';
import { useEndingRelease } from './hooks/useEndingRelease';
import { askAtOpen } from './redux/reviewAsk';
import { isTabView } from './utils/functions/viewMode';
import { ShortcutPressesProvider } from './components/common/shortcutPresses';
import type { ShortcutCommand } from './utils/functions/shortcutCommands';
import { requestReturn } from './utils/functions/backFromFullView';
import { canOpenPopup, requestPopup } from './utils/functions/openInPopup';
import { listenForCloseCompactView } from './utils/functions/closeCompactView';
import { claimToolbarClick } from './utils/functions/fullViewToolbarClick';
import { firstOpenDialogs } from './redux/firstOpenDialogs';
import { offerTabGroupsOnReturn } from './redux/tabGroupsOfferOnReturn';
import { takeShowFromAddress } from './utils/functions/fullViewShow';
import { fullViewShowEntry } from './redux/fullViewShow';
import { settingsShowEntry } from './redux/settingsShow';
import { isSettingsShow } from './utils/functions/toolbarMenu';
import { releaseStrandedBookmarksPermission } from './redux/startBookmarkImport';
import { openFirstDialog } from './utils/functions/dialogQueue';
import { storedSessionCount } from './utils/functions/storedSessions';
import {
  followDeviceId,
  mintDeviceIdIfNone,
  readDeviceId,
} from './redux/deviceId';
import {
  closeSettingsPage,
  setHasTabGroupsPermission,
  loadStoredSessionsIntoPage,
  storedLoadMustWaitForRelease,
  syncStateWithFirestore,
} from './redux/slices/globalStateSlice';
import { whenDragReleases } from './redux/dragHold';
import { hydrateSessionsFromStorage } from './redux/otherPageChanges';
import {
  hasTabGroupsPermission,
  observeTabGroupsPermission,
} from './utils/functions/permissions';

import './App.css';
import './styles/scrollbar.css';
import {
  setExtensionInstalledTime,
  markFullViewOpened,
  SettingsData,
  cloudSyncAllowed,
} from './redux/slices/settingsDataStateSlice';
import {
  asPartialSettings,
  isValidDate,
  isValidTabMasterContainer,
  loadFromLocalStorage,
} from './utils/functions/local';
import { readLocalSessions } from './utils/functions/localSessions';

function App() {
  // KAN-279 D9. Another open page's write to the saved sessions or settings
  // reaches this one. Once, at the root, so there is one listener per page.
  useOtherPageChanges();
  useToolbarIconMode();
  useFullViewShowRequests();
  // KAN-1039. ⌥⇧C with the compact view open closes it; a no-op in a tab.
  useEffect(() => listenForCloseCompactView(), []);
  // KAN-1043. A click on the toolbar icon here goes to the worker, which presses this page's view control.
  useEffect(() => {
    if (isTabView()) void claimToolbarClick();
  }, []);

  // KAN-279 D11. The tab view's own periodic/on-focus cloud read; a no-op in
  // the popup (isTabView() gates the whole effect inside the hook).
  useTabCloudReads();

  // KAN-301. document.title, in the tab view only; a no-op in the popup
  // (isTabView() gates the whole effect inside the hook).
  useDocumentTitle();
  // KAN-642. The worker's copy of the language, for the uninstall survey.
  useMirroredLanguage();
  // KAN-653. The review card, once the open's dialogs are decided and
  // nothing covers the page.
  const [areOpenDialogsDecided, setAreOpenDialogsDecided] = useState(false);
  useReviewAskRelease(areOpenDialogsDecided);
  // KAN-879. The onboarding ending, the same way.
  useEndingRelease(areOpenDialogsDecided);

  const COLORS = useThemeColors();

  // Publishes the theme to <html>: scrollbar custom properties, and the flag
  // that suppresses transitions while the colours change (KAN-22). Mounted at
  // the root so it covers every route into a theme change, including a change
  // arriving from settings sync rather than the swatches in Settings.
  useDocumentTheme();

  const dispatch: AppDispatch = useDispatch();
  const reduxStore = useStore<RootState>();
  const isSignedIn = useSelector(
    (state: RootState) => state.globalState.isSignedIn
  );
  const isFirebaseAuthed = useSelector(
    (state: RootState) => state.globalState.isFirebaseAuthed
  );
  const userId = useSelector((state: RootState) => state.globalState.userId);
  const settingsData = useSelector(
    (state: RootState) => state.settingsDataState
  );
  const syncAllowed = cloudSyncAllowed(settingsData);
  const consentGranted = settingsData.cloudConsent === 'granted';
  const awaitsDeviceId = useSelector(
    (state: RootState) => state.globalState.awaitsDeviceId
  );
  const hasSyncedBefore = useSelector(
    (state: RootState) => state.globalState.hasSyncedBefore
  );

  useEffect(() => {
    void dispatch(readDeviceId());
    const stopFollowingDeviceId = followDeviceId(dispatch, reduxStore.getState);
    // KAN-7 §8. Decided from the disk as this open found it, past the slice's load-time writes (retired keys, KAN-731's move).
    const storedAtOpen = asPartialSettings<SettingsData>(
      loadFromLocalStorage('settingsData')
    );
    const dialogs = firstOpenDialogs(isTabView() ? 'full' : 'popup', {
      dispatch,
      storedAtOpen,
      storedSessions: storedSessionCount(),
      getState: reduxStore.getState,
    });
    // KAN-7 §6. The full view mounting is what "opened the full view" means.
    if (isTabView()) dispatch(markFullViewOpened());
    // KAN-862. Never from the popup: it would take the grant from an open full view's dialog.
    if (isTabView()) void dispatch(releaseStrandedBookmarksPermission());
    // KAN-149. Stamped on every open that lacks one; the time ask needs it.
    if (!isValidDate(storedAtOpen.extensionInstalledTime ?? '')) {
      dispatch(setExtensionInstalledTime());
    }
    // The e2e barrier for "the queue opened nothing", which no dialog can show.
    // A full view opened for a dialog decides only that one; (KAN-1026) a compact view opened on Settings or Help, only that.
    const requested = takeShowFromAddress();
    const entry =
      requested === null
        ? null
        : isTabView()
          ? fullViewShowEntry(requested, dispatch)
          : isSettingsShow(requested)
            ? settingsShowEntry(requested, dispatch)
            : null;
    const entries = entry === null ? dialogs : [entry];
    // KAN-565. The full view watches for returns once the load's queue settles.
    let isUnmounted = false;
    let stopOfferOnReturn: () => void = () => undefined;
    void openFirstDialog(
      entries,
      () => reduxStore.getState().globalState.hasRunShownHere
    ).then((opened) => {
      document.documentElement.dataset.firstOpen = opened ?? 'none';
      // KAN-653. After the dialogs, so a first open's setup is not raced.
      if (!isUnmounted) {
        // KAN-861. Got it on What's new makes that open's only ask.
        if (opened !== 'whatsNew') dispatch(askAtOpen());
        setAreOpenDialogsDecided(true);
      }
      if (!isTabView() || isUnmounted) return;
      stopOfferOnReturn = offerTabGroupsOnReturn(
        dispatch,
        reduxStore.getState,
        opened === 'tabGroups'
      );
    });

    void hasTabGroupsPermission().then((granted) =>
      dispatch(setHasTabGroupsPermission(granted))
    );
    observeTabGroupsPermission((granted) =>
      dispatch(setHasTabGroupsPermission(granted))
    );
    return () => {
      isUnmounted = true;
      stopOfferOnReturn();
      stopFollowingDeviceId();
    };
  }, []);

  // KAN-599. The id is minted at the yes, whichever control gave it.
  useEffect(() => {
    if (consentGranted && awaitsDeviceId) void dispatch(mintDeviceIdIfNone());
  }, [consentGranted, awaitsDeviceId, dispatch]);

  useEffect(() => {
    // isFirebaseAuthed is what makes this wait for the sign-in round trip.
    // Without it the chrome.storage.sync read alone opened this gate, and the
    // first sync of every cold start was denied by the security rules before
    // request.auth existed (KAN-70). The local-storage branch below runs in the
    // meantime, so there is nothing to show for the wait.
    // KAN-259. `syncAllowed` is consent AND the Auto Sync flag, and the
    // sign-in starts here, lazily, only once it is true: a user who never
    // says yes never creates a Firebase account. When auth then lands,
    // isFirebaseAuthed flips and this effect runs again into the sync.
    if (isSignedIn && userId && syncAllowed) ensureCloudSession(dispatch);
    if (isSignedIn && isFirebaseAuthed && userId && syncAllowed) {
      dispatch(syncStateWithFirestore());
    } else {
      // load from local storage
      // Session data, so it gets validated rather than asserted: this is the
      // same object the signed-in path replicates to Firestore.
      const candidate = readLocalSessions(
        reduxStore.getState().tabContainerDataState
      );
      const tabDataFromLocalStorage = isValidTabMasterContainer(candidate)
        ? candidate
        : undefined;
      if (candidate !== undefined && tabDataFromLocalStorage === undefined) {
        console.warn('Ignoring unreadable tabContainerData in localStorage.');
      }
      if (
        tabDataFromLocalStorage &&
        storedLoadMustWaitForRelease(
          reduxStore.getState(),
          tabDataFromLocalStorage
        )
      ) {
        // KAN-298. A re-run found another page's write while a row is held:
        // loading it would move the list under the pointer. It is taken in at
        // the release, from localStorage as it is THEN, with this page's
        // selection and an undo reset. The hydrate, not a closure that checks
        // the hold: that would queue itself again during the drop's flush.
        whenDragReleases(() => dispatch(hydrateSessionsFromStorage()));
      } else if (tabDataFromLocalStorage) {
        // KAN-294. On mount this is the page's first load and keeps the
        // stored selection; a re-run (sign-in, a hydrated consent or Auto Sync
        // change) keeps this page's own, not the last writer's. KAN-295: a
        // re-run that finds another page's write not yet taken in resets undo.
        const loaded = dispatch(
          loadStoredSessionsIntoPage(tabDataFromLocalStorage)
        );

        if (!hasSyncedBefore) {
          // reset presentState in the undoRedoState
          dispatch(
            setPresentStartup({
              tabContainerDataState: loaded,
            })
          );
        }
      }
    }
    // isFirebaseAuthed is load-bearing in this array, not decoration: it is the
    // flag that flips late, and re-running on it is what makes the sync happen
    // at all once auth lands. Recovery used to depend on isSignedIn flapping
    // false -> true, which was accidental (KAN-70).
  }, [isSignedIn, isFirebaseAuthed, userId, syncAllowed]);

  // KAN-279 D1/D2. The tab view fills the window instead of sitting in the
  // popup's fixed 790px box; the popup's own sizing (and its page-zoom
  // adaptation) is untouched below.
  const containerStyle = isTabView()
    ? css`
        background-color: ${COLORS.PRIMARY_COLOR};
        width: 100%;
        min-height: 100vh;
      `
    : css`
        background-color: ${COLORS.PRIMARY_COLOR};
        width: ${APP_WIDTH};
        /* Chrome applies the browser's default page zoom to extension popups, so
           the 800x600 allowance shrinks with it. Adapt rather than overflow. */
        max-width: 100%;
      `;

  // KAN-1025. Settings draws none of the controls a key presses: while their first-time card is
  // unanswered, go back home so the card asks there. Answered, the worker acts at once.
  const revealShortcutControls = (command: ShortcutCommand): boolean => {
    const state = reduxStore.getState();
    if (!state.globalState.isSettingsPage) return false;
    if (state.settingsDataState.isClosesThisTabCardAnswered) return false;
    if (command === 'open-compact-view' && !canOpenPopup()) return false;
    dispatch(closeSettingsPage());
    return true;
  };
  // What the worker would have done, when home drew no control for the key.
  const shortcutFallback = (command: ShortcutCommand): void => {
    if (command === 'open-full-view') requestReturn();
    else requestPopup();
  };

  return (
    <div css={containerStyle}>
      {/* KAN-1025. The full view answers ⌥⇧F / ⌥⇧C by pressing its own controls. */}
      <ShortcutPressesProvider
        listens={isTabView()}
        reveal={revealShortcutControls}
        fallback={shortcutFallback}
      >
        <MainContainer />
      </ShortcutPressesProvider>
    </div>
  );
}

export default App;
