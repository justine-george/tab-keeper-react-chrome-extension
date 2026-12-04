import {
  createAsyncThunk,
  createSlice,
  PayloadAction,
  type AsyncThunkConfig,
  type GetThunkAPI,
  type ThunkAction,
  type UnknownAction,
} from '@reduxjs/toolkit';

import { AppDispatch, RootState } from '../store';
import {
  pushLiveStep,
  resetHistory,
  selectLastLiveStepId,
  set,
  setPresentStartup,
} from './undoRedoSlice';
import { nextActionNumber } from '../actionOrder';
import { isDragHeld, whenDragReleases } from '../dragHold';
import { addToast } from '../toastStack';
import type { CopyEdit, ToastItem, ToastOffer } from '../toastStack';
import { startToastTimer } from '../toastTimers';
import { NEEDS_YOU_TOAST_MS, TOAST_MS } from '../toastDuration';
import { selectCategory, SettingsCategory } from './settingsCategoryStateSlice';
import type { RunPinCard, RunSaveCard } from '../../utils/functions/firstRun';
import type { ReviewMoment } from '../../utils/functions/reviewAsk';
import {
  mergeSessionsFromBackupInternal,
  replaceState,
  restoreContainer,
  selectTabContainer,
  TabMasterContainer,
} from './tabContainerDataStateSlice';
import {
  cloudDocumentExists,
  deleteFromFirestore,
  ensureCloudSessionReady,
  loadFromFirestore,
  saveToFirestore,
} from '../../utils/functions/external';
import {
  bytesToMB,
  FIRESTORE_MAX_DOCUMENT_BYTES,
  isValidTabMasterContainer,
  SYNC_SIZE_REFUSAL,
  syncLimitInMB,
  TranslatableError,
} from '../../utils/functions/local';
import { encodeCloudDocument } from '../../utils/functions/cloudDocument';
import {
  readLocalSessions,
  saveLocalSessions,
} from '../../utils/functions/localSessions';
import { mergeTabContainers } from '../../utils/functions/mergeTabData';
import {
  withASelection,
  withOwnSelection,
} from '../../utils/functions/withOwnSelection';
import { prepareArrivalGlide } from '../arrivalGlide';
import { sameContainerData } from '../../utils/functions/sameContainerData';
import { isSampleSession } from '../../utils/functions/sampleSession';
import {
  IMPORT_ERROR_FRAME,
  TOAST_MESSAGES,
} from '../../utils/constants/common';
import { TAB_CONTAINER_SLICE_NAME } from '../../utils/constants/actionTypes';
import { mintDeviceIdIfNone, readStoredDeviceId } from '../deviceId';
import {
  cloudSyncAllowed,
  declineCloudConsent,
  forgetLastSync,
  grantCloudConsent,
  hasSyncedSinceConsent,
  markCloudDeletedElsewhere,
  recordSyncedNow,
  setAutoSync,
} from './settingsDataStateSlice';
import { noteReviewMoment } from '../reviewAsk';
import type { ShownRelease } from '../../utils/functions/whatsNew';
import type { BackupSettings } from '../../utils/functions/backupSettings';
import { applyBackupSettings } from '../backupSettingsApply';

export type SyncStatus = 'idle' | 'loading' | 'success' | 'error';

// KAN-879. The onboarding ending: asked for and waiting to show, or on screen.
export type EndingCard = 'pending' | 'shown';

export interface ReviewCardShown {
  moment: ReviewMoment;
  offersNoThanks: boolean;
  landsOnReview: number;
}

export interface Global {
  hasSyncedBefore: boolean;
  // KAN-294. The sessions in this store are still the slice's placeholder:
  // the empty initial container, which nothing has loaded, taken in, edited,
  // or confirmed. Its null selection is no one's choice, so while this holds
  // the next load keeps its source's selection; after, every load keeps this
  // page's own (loadSessionsIntoPage).
  //
  // Any tabContainerDataState action ends it -- a load (replaceState), another
  // page's sessions taken in (hydrateFromOtherPage), or this page's own edit
  // -- and so does a sync that finds no sessions anywhere, which loads
  // nothing but settles that empty IS this page's state. Page-local like the
  // rest of this slice: never written to localStorage, never synced, never
  // in undo.
  holdsPlaceholderSessions: boolean;
  // "a usable document id exists in chrome.storage.sync". A LOCAL read: no
  // network, no authentication. This app has no accounts - sync identity is a
  // client uuid - so "signed in" genuinely means "has a sync identity", and it
  // is what the settings pane renders LoggedIn/NotLoggedIn from.
  //
  // It is NOT permission to call Firestore. See isFirebaseAuthed (KAN-70).
  isSignedIn: boolean;
  // KAN-599. "chrome.storage.sync is readable and holds no id yet": one is
  // minted at the yes to sync, not at the open, so Chrome Sync has until then
  // to bring another machine's. Not "unavailable", which is isSignedIn false
  // with this false too.
  awaitsDeviceId: boolean;
  // KAN-750 R19. The open's read of the stored id has landed, whatever it
  // found. Before it, isSignedIn false is "not read yet", not "unavailable".
  hasReadDeviceId: boolean;
  // "Firebase anonymous auth has landed", i.e. request.auth is non-null and the
  // security rules will accept a request. Written ONLY by onAuthStateChanged.
  //
  // Separate from isSignedIn because the two resolve at different times: the
  // chrome.storage.sync read returns in milliseconds, the sign-in is a network
  // round trip. Gating on isSignedIn alone opened the gate ~500ms early and
  // every request in that window was denied by the rules.
  isFirebaseAuthed: boolean;
  // "This build was given a cloud to talk to" (config/firebase.ts, KAN-147).
  // Constant for the life of the popup; it is in the store so the sync status
  // card can derive from state alone and tests can set it, rather than the
  // card importing config/firebase.ts and every test inheriting whatever
  // .env the machine happens to have (KAN-248). store.tsx writes it as the
  // store is made, before the first render (KAN-750).
  isCloudConfigured: boolean;
  userId: string | null;
  isDirty: boolean;
  isSettingsPage: boolean;
  searchInputText: string;
  syncStatus: SyncStatus;
  // KAN-349. The toasts on screen, newest last (toastStack.ts). A toast's
  // text is an i18n KEY, and its params the values for it (KAN-86): slices
  // dispatch a key plus its values and Toast does the interpolation, because
  // nothing outside the component tree has a `t` to call. A toast offering
  // Reopen carries only the offer's id; the closed tab or window it names is
  // live data and stays out of the store (reopenOfferStore.ts, KAN-280 O8a).
  toasts: ToastItem[];
  // KAN-653. The review card on screen, or null. offersNoThanks is fixed when it
  // opens: No thanks shows to someone who has closed one, rated, or said no before (KAN-1045).
  // KAN-1044. landsOnReview: the store review its carousel lands on.
  reviewCard: ReviewCardShown | null;
  // KAN-74. How many live tab groups the "turn on tab group support?" offer is
  // about, or null when the offer is not showing. One field rather than an
  // open flag beside a count, so an open prompt without a count is
  // unrepresentable -- the same shape, and for the same reason, as
  // focusRequest below.
  //
  // Session-only, like every other flag here: whether the offer is SHOWING is
  // a fact about this popup, while whether it may be shown AGAIN is persisted
  // in settingsData.
  tabGroupsPromptCount: number | null;
  // KAN-861. The releases What's new is showing, or null when it is not. Session-only:
  // whether it may show AGAIN is whatsNewSince in chrome.storage.local.
  whatsNew: ShownRelease[] | null;
  focusRequest: FocusRequest | null;
  // KAN-254. The "Delete cloud data" confirm dialog.
  isDeleteCloudDataModalOpen: boolean;
  // KAN-759. "Your cloud copy was deleted", in the page whose sync found it gone.
  isCloudDeletedNoticeOpen: boolean;
  // KAN-252. A backup that has been read and validated but not yet applied:
  // the "Replace your saved sessions?" dialog is open exactly while this is
  // set. Session-only, like the other dialog flags.
  pendingImport: PendingImport | null;
  // KAN-862. The import from bookmarks dialog; open only with the bookmarks permission granted.
  isImportBookmarksOpen: boolean;
  // KAN-862. The popup's hand-off: the Import button takes focus when its pane shows.
  isImportButtonFocusRequested: boolean;
  // KAN-259. The cloud dialog: 'welcome' greets a new install and asks nothing; 'existing' and 'enable' ask.
  isCloudConsentModalOpen: boolean;
  cloudConsentVariant: CloudConsentVariant;
  cloudConsentThen: CloudConsentThen | null;
  // KAN-7 §6. The callout under ⤢, popup only.
  isFullViewCalloutOpen: boolean;
  // KAN-875. Bumped by the first session saved on this device; the save button's pop plays on each new count.
  firstSavePops: number;
  // KAN-875. The pop is playing: the review card waits for it.
  isFirstSavePopping: boolean;
  // KAN-388. Bumped by each session the user saves; the header mark's shutter plays on each new count.
  sessionSaves: number;
  // KAN-7 §4. The pin guide, full view only.
  isPinGuideOpen: boolean;
  // KAN-7 §5. The setup, full view only.
  isSetupOpen: boolean;
  // Whether closing setup goes on to the pin guide: not when Help opened it.
  doesSetupLeadToPinGuide: boolean;
  // KAN-879. The open setup is a replay (Tour & setup, or after its tour): no ending follows it.
  isSetupReplay: boolean;
  // KAN-499. The note after the run, pointing at Settings → Tour & setup → Show me around.
  isReplayNoteOpen: boolean;
  // Whether closing the note goes on to setup: only after a finished full-view run.
  doesReplayNoteLeadToSetup: boolean;
  // KAN-879. Whether closing the note asks for the ending: only after a finished popup run, not a replay.
  doesReplayNoteLeadToEnding: boolean;
  // KAN-879. The note closes a Help tour, as it was when the run ended; a record rewritten since does not change it.
  isReplayNoteAfterHelpTour: boolean;
  // KAN-879. The onboarding ending, or null when neither asked for nor showing.
  endingCard: EndingCard | null;
  // "the tabGroups permission is granted right now". Mirrors
  // chrome.permissions.contains(), re-read on every popup mount and updated by
  // the permission change listeners -- never persisted, because the user can
  // revoke it from chrome://extensions while the extension is not running.
  hasTabGroupsPermission: boolean;
  // Which windows of the selected session are folded shut in the right pane,
  // and which session they belong to (KAN-206). Null when nothing is folded.
  //
  // Session-only, like every other flag here, and that is a requirement rather
  // than a convention: this is a view preference, so it must never reach
  // Firestore and must never land on the undo stack. Both follow from living
  // in globalState -- customMiddleware captures undo only when
  // tabContainerDataState changes identity, and syncs only on setIsDirty.
  //
  // PAIRED WITH ITS SESSION rather than a bare windowId list. Naming the owner
  // is what lets a reader ask "is this set about the session in front of me?",
  // and what lets the selectTabContainer case below tell a real session change
  // from re-selecting the one already open. Same shape and the same reason as
  // tabGroupsPromptCount above -- one field, so a folded set with no owner is
  // unrepresentable.
  //
  // THE PAIRING IS NOT THE RESET, and an earlier version of this comment
  // claimed it was. Ignoring a set that belongs to another session covers
  // leaving group-1 for group-3; it does nothing about coming BACK to group-1,
  // where the set still names the session on screen and folds it on arrival.
  // Forgetting on a session change is a separate act, and it lives in
  // extraReducers below.
  //
  // Both halves together replace a reset that used to be free:
  // WindowEntryContainer held its own useState(true) and
  // TabGroupDetailsContainer keys each window by windowId, so switching
  // sessions remounted every row and re-ran it.
  collapsedWindows: CollapsedWindows | null;
  // KAN-269. One sync at a time. How many of the two cloud thunks (the sync
  // and its write) are running, and whether a sync was asked for meanwhile.
  // The sync's own write is dispatched, not awaited, so it outlives the sync
  // thunk -- counting both is what keeps a second sync out until the write
  // lands. Session-only, like every flag here.
  syncsInFlight: number;
  isSyncQueued: boolean;
  // KAN-750. Whether a cloud call has started this page load. Until one has,
  // the sync glyph shows the boot sync while sign-in is still pending.
  hasStartedSync: boolean;
  // KAN-750 R12. A Sync now runs, from its press through sign-in to its
  // sync's end: the button reads "Syncing…" before syncStatus can.
  isSyncNowRunning: boolean;
  // KAN-750 R20. performance.now() when the running Delete cloud data check
  // began, null when none runs: the button shows it again after a remount.
  deleteCheckStartedAt: number | null;
  // KAN-750. The same for the delete itself, from the confirm to its end.
  deletingStartedAt: number | null;
  // KAN-750 R14. Any anonymous sign-in the auth listener ran has failed
  // (offline, blocked): no boot sync is coming. A press signs in again.
  hasAuthListenerSignInFailed: boolean;
  // KAN-280 O5. A saved session clicked while the tab view is folded shows
  // beside Open now until the fold button is next pressed. Session-only, so
  // a new page opens as the stored setting says.
  isPeekingSavedSession: boolean;
  // KAN-1008. Wide, a saved carry resting on folded Currently open's rail shows it beside until the carry ends. Session-only.
  isPeekingOpenNow: boolean;
  // KAN-805. A menu's Rename session, for the header to open that session's title once it shows it.
  sessionRenameRequest: string | null;
  // The run shows in this page, which holds its lock; a reload shows it only by resuming.
  isRunHere: boolean;
  // Once the run showed here, this open's first-open dialogs and quiet cards stand down.
  hasRunShownHere: boolean;
  // The save step's card in this page, decided when the step first starts here.
  runSaveCard: RunSaveCard | null;
  // KAN-878. Null until decided for the run shown here.
  runPinCard: RunPinCard | null;
  // The session whose tabs echo the run's first save, until the echo plays.
  runSaveEcho: string | null;
  // Round 2 (KAN-1023). Which ways a drop landed at the drag step here.
  runDragsTried: RunDragsTried;
}

// A saved tab or group opened in Currently open; a live one saved into the
// run's session.
export type RunDragWay = 'opened' | 'saved';
export type RunDragsTried = Record<RunDragWay, boolean>;
const NO_DRAGS_TRIED: RunDragsTried = { opened: false, saved: false };

// The windows folded shut in one session. `windowIds` may hold ids that the
// session no longer has -- deleting a folded window leaves its id behind -- and
// that is harmless: every reader asks whether a window it is rendering is in
// the set, never the other way round.
export interface CollapsedWindows {
  tabGroupId: string;
  windowIds: string[];
}

/**
 * Which of `tabGroupId`'s windows are folded shut -- empty for any session that
 * does not own the recorded set (KAN-206).
 *
 * Answers empty for a set belonging to a different session. That is HALF of
 * "collapse resets when you switch sessions" -- the half that stops one
 * session's folds being read as another's. The other half, forgetting the set
 * when the selection moves, is the selectTabContainer case in extraReducers;
 * without it, returning to a folded session finds its own set still recorded.
 *
 * One function rather than the same conditional in both components. The header
 * decides what the control offers and each window decides whether to draw its
 * tabs; those are two readings of one fact, and two copies of a rule eventually
 * disagree about it.
 *
 * Callers pass this through a selector returning a BOOLEAN, not the array --
 * the empty case is a fresh [] on every call, and handing that straight to
 * useSelector would report a new result every render.
 *
 * Takes the recorded set, not the whole Global. Both call sites have the set
 * and only one of them has a Global to offer, so the wider parameter would be
 * a parameter one caller has to fake.
 */
export const collapsedWindowIdsOf = (
  collapsed: CollapsedWindows | null,
  tabGroupId: string
): string[] =>
  collapsed?.tabGroupId === tabGroupId ? collapsed.windowIds : [];

// The session a pending "switch to this session?" confirmation is about, how
// many windows it would close, and whether closing them would save anything
// first -- it does not when those windows are already stored as a session, and
// the dialog has to say which of the two is about to happen. Null when no
// confirmation is open, so the fields can never disagree about whether there
// is something to confirm.
// 'welcome': a fresh install's first open. 'existing': a synced user's first
// open after the update. 'enable': a user who declined, or never answered,
// and is now asking for the cloud -- the sync button or the Auto Sync toggle
// -- so the question is asked plainly, not as a greeting (KAN-259).
export type CloudConsentVariant = 'welcome' | 'existing' | 'enable';

// What a yes to the 'enable' question does afterwards (KAN-259). 'syncNow'
// is the cloud button: one sync, Auto Sync left as it was -- the user asked
// for a sync, not a setting. 'autoSync' is the Auto Sync toggle: turn it on.
export type CloudConsentThen = 'syncNow' | 'autoSync';

export interface CloudConsentRequest {
  variant: CloudConsentVariant;
  then?: CloudConsentThen;
}

export interface FocusRequest {
  tabGroupId: string;
  windowCount: number;
  willSave: boolean;
}

// KAN-252. A backup read from disk, waiting on the user's answer. The file
// name is what the dialog shows; the container is what Replace applies.
export interface PendingImport {
  container: TabMasterContainer;
  fileName: string;
  // KAN-961. The file's checked settings; null in an older backup or when none are valid.
  settings: BackupSettings | null;
}

export const initialState: Global = {
  hasSyncedBefore: false,
  holdsPlaceholderSessions: true,
  isSignedIn: false,
  awaitsDeviceId: false,
  hasReadDeviceId: false,
  isFirebaseAuthed: false,
  isCloudConfigured: false,
  userId: null,
  isDirty: false,
  isSettingsPage: false,
  searchInputText: '',
  syncStatus: 'idle',
  toasts: [],
  reviewCard: null,
  tabGroupsPromptCount: null,
  whatsNew: null,
  focusRequest: null,
  isDeleteCloudDataModalOpen: false,
  isCloudDeletedNoticeOpen: false,
  pendingImport: null,
  isImportBookmarksOpen: false,
  isImportButtonFocusRequested: false,
  isCloudConsentModalOpen: false,
  cloudConsentVariant: 'welcome',
  cloudConsentThen: null,
  isFullViewCalloutOpen: false,
  firstSavePops: 0,
  isFirstSavePopping: false,
  sessionSaves: 0,
  isPinGuideOpen: false,
  isSetupOpen: false,
  doesSetupLeadToPinGuide: true,
  isSetupReplay: false,
  isReplayNoteOpen: false,
  doesReplayNoteLeadToSetup: false,
  doesReplayNoteLeadToEnding: false,
  isReplayNoteAfterHelpTour: false,
  endingCard: null,
  hasTabGroupsPermission: false,
  collapsedWindows: null,
  syncsInFlight: 0,
  isSyncQueued: false,
  hasStartedSync: false,
  isSyncNowRunning: false,
  deleteCheckStartedAt: null,
  deletingStartedAt: null,
  hasAuthListenerSignInFailed: false,
  isPeekingSavedSession: false,
  isPeekingOpenNow: false,
  sessionRenameRequest: null,
  isRunHere: false,
  hasRunShownHere: false,
  runSaveCard: null,
  runPinCard: null,
  runSaveEcho: null,
  runDragsTried: NO_DRAGS_TRIED,
};

// save data to Firestore if dirty, saves latest to localStorage at the end
// KAN-599. A sync passes the doc it read, so a page that follows a new device id mid-sync never writes one doc's merge into another.
export const saveToFirestoreIfDirty = createAsyncThunk(
  'global/saveToFirestoreIfDirty',
  async (docId: string | undefined, thunkAPI) => {
    const state = thunkAPI.getState() as RootState;

    try {
      if (state.globalState.isDirty) {
        // Firestore rejects an over-limit document, and the rejection leaves
        // isDirty set, so every later change retries the same doomed write and
        // sync wedges with nothing on screen to explain it. refuseOversizeImport
        // already refuses this on the import path; this is the same refusal on
        // the sync path, phrased the same way.
        // KAN-6. The size of what is written: plain, or gzipped past 80%.
        const { bytes } = await encodeCloudDocument(
          state.tabContainerDataState
        );
        if (bytes > FIRESTORE_MAX_DOCUMENT_BYTES) {
          // A key plus its values, not a composed sentence: this used to be
          // built by concatenation, which matched no key and so reached every
          // locale in English (KAN-86). The numbers travel as params and Toast
          // interpolates them.
          const params = {
            used: bytesToMB(bytes, state.settingsDataState.language),
            limit: syncLimitInMB(state.settingsDataState.language),
          };
          thunkAPI.dispatch(
            showToast({
              toastText: SYNC_SIZE_REFUSAL,
              toastParams: params,
            })
          );
          // The rejection reason stays the key. Nothing renders it -- the
          // toast above is the whole user-facing report -- and it is what the
          // requestStatus consumers already treat as opaque.
          throw new TranslatableError(SYNC_SIZE_REFUSAL, params);
        }

        const to = docId ?? state.globalState.userId;
        if (!to) throw new Error('No device id to save to');
        await saveToFirestore(to, state.tabContainerDataState);
        // Save to localStorage after successful Firestore update. The CURRENT
        // state, not `state` from before the await (KAN-291): an edit made
        // while the write was in flight has already persisted itself, and
        // writing the old copy put it back over that edit.
        saveLocalSessions(
          (thunkAPI.getState() as RootState).tabContainerDataState
        );
        thunkAPI.dispatch(setIsNotDirty());
        // KAN-255. A write that landed is a completed sync -- the third of
        // the three success paths (the other two are in syncStateWithFirestore).
        thunkAPI.dispatch(recordSyncedNow());
      }
    } catch (error: any) {
      console.warn('Error updating Firestore: ', error.message);
      // Reject so the `saveToFirestoreIfDirty.rejected` case sets syncStatus to
      // 'error'. Catching here left the write silently failed while the UI
      // reported success.
      throw error;
    }
  }
);

// KAN-294. App's startup read of localStorage and each sync branch load a
// whole container into this page from localStorage or the cloud, and the
// selection there is whichever page or device wrote last. (The storage-event
// hydrate is the other route in; it applies withOwnSelection itself.)
// Selection is per page (KAN-279 D9), so a load over the placeholder takes
// the source's: a lone page must open on its stored selection exactly as
// before. Every other load keeps this page's own. Returns the container it
// loaded, for the caller to hand to any undo `present` it sets, so undo and
// the screen agree. Its replaceState ends the placeholder (extraReducers).
export const loadSessionsIntoPage =
  (
    loaded: TabMasterContainer
  ): ThunkAction<TabMasterContainer, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const { globalState, tabContainerDataState } = getState();
    const next = globalState.holdsPlaceholderSessions
      ? withASelection(loaded)
      : withOwnSelection(loaded, tabContainerDataState.selectedTabGroupId);
    prepareArrivalGlide(getState(), next);
    dispatch(replaceState(next));
    return next;
  };

// KAN-295. localStorage holds sessions this page has not taken in: another
// open page wrote them, and its storage event is queued behind a drag hold or
// has not fired yet. Every edit of this page writes localStorage as it lands,
// so a difference is the other page's. Selection is ignored, being per page
// (sameContainerData). A page still on its placeholder is never behind: it
// holds nothing yet, and loading is its first load.
const pageIsBehindStorage = (
  state: RootState,
  stored: TabMasterContainer
): boolean =>
  !state.globalState.holdsPlaceholderSessions &&
  !sameContainerData(stored, state.tabContainerDataState);

// KAN-298. Loading `stored` must wait for the held row's release: a row is
// held (D12) and the load would change the list under it. The two loads of
// localStorage as it is -- the local-only sync and App's re-run -- ask this
// before loadStoredSessionsIntoPage. A page level with localStorage is not
// held: loading changes nothing on screen.
export const storedLoadMustWaitForRelease = (
  state: RootState,
  stored: TabMasterContainer
): boolean => isDragHeld() && pageIsBehindStorage(state, stored);

// KAN-295. The loads that take localStorage as it is: the local-only sync and
// App's startup read. When this page was behind it, the load is a change this
// page did not make, so undo is reset, exactly as the storage-event hydrate
// would have reset it (D12): Ctrl+Z must not reverse another page's edit.
// Returns what it loaded, as loadSessionsIntoPage does.
export const loadStoredSessionsIntoPage =
  (
    stored: TabMasterContainer
  ): ThunkAction<TabMasterContainer, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const behind = pageIsBehindStorage(getState(), stored);
    const loaded = dispatch(loadSessionsIntoPage(stored));
    if (behind) dispatch(resetHistory({ tabContainerDataState: loaded }));
    return loaded;
  };

// KAN-759. Another device deleted the cloud copy this device synced with.
// Uploading would undo that delete, so: sync off here, as a decline would
// leave it, Auto sync noted for the way back, and the notice. The sessions on
// this device are left as they are.
const stopForCloudDeletedElsewhere =
  (): ThunkAction<void, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    dispatch(
      markCloudDeletedElsewhere({
        wasAutoSync: getState().settingsDataState.isAutoSync,
      })
    );
    dispatch(declineCloudConsent());
    dispatch(setSyncStatus('idle'));
    dispatch(openCloudDeletedNotice());
  };

// syncs data with Firestore
export const syncStateWithFirestore = createAsyncThunk<
  void,
  void,
  { state: RootState }
>(
  'global/syncStateWithFirestore',
  async (_, thunkAPI) => {
    const state = thunkAPI.getState();
    // KAN-599. Read once: the merge is written back to the doc it came from.
    const docId = state.globalState.userId;
    if (!docId) throw new Error('No device id to sync with');

    // load from Firestore
    const cloudCandidate = await loadFromFirestore(docId);

    // The cloud side gets the same treatment localStorage gets below. Without
    // this, an unrecognised document reaches mergeTabContainers and throws
    // `side.tabGroups is not iterable`, rejecting the thunk with no message.
    //
    // Unreadable is deliberately NOT treated as absent. "Absent" falls through
    // to the local-only branch, which writes local state over the document -
    // and a document we failed to parse may be a NEWER FORMAT rather than
    // corruption, so overwriting would destroy data we merely could not read.
    // Stop instead: keep local data, leave the document untouched, report it.
    if (
      cloudCandidate !== undefined &&
      !isValidTabMasterContainer(cloudCandidate)
    ) {
      console.warn(
        'Unreadable Firestore document for this user; leaving it untouched.'
      );
      thunkAPI.dispatch(setSyncStatus('error'));
      // The glyph alone says "something is wrong" without saying what, or
      // whether the sessions on this device survived it (KAN-72).
      thunkAPI.dispatch(
        showToast({
          toastText: TOAST_MESSAGES.UNREADABLE_CLOUD_DOCUMENT,
        })
      );
      return;
    }
    // KAN-759. No document, after a sync since this device's yes: another
    // device deleted it. The settings as they are now, past the read.
    if (
      cloudCandidate === undefined &&
      hasSyncedSinceConsent(thunkAPI.getState().settingsDataState)
    ) {
      thunkAPI.dispatch(stopForCloudDeletedElsewhere());
      return;
    }
    const tabDataFromCloud: TabMasterContainer | undefined = cloudCandidate;

    // localStorage is user-writable and survives extension updates, so whatever
    // comes back here is genuinely unknown. Validate before the sync can act on
    // it: an invalid container is treated as absent, which falls through to the
    // cloud-only branch below and leaves the intact cloud copy alone.
    // KAN-593. The page as it is NOW, past the cloud read: a save it made
    // meanwhile that failed is only on the page.
    const localCandidate = readLocalSessions(
      thunkAPI.getState().tabContainerDataState
    );
    const tabDataFromLocalStorage: TabMasterContainer | undefined =
      isValidTabMasterContainer(localCandidate) ? localCandidate : undefined;
    if (localCandidate !== undefined && tabDataFromLocalStorage === undefined) {
      console.warn(
        'Ignoring unreadable tabContainerData in localStorage; using cloud copy.'
      );
    }

    if (tabDataFromCloud && tabDataFromLocalStorage) {
      // Both sides hold data. Merge per session rather than making the user
      // discard one side: the old prompt only appeared when the cloud was
      // newer, while a newer local silently overwrote the cloud, so a whole
      // side was already being dropped without asking in one direction.
      const { merged, changedFromLocal, changedFromCloud } = mergeTabContainers(
        tabDataFromLocalStorage,
        tabDataFromCloud,
        Date.now()
      );

      // KAN-295. changedFromLocal compares with localStorage, which may hold
      // another open page's write that THIS page has not taken in. Loading it
      // changes this page as much as a cloud change would, so the drag hold
      // and the undo reset below key on this. The toast and the value moment
      // do not: they report a change from another DEVICE, and a change only
      // another page made shows none, as on the storage-event path.
      const changedForThisPage =
        changedFromLocal ||
        pageIsBehindStorage(thunkAPI.getState(), tabDataFromLocalStorage);

      // KAN-279 D12. A row is held: applying this would move the list under
      // the pointer. It waits for the drop, and nothing is written meanwhile --
      // saveToFirestoreIfDirty would send the PRE-merge state, over the other
      // device's change. applyHeldCloudMerge re-syncs once it has applied.
      // A change only another page made has nothing of the cloud's to apply:
      // dropOnTop re-reads localStorage at the drop, and after a cancel the
      // page's own storage event takes it in, or, if that has not fired, the
      // re-sync does. But this run still returns before it settles syncStatus
      // and before any save, so the sync is run again once the row is
      // released, drop or not (KAN-297).
      if (changedForThisPage && isDragHeld()) {
        whenDragReleases(() =>
          thunkAPI.dispatch(
            changedFromLocal ? applyHeldCloudMerge(merged) : resyncAfterHold()
          )
        );
        return;
      }

      const loaded = thunkAPI.dispatch(loadSessionsIntoPage(merged));

      if (changedFromCloud) {
        thunkAPI.dispatch(setIsDirtyWithoutSync());
        // saveToFirestoreIfDirty's own fulfilled reducer reports the success.
        thunkAPI.dispatch(saveToFirestoreIfDirty(docId));
      } else {
        // Nothing to write, which is the MOST in-sync a user can be and the
        // usual outcome of opening the popup. It has to say so: syncStatus is
        // what the header icon reads, and leaving it at the initial 'idle'
        // showed the actionable "sync now" icon on a session just confirmed up
        // to date (KAN-79).
        //
        // `setIsNotDirty` alone is not enough, and deriving the icon from
        // isDirty instead would not work either: globalState is rebuilt on
        // every popup open, so `isDirty === false` means "no edits yet this
        // session", not "the two sides agree". Only a completed sync knows
        // that, so only a completed sync may claim it.
        thunkAPI.dispatch(setIsNotDirty());
        thunkAPI.dispatch(setSyncStatus('success'));
        thunkAPI.dispatch(recordSyncedNow());
      }

      if (changedFromLocal) {
        thunkAPI.dispatch(showToast({ toastText: TOAST_MESSAGES.SYNC_MERGED }));

        // KAN-149, KAN-653. "Your sessions are here", but only when a SESSION
        // arrived.
        //
        // `changedFromLocal` is deliberately not the test: it is also true for
        // a tombstone propagating, a rank settling, or a timestamp moving --
        // none of which the user can see, let alone be pleased by. "A session I
        // saved elsewhere is now here" is the one that demonstrates sync works,
        // and it is the only one worth spending a prompt on.
        const localIds = new Set(
          tabDataFromLocalStorage.tabGroups.map((group) => group.tabGroupId)
        );
        const arrived = merged.tabGroups.some(
          (group) =>
            !localIds.has(group.tabGroupId) &&
            !isSampleSession(group.tabGroupId)
        );
        if (arrived) {
          thunkAPI.dispatch(noteReviewMoment({ kind: 'sessionsArrived' }));
        }
      }

      if (changedForThisPage) {
        // D12 (KAN-279). The merge brought in a change this page did not make;
        // an undo must never reverse it. The toast above names the moment when
        // it came from another device; another page's change has none.
        thunkAPI.dispatch(resetHistory({ tabContainerDataState: loaded }));
      } else if (!state.globalState.hasSyncedBefore) {
        // reset presentState in the undoRedoState
        thunkAPI.dispatch(setPresentStartup({ tabContainerDataState: loaded }));
      }
      thunkAPI.dispatch(setHasSyncedBefore());
    } else if (tabDataFromCloud) {
      // newly installed returning user - data present only on cloud
      const loaded = thunkAPI.dispatch(loadSessionsIntoPage(tabDataFromCloud));
      // KAN-653. The plainest "Your sessions are here" of all: a device that
      // held nothing now holds them. Judged on what was LOADED, which leaves
      // out a sample an older version synced (KAN-600).
      if (loaded.tabGroups.some((g) => !isSampleSession(g.tabGroupId))) {
        thunkAPI.dispatch(noteReviewMoment({ kind: 'sessionsArrived' }));
      }
      thunkAPI.dispatch(setIsNotDirty());
      thunkAPI.dispatch(setSyncStatus(`success`));
      thunkAPI.dispatch(recordSyncedNow());
      if (!state.globalState.hasSyncedBefore) {
        // reset presentState in the undoRedoState
        thunkAPI.dispatch(
          setPresentStartup({
            tabContainerDataState: loaded,
          })
        );
      }
      thunkAPI.dispatch(setHasSyncedBefore());
    } else if (tabDataFromLocalStorage) {
      // data only on localStorage
      // save back to Firestore
      // KAN-298. The both-sides hold above, for this branch: nothing is
      // loaded or saved while the row is held -- the save would send the
      // pre-release state -- and the sync runs again once it is released.
      // That re-run reads the cloud afresh, so a document another device
      // wrote meanwhile is merged, not written over.
      if (
        storedLoadMustWaitForRelease(
          thunkAPI.getState(),
          tabDataFromLocalStorage
        )
      ) {
        whenDragReleases(() => thunkAPI.dispatch(resyncAfterHold()));
        return;
      }
      const loaded = thunkAPI.dispatch(
        loadStoredSessionsIntoPage(tabDataFromLocalStorage)
      );
      thunkAPI.dispatch(setIsDirtyWithoutSync());
      thunkAPI.dispatch(saveToFirestoreIfDirty(docId));
      if (!state.globalState.hasSyncedBefore) {
        // reset presentState in the undoRedoState
        thunkAPI.dispatch(
          setPresentStartup({
            tabContainerDataState: loaded,
          })
        );
      }
      thunkAPI.dispatch(setHasSyncedBefore());
    } else {
      // new user - hey there!
      // KAN-294. Nothing to load, but the empty container is now this page's
      // real state, not a placeholder: a later load keeps its selection.
      thunkAPI.dispatch(endPlaceholderSessions());
      thunkAPI.dispatch(setIsDirtyWithoutSync());
      thunkAPI.dispatch(saveToFirestoreIfDirty(docId));
      thunkAPI.dispatch(setHasSyncedBefore());
    }
  },
  {
    // KAN-269. A sync asked for while one (or its write) is running does not
    // start: it would read, merge and write over the running one. It is not
    // DROPPED either -- the request is often an edit the running sync never
    // saw -- so the rejection is dispatched and becomes isSyncQueued, and the
    // middleware runs one more sync when the count falls to zero.
    condition: (_, { getState }) => getState().globalState.syncsInFlight === 0,
    dispatchConditionRejection: true,
  }
);

// KAN-279 D12. Plain thunk, synchronous on purpose: dropOnTop applies this and
// then the drop in one tick, and the drop must land on the merged list.
// Merged with localStorage as it is NOW: another page may have written while
// the row was held, and the merge is what combines both without loss.
export const applyHeldCloudMerge =
  (
    merged: TabMasterContainer
  ): ThunkAction<void, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const local = readLocalSessions(getState().tabContainerDataState);
    const combined = isValidTabMasterContainer(local)
      ? mergeTabContainers(local, merged, Date.now()).merged
      : merged;
    const loaded = dispatch(loadSessionsIntoPage(combined));
    dispatch(resetHistory({ tabContainerDataState: loaded }));
    dispatch(showToast({ toastText: TOAST_MESSAGES.SYNC_MERGED }));

    // KAN-149, KAN-653, mirrored from syncStateWithFirestore's both-sides
    // branch: an ask only when a SESSION arrived, judged against what
    // localStorage held right before THIS merge -- not what the popup had
    // when the drag began, since another page may have written since.
    const localIds = new Set(
      isValidTabMasterContainer(local)
        ? local.tabGroups.map((group) => group.tabGroupId)
        : []
    );
    const arrived = combined.tabGroups.some(
      (group) =>
        !localIds.has(group.tabGroupId) && !isSampleSession(group.tabGroupId)
    );
    if (arrived) dispatch(noteReviewMoment({ kind: 'sessionsArrived' }));

    dispatch(resyncAfterHold());
  };

// Runs the sync a drag hold cut short, once the row is released. KAN-290. The
// same gate drainQueuedSync (customMiddleware.ts) uses, not cloudSyncAllowed:
// that also requires Auto Sync, but "Sync now" is a manual sync that works
// with Auto Sync OFF, and a manual sync held by a drag must still re-sync once
// released. It must not run if sign-in or consent was withdrawn while the row
// was held.
const resyncAfterHold =
  (): ThunkAction<void, RootState, unknown, UnknownAction> =>
  (dispatch, getState) => {
    const { globalState, settingsDataState } = getState();
    if (
      globalState.isSignedIn &&
      globalState.isFirebaseAuthed &&
      settingsDataState.cloudConsent === 'granted'
    ) {
      dispatch(syncStateWithFirestore());
    } else {
      // The held run returned before it could settle syncStatus off
      // 'loading' (it deferred to this re-sync instead). With the gate
      // closed, that re-sync never happens. A drop's edit would set 'idle'
      // anyway, but after a cancel nothing else will -- without this the
      // header's spinner sticks on 'loading' until the next edit.
      dispatch(setSyncStatus('idle'));
    }
  };

/**
 * A sync someone asked for: the header's Sync now and the consent dialog's
 * sync-once. It waits for the Firebase session first (KAN-266), because a
 * read before sign-in lands is denied and a denied read is not "no document".
 *
 * A failed sign-in ends here as a failed sync (KAN-289): the sync_problem
 * glyph and the "Last sync failed" card, and no read, since without
 * request.auth the rules would deny it anyway. The next click signs in again.
 */
export const syncNowWhenSignedIn =
  () =>
  async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    dispatch(setSyncNowRunning(true));
    try {
      // KAN-599. A yes on a device with no id yet mints it before this reads.
      await dispatch(mintDeviceIdIfNone());
      if (!getState().globalState.userId) {
        dispatch(setSyncStatus('error'));
        return;
      }
      try {
        await ensureCloudSessionReady(dispatch);
      } catch (error) {
        console.warn('Sync not started: sign-in failed:', error);
        dispatch(setSyncStatus('error'));
        return;
      }
      await dispatch(syncStateWithFirestore());
    } finally {
      dispatch(setSyncNowRunning(false));
    }
  };

// KAN-719. The id Delete cloud data acts on, read locally and never minted, or null after saying why there is none.
const storedIdOrToast = async (
  dispatch: AppDispatch
): Promise<string | null> => {
  const stored = await dispatch(readStoredDeviceId());
  if (stored.kind === 'id') return stored.id;
  const toastText = {
    none: TOAST_MESSAGES.NO_CLOUD_DATA_TO_DELETE,
    unusable: TOAST_MESSAGES.UNREADABLE_ACCOUNT_TOKEN,
    unreadable: TOAST_MESSAGES.CLOUD_DATA_DELETE_FAILED,
  }[stored.kind];
  dispatch(showToast({ toastText }));
  return null;
};

// KAN-759. The notice's "Turn sync on": the yes the cloud
// question would give, Auto sync as it was, and this device's sessions
// uploaded as the new cloud copy (the first sync after a yes may upload).
export const turnSyncBackOn =
  () =>
  async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    const wasAutoSync =
      getState().settingsDataState.cloudDeletedElsewhere?.wasAutoSync ?? false;
    dispatch(closeCloudDeletedNotice());
    dispatch(grantCloudConsent());
    dispatch(setAutoSync(wasAutoSync));
    await dispatch(syncNowWhenSignedIn());
  };

// KAN-719. Reads the cloud for the document; signs in first because the rules need request.auth (KAN-259).
const signInAndCheckCloudDocument = async (
  dispatch: AppDispatch,
  userId: string
): Promise<boolean> => {
  await ensureCloudSessionReady(dispatch);
  return cloudDocumentExists(userId);
};

// KAN-719. The Delete cloud data press: the dialog opens only if the cloud holds something; granted checks first, otherwise the confirm does.
export const askToDeleteCloudData =
  () =>
  async (dispatch: AppDispatch, getState: () => RootState): Promise<void> => {
    if (isDeleteCloudDataRunning(getState())) return;
    dispatch(deleteCheckStarted(performance.now()));
    try {
      const userId = await storedIdOrToast(dispatch);
      if (userId === null) return;
      if (getState().settingsDataState.cloudConsent !== 'granted') {
        dispatch(openDeleteCloudDataModal());
        return;
      }
      try {
        if (await signInAndCheckCloudDocument(dispatch, userId)) {
          dispatch(openDeleteCloudDataModal());
        } else {
          dispatch(
            showToast({ toastText: TOAST_MESSAGES.NO_CLOUD_DATA_TO_DELETE })
          );
        }
      } catch (error) {
        console.warn('askToDeleteCloudData: cloud check failed:', error);
        dispatch(
          showToast({ toastText: TOAST_MESSAGES.CLOUD_DATA_DELETE_FAILED })
        );
      }
    } finally {
      dispatch(deleteCheckEnded());
    }
  };

// KAN-254. Deletes the document under the token and turns Auto Sync off on
// THIS device -- otherwise the next edit re-uploads everything and the delete
// was theatre. Local sessions are untouched, and so is the token: minting a
// fresh one would detach this device from the document but leave it standing.
// Other devices on the same profile keep their copy and, finding the document
// gone on their next sync, turn sync off rather than upload it (KAN-759).
//
// On failure nothing changes but the toast: reporting "deleted" for a
// document that is still there is the one outcome worse than an error.
//
// KAN-719. Reads before it deletes: no document is "No cloud data to delete."
export const deleteCloudData = createAsyncThunk<
  void,
  void,
  { state: RootState }
>(
  'global/deleteCloudData',
  async (_, thunkAPI) => {
    const dispatch = thunkAPI.dispatch as AppDispatch;
    dispatch(closeDeleteCloudDataModal());
    dispatch(deletingStarted(performance.now()));
    try {
      const userId = await storedIdOrToast(dispatch);
      if (userId === null) return;
      try {
        // KAN-259. With lazy sign-in a user who declined the cloud may never
        // have signed in, so the read starts the session and waits for it.
        if (!(await signInAndCheckCloudDocument(dispatch, userId))) {
          dispatch(
            showToast({ toastText: TOAST_MESSAGES.NO_CLOUD_DATA_TO_DELETE })
          );
          return;
        }
        await deleteFromFirestore(userId);
      } catch (error) {
        console.warn('deleteCloudData: sign-in, read or delete failed:', error);
        dispatch(
          showToast({ toastText: TOAST_MESSAGES.CLOUD_DATA_DELETE_FAILED })
        );
        return;
      }
      // KAN-632. Not Auto Sync alone: with the yes kept, one cloud-button press re-uploaded everything unasked.
      dispatch(declineCloudConsent());
      dispatch(forgetLastSync());
      dispatch(setSyncStatus('idle'));
      dispatch(showToast({ toastText: TOAST_MESSAGES.CLOUD_DATA_DELETED }));
    } finally {
      dispatch(deletingEnded());
    }
  },
  // KAN-750. One check or delete at a time.
  { condition: (_, { getState }) => !isDeleteCloudDataRunning(getState()) }
);

/**
 * The tail every answer to "Load a backup" shares (KAN-252,
 * KAN-261): mark dirty, write to the cloud only with Auto Sync on and consent
 * given (KAN-257, KAN-415 -- otherwise the container stays dirty and the next
 * allowed sync carries it, like any edit), and say how it went. The local change is done and persisted
 * before the write, so the toast reports the state of the WRITE --
 * requestStatus, not unwrap(): a rejection here is a sync problem, and "Error
 * restoring tabs" would be the one untrue thing to say.
 *
 * `changed` false means the load altered nothing (a merge with nothing new):
 * no dirty flag, so no cloud write of nothing, but the load itself went fine.
 */
// KAN-759. A backup load writes without the sync's read, so a device that has
// synced since its yes checks the document is still there. null: the check
// itself failed, so nothing is known and nothing is written.
async function isCloudDeletedElsewhere(
  dispatch: AppDispatch,
  state: RootState
): Promise<boolean | null> {
  const userId = state.globalState.userId;
  if (!userId || !hasSyncedSinceConsent(state.settingsDataState)) return false;
  try {
    return !(await signInAndCheckCloudDocument(dispatch, userId));
  } catch (error) {
    console.warn('Backup load: could not check the cloud document:', error);
    return null;
  }
}

async function finishBackupLoad(
  thunkAPI: Pick<GetThunkAPI<AsyncThunkConfig>, 'dispatch' | 'getState'>,
  changed: boolean,
  settings: BackupSettings | null
): Promise<void> {
  thunkAPI.dispatch(cancelReplaceSessions());
  // KAN-961. Before the sync and the toast, so the toast is in the backup's language.
  if (settings !== null) {
    await (thunkAPI.dispatch as AppDispatch)(applyBackupSettings(settings));
  }
  let syncFailed = false;
  if (changed) {
    thunkAPI.dispatch(setIsDirty());
    const { settingsDataState } = thunkAPI.getState() as RootState;
    if (cloudSyncAllowed(settingsDataState)) {
      const dispatch = thunkAPI.dispatch as AppDispatch;
      const deletedElsewhere = await isCloudDeletedElsewhere(
        dispatch,
        thunkAPI.getState() as RootState
      );
      if (deletedElsewhere === null) {
        syncFailed = true;
      } else if (deletedElsewhere) {
        dispatch(stopForCloudDeletedElsewhere());
      } else {
        const saveResult = await thunkAPI.dispatch(saveToFirestoreIfDirty());
        syncFailed = saveResult.meta.requestStatus === 'rejected';
      }
    }
  }
  thunkAPI.dispatch(
    showToast({
      toastText: syncFailed
        ? TOAST_MESSAGES.IMPORT_SYNC_FAILED
        : settings !== null
          ? TOAST_MESSAGES.IMPORT_SETTINGS_SUCCESS
          : TOAST_MESSAGES.IMPORT_SUCCESS,
    })
  );
}

/**
 * Replace: the backup in place of everything saved here (KAN-252). The step
 * that used to run straight from the file picker, now the dialog's Replace
 * -- or straight away when nothing is saved here to replace.
 *
 * restoreContainer, not replaceState: a backup written before a session was
 * deleted still contains it and carries no tombstone, but the cloud may hold
 * the one that delete pushed up. Replacing blind lets the next merge re-apply
 * the delete, so the import appears to work and then silently drops it.
 */
// KAN-961. What Replace loads: the file's sessions, and its checked settings or null.
export type BackupLoad = Pick<PendingImport, 'container' | 'settings'>;

export const replaceSessionsFromBackup = createAsyncThunk(
  'global/replaceSessionsFromBackup',
  async ({ container, settings }: BackupLoad, thunkAPI) => {
    thunkAPI.dispatch(
      restoreContainer({ ...container, lastModified: Date.now() })
    );
    await finishBackupLoad(thunkAPI, true, settings);
  }
);

/**
 * A backup has been read and validated; ask, or apply. With nothing saved
 * here the two answers would do the same thing, so it just applies
 * (KAN-252); otherwise the dialog asks Merge or Replace.
 *
 * KAN-265. A thunk, not a component-side branch, because the decision must
 * read the store at DISPATCH time. The component's copy of the container is
 * the render that handled the click, and the file lands seconds later when
 * the OS picker closes -- long enough for a fresh device's boot sync to bring
 * the other device's sessions in. The stale closure still saw nothing here,
 * Replaced without asking, and (KAN-262) buried every one of them cloud-wide.
 */
export const loadSessionsFromBackup = createAsyncThunk(
  'global/loadSessionsFromBackup',
  async (pending: PendingImport, thunkAPI) => {
    const { tabGroups } = (thunkAPI.getState() as RootState)
      .tabContainerDataState;
    if (tabGroups.length === 0) {
      await thunkAPI.dispatch(replaceSessionsFromBackup(pending));
    } else {
      thunkAPI.dispatch(askToReplaceSessions(pending));
    }
  }
);

/**
 * Merge: the backup's sessions that are not here yet, added on top of
 * everything saved here (KAN-261). The reducer holds the rules; this only
 * has to know whether it changed anything, which decides the dirty flag.
 */
export const mergeSessionsFromBackup = createAsyncThunk(
  'global/mergeSessionsFromBackup',
  async (container: TabMasterContainer, thunkAPI) => {
    const before = (thunkAPI.getState() as RootState).tabContainerDataState;
    thunkAPI.dispatch(mergeSessionsFromBackupInternal(container));
    const after = (thunkAPI.getState() as RootState).tabContainerDataState;
    // KAN-961. Merge keeps this computer's settings.
    await finishBackupLoad(thunkAPI, after !== before, null);
  }
);

export const openSettingsPage = createAsyncThunk(
  'global/openSettingsPage',
  async (settingsName: SettingsCategory | undefined, thunkAPI) => {
    if (settingsName) thunkAPI.dispatch(selectCategory(settingsName));
  }
);

// KAN-508. The toasts that report a failure; each stays for NEEDS_YOU_TOAST_MS.
export const ERROR_TOASTS: ReadonlySet<string> = new Set([
  TOAST_MESSAGES.UNREADABLE_ACCOUNT_TOKEN,
  TOAST_MESSAGES.UNREADABLE_CLOUD_DOCUMENT,
  TOAST_MESSAGES.CLOUD_DATA_DELETE_FAILED,
  TOAST_MESSAGES.IMPORT_SYNC_FAILED,
  TOAST_MESSAGES.REOPEN_FAILED,
  TOAST_MESSAGES.STORAGE_FULL,
  TOAST_MESSAGES.BOOKMARKS_UNREADABLE,
  IMPORT_ERROR_FRAME,
  SYNC_SIZE_REFUSAL,
]);

// KAN-349 Q1 C′. The toast announces a saved-session change the user just
// made, so it takes ⌘Z from a Reopen offer showing above it, for good.
// KAN-981. Such a toast names the undo step the change recorded (null when it
// recorded none: a change folded into the step before, or one not kept), so
// undoing that step closes it.
type SavedChangeAnnounced =
  | { announcesSavedChange: true; announcesStep: number | null }
  | { announcesSavedChange?: false; announcesStep?: never };

type ShowToastPayload = SavedChangeAnnounced & {
  toastText: string;
  toastParams?: Record<string, string | number>;
  // KAN-280 O8a. Set only by offerReopen.
  reopenOfferId?: number;
  // KAN-401. Its twin stays: each one is its own event (Copy all links).
  stacksOnTwin?: boolean;
  // KAN-350. A Show chip that puts this session on screen. Twins replace
  // (T5) and the cap applies; T4 is for offers only.
  show?: { tabGroupId: string };
  // KAN-583. An Undo button. Set only when the change announced was just recorded as the latest undo step.
  offersUndo?: boolean;
  // KAN-694, KAN-744 R16, KAN-814. The live step just kept (a sort, or a drop that changed a pin): an Undo button, shown while that step is the newest in the history.
  liveStepId?: number;
  // KAN-906. How many duplicate tabs the save left out: the toast says so after its text.
  leftOut?: number;
  // KAN-1051. An Edit chip: what a Copy all links put on the clipboard.
  edit?: CopyEdit;
};

let lastToastId = 0;

// The same list when no toast offers Undo, so a step that strips nothing changes no state.
const withoutUndo = (toasts: ToastItem[]): ToastItem[] =>
  toasts.some((t) => t.offersUndo)
    ? toasts.map((t) => (t.offersUndo ? { ...t, offersUndo: false } : t))
    : toasts;

// KAN-744 R16. Takes the live step's Undo off every toast but step `keep`'s, so a chip a newer step removed stays removed.
const withoutLiveUndo = (
  toasts: ToastItem[],
  keep: number | null
): ToastItem[] => {
  const strips = (t: ToastItem) =>
    t.liveStepId !== null && t.liveStepId !== keep;
  return toasts.some(strips)
    ? toasts.map((t) => (strips(t) ? { ...t, liveStepId: null } : t))
    : toasts;
};

// Timers and the Reopen registry are settled after every change to the list
// by toastMiddleware, whichever action made it.
export const showToast = createAsyncThunk(
  'global/showToast',
  async (
    {
      toastText,
      toastParams,
      reopenOfferId,
      announcesSavedChange = false,
      announcesStep,
      stacksOnTwin = false,
      show,
      offersUndo = false,
      liveStepId,
      leftOut = 0,
      edit,
    }: ShowToastPayload,
    thunkAPI
  ) => {
    if (!toastText) return;
    lastToastId += 1;
    const id = lastToastId;
    thunkAPI.dispatch(
      toastAdded({
        toast: {
          id,
          text: toastText,
          params: toastParams,
          reopenOffer:
            reopenOfferId === undefined
              ? null
              : {
                  id: reopenOfferId,
                  keepsUndoKey: true,
                  shownAt: nextActionNumber(),
                },
          show: show ?? null,
          offersUndo,
          liveStepId: liveStepId ?? null,
          leftOut,
          edit: edit ?? null,
          // A live step's toast announces that step.
          announcesStep: announcesStep ?? liveStepId ?? null,
        },
        announcesSavedChange,
        stacksOnTwin,
      })
    );
    // A button (Reopen, Show, Undo, Edit) or an error needs the user; anything else is a plain notice.
    const needsYou =
      ERROR_TOASTS.has(toastText) ||
      reopenOfferId !== undefined ||
      show !== undefined ||
      offersUndo ||
      liveStepId !== undefined ||
      edit !== undefined;
    startToastTimer(id, needsYou ? NEEDS_YOU_TOAST_MS : TOAST_MS, () =>
      thunkAPI.dispatch(toastsRemoved([id]))
    );
  }
);

// KAN-349 Q1 C′. The Reopen offer on screen, unless a saved-session change
// announced since has taken the key.
function offerKeepingUndoKey(state: RootState): ToastOffer | null {
  for (const toast of state.globalState.toasts) {
    if (toast.reopenOffer !== null && toast.reopenOffer.keepsUndoKey) {
      return toast.reopenOffer;
    }
  }
  return null;
}

export type UndoKeyTarget =
  { kind: 'offer'; offerId: number } | { kind: 'step' } | null;

// KAN-744 R17. What ⌘Z / Ctrl+Z takes: the offer, unless a live step still in
// the history came after it (then that step, or a newer one above it, is the
// newest); else the newest step in the history; else nothing.
export function selectUndoKeyTarget(state: RootState): UndoKeyTarget {
  const offer = offerKeepingUndoKey(state);
  const live = selectLastLiveStepId(state);
  if (offer !== null && (live === null || live < offer.shownAt)) {
    return { kind: 'offer', offerId: offer.id };
  }
  return state.undoRedo.past.length > 0 ? { kind: 'step' } : null;
}

// Never below zero: a settle without a counted start would otherwise let the
// next real sync through while another runs.
function endCloudCall(state: Global): void {
  state.syncsInFlight = Math.max(0, state.syncsInFlight - 1);
}

function markDirty(state: Global): void {
  state.isDirty = true;
  state.syncStatus = 'idle';
}

export const globalStateSlice = createSlice({
  name: 'globalState',
  initialState,
  reducers: {
    openReviewCard: (state, action: PayloadAction<ReviewCardShown>) => {
      state.reviewCard = action.payload;
    },

    closeReviewCard: (state) => {
      state.reviewCard = null;
    },

    openTabGroupsPrompt: (state, action: PayloadAction<number>) => {
      state.tabGroupsPromptCount = action.payload;
    },

    closeTabGroupsPrompt: (state) => {
      state.tabGroupsPromptCount = null;
    },
    openWhatsNew: (state, action: PayloadAction<ShownRelease[]>) => {
      state.whatsNew = action.payload;
    },
    closeWhatsNew: (state) => {
      state.whatsNew = null;
    },

    openFocusModal: (state, action: PayloadAction<FocusRequest>) => {
      state.focusRequest = action.payload;
    },

    closeFocusModal: (state) => {
      state.focusRequest = null;
    },

    openDeleteCloudDataModal: (state) => {
      state.isDeleteCloudDataModalOpen = true;
    },

    closeDeleteCloudDataModal: (state) => {
      state.isDeleteCloudDataModalOpen = false;
    },

    openImportBookmarks: (state) => {
      state.isImportBookmarksOpen = true;
    },

    requestImportButtonFocus: (state) => {
      state.isImportButtonFocusRequested = true;
    },

    importButtonFocused: (state) => {
      state.isImportButtonFocusRequested = false;
    },

    closeImportBookmarks: (state) => {
      state.isImportBookmarksOpen = false;
    },

    openCloudDeletedNotice: (state) => {
      state.isCloudDeletedNoticeOpen = true;
    },

    closeCloudDeletedNotice: (state) => {
      state.isCloudDeletedNoticeOpen = false;
    },

    // KAN-252. Opens "Replace your saved sessions?" for a backup that has
    // already been read and validated. Cancel forgets it; Replace is the
    // replaceSessionsFromBackup thunk, which clears it on the way.
    askToReplaceSessions: (state, action: PayloadAction<PendingImport>) => {
      state.pendingImport = action.payload;
    },

    cancelReplaceSessions: (state) => {
      state.pendingImport = null;
    },

    openCloudConsentModal: (
      state,
      action: PayloadAction<CloudConsentRequest>
    ) => {
      state.isCloudConsentModalOpen = true;
      state.cloudConsentVariant = action.payload.variant;
      state.cloudConsentThen = action.payload.then ?? null;
    },

    closeCloudConsentModal: (state) => {
      state.isCloudConsentModalOpen = false;
    },

    openPinGuide: (state) => {
      state.isPinGuideOpen = true;
    },

    closePinGuide: (state) => {
      state.isPinGuideOpen = false;
    },

    openSetup: (
      state,
      action: PayloadAction<
        { leadsToPinGuide?: boolean; isReplay?: boolean } | undefined
      >
    ) => {
      state.isSetupOpen = true;
      state.doesSetupLeadToPinGuide = action.payload?.leadsToPinGuide ?? true;
      state.isSetupReplay = action.payload?.isReplay ?? false;
    },

    closeSetup: (state) => {
      state.isSetupOpen = false;
    },

    openReplayNote: (
      state,
      action: PayloadAction<{
        leadsToSetup: boolean;
        leadsToEnding: boolean;
        isAfterHelpTour: boolean;
      }>
    ) => {
      state.isReplayNoteOpen = true;
      state.doesReplayNoteLeadToSetup = action.payload.leadsToSetup;
      state.doesReplayNoteLeadToEnding = action.payload.leadsToEnding;
      state.isReplayNoteAfterHelpTour = action.payload.isAfterHelpTour;
    },

    closeReplayNote: (state) => {
      state.isReplayNoteOpen = false;
    },

    setEndingCard: (state, action: PayloadAction<EndingCard | null>) => {
      state.endingCard = action.payload;
    },

    openFullViewCallout: (state) => {
      state.isFullViewCalloutOpen = true;
    },

    closeFullViewCallout: (state) => {
      state.isFullViewCalloutOpen = false;
    },

    noteFirstSave: (state) => {
      state.firstSavePops += 1;
    },

    noteSessionSaved: (state) => {
      state.sessionSaves += 1;
    },

    setFirstSavePopping: (state, action: PayloadAction<boolean>) => {
      state.isFirstSavePopping = action.payload;
    },

    setSearchInputText: (state, action: PayloadAction<string>) => {
      state.searchInputText = action.payload;
    },

    toastAdded: (
      state,
      action: PayloadAction<{
        toast: ToastItem;
        announcesSavedChange: boolean;
        stacksOnTwin: boolean;
      }>
    ) => {
      state.toasts = addToast(
        state.toasts,
        action.payload.toast,
        action.payload.announcesSavedChange,
        action.payload.stacksOnTwin
      );
    },

    toastsRemoved: (state, action: PayloadAction<number[]>) => {
      const gone = new Set(action.payload);
      state.toasts = state.toasts.filter((t) => !gone.has(t.id));
    },

    // KAN-981. An undo closes only the toasts announcing the step it took.
    stepToastsClosed: (state, action: PayloadAction<number>) => {
      state.toasts = state.toasts.filter(
        (t) => t.announcesStep !== action.payload
      );
    },

    // Opening or leaving Settings clears the stack.
    closeAllToasts: (state) => {
      state.toasts = [];
    },

    // The offer was taken (Reopen or ⌘Z), so its toast goes. Only that one.
    closeOfferToast: (state, action: PayloadAction<number>) => {
      state.toasts = state.toasts.filter(
        (t) => t.reopenOffer?.id !== action.payload
      );
    },

    closeSettingsPage: (state) => {
      state.isSettingsPage = false;
    },

    setIsNotDirty: (state) => {
      state.isDirty = false;
    },

    // "The user changed something." customMiddleware watches for this action
    // and schedules a debounced sync, so it must only be dispatched from
    // outside a sync.
    setIsDirty: (state) => {
      markDirty(state);
    },

    // The same flag, deliberately a different action type.
    //
    // The three branches of syncStateWithFirestore that persist something all
    // need isDirty set, because that is what saveToFirestoreIfDirty checks -
    // but they run *inside* a sync. Dispatching setIsDirty there makes the
    // middleware schedule another full sync, so every write costs an extra
    // round trip, and any state the two sides keep disagreeing on becomes an
    // unbounded write loop.
    setIsDirtyWithoutSync: (state) => {
      markDirty(state);
    },

    setSignedIn: (state) => {
      state.isSignedIn = true;
    },

    // Dispatched only by observeAuthState. Deliberately does not touch
    // isSignedIn: conflating the two is the defect these exist to separate.
    setFirebaseAuthed: (state) => {
      state.isFirebaseAuthed = true;
    },

    setFirebaseUnauthed: (state) => {
      state.isFirebaseAuthed = false;
    },

    setCloudConfigured: (state, action: PayloadAction<boolean>) => {
      state.isCloudConfigured = action.payload;
    },

    setHasSyncedBefore: (state) => {
      state.hasSyncedBefore = true;
    },

    endPlaceholderSessions: (state) => {
      state.holdsPlaceholderSessions = false;
    },

    // KAN-269. The middleware takes the queued sync as it runs it, so a
    // second drain in the same tick finds nothing to run.
    takeQueuedSync: (state) => {
      state.isSyncQueued = false;
    },

    setLoggedOut: (state) => {
      state.isSignedIn = false;
      state.syncStatus = 'idle';
    },

    setSyncStatus: (
      state,
      action: PayloadAction<'idle' | 'loading' | 'success' | 'error'>
    ) => {
      state.syncStatus = action.payload;
    },
    setSyncNowRunning: (state, action: PayloadAction<boolean>) => {
      state.isSyncNowRunning = action.payload;
    },
    deleteCheckStarted: (state, action: PayloadAction<number>) => {
      state.deleteCheckStartedAt = action.payload;
    },
    deleteCheckEnded: (state) => {
      state.deleteCheckStartedAt = null;
    },
    deletingStarted: (state, action: PayloadAction<number>) => {
      state.deletingStartedAt = action.payload;
    },
    deletingEnded: (state) => {
      state.deletingStartedAt = null;
    },
    authListenerSignInFailed: (state) => {
      state.hasAuthListenerSignInFailed = true;
    },

    setUserId: (state, action: PayloadAction<string>) => {
      state.userId = action.payload;
    },

    removeUserId: (state) => {
      state.userId = null;
    },

    setAwaitsDeviceId: (state, action: PayloadAction<boolean>) => {
      state.awaitsDeviceId = action.payload;
    },
    deviceIdReadFinished: (state) => {
      state.hasReadDeviceId = true;
    },

    replaceState: (state, action: PayloadAction<typeof state>) =>
      action.payload,

    setHasTabGroupsPermission: (state, action: PayloadAction<boolean>) => {
      state.hasTabGroupsPermission = action.payload;
    },

    // One window's chevron (KAN-206). Folding a window in a session other than
    // the one currently recorded DISCARDS the old set rather than merging into
    // it: the set names a single session, and two sessions' ids in one list is
    // the bare-list shape this deliberately avoids.
    //
    // Neither this nor setAllWindowsCollapsed calls markDirty, and that is the
    // whole of what keeps a fold out of Firestore and off the undo stack.
    // Adding markDirty here is the control for the test that says so.
    toggleWindowCollapse: (
      state,
      action: PayloadAction<{ tabGroupId: string; windowId: string }>
    ) => {
      const { tabGroupId, windowId } = action.payload;
      const current =
        state.collapsedWindows?.tabGroupId === tabGroupId
          ? state.collapsedWindows.windowIds
          : [];
      const next = current.includes(windowId)
        ? current.filter((id) => id !== windowId)
        : [...current, windowId];
      state.collapsedWindows = { tabGroupId, windowIds: next };
    },

    // KAN-379. Keeps a window open that a drop landed in. Removes, never
    // toggles, so it is idempotent; no markDirty, same as the fold above.
    expandWindow: (
      state,
      action: PayloadAction<{ tabGroupId: string; windowId: string }>
    ) => {
      const { tabGroupId, windowId } = action.payload;
      if (state.collapsedWindows?.tabGroupId !== tabGroupId) return;
      state.collapsedWindows.windowIds =
        state.collapsedWindows.windowIds.filter((id) => id !== windowId);
    },

    // The header control (KAN-206). The caller decides WHICH windows are
    // folded, because it is the one holding the session's window list; this
    // only records the answer. Passing [] is how "expand all" is said.
    setAllWindowsCollapsed: (
      state,
      action: PayloadAction<{ tabGroupId: string; windowIds: string[] }>
    ) => {
      state.collapsedWindows = action.payload;
    },

    peekSavedSession: (state) => {
      state.isPeekingSavedSession = true;
    },

    endSavedSessionPeek: (state) => {
      state.isPeekingSavedSession = false;
    },

    peekOpenNow: (state) => {
      state.isPeekingOpenNow = true;
    },

    endOpenNowPeek: (state) => {
      state.isPeekingOpenNow = false;
    },

    requestSessionRename: (state, action: PayloadAction<string>) => {
      state.sessionRenameRequest = action.payload;
    },

    clearSessionRenameRequest: (state) => {
      state.sessionRenameRequest = null;
    },

    runShownHere: (state) => {
      state.isRunHere = true;
      state.hasRunShownHere = true;
    },

    runStoppedHere: (state) => {
      state.isRunHere = false;
      state.runSaveCard = null;
      state.runPinCard = null;
      state.runSaveEcho = null;
      state.runDragsTried = NO_DRAGS_TRIED;
    },

    runDragTried: (state, action: PayloadAction<RunDragWay>) => {
      state.runDragsTried[action.payload] = true;
    },

    setRunSaveCard: (state, action: PayloadAction<RunSaveCard | null>) => {
      state.runSaveCard = action.payload;
    },

    setRunPinCard: (state, action: PayloadAction<RunPinCard | null>) => {
      state.runPinCard = action.payload;
    },

    setRunSaveEcho: (state, action: PayloadAction<string | null>) => {
      state.runSaveEcho = action.payload;
    },
  },

  extraReducers: (builder) => {
    builder
      // KAN-583. Undo steps back from the latest step only. A new step (L1),
      // saved or live (KAN-744 R16), or a reset history leaves the older toast
      // with no step of its own to undo, so it keeps its text and loses the
      // button; the undo of a step closes its toast (KAN-981, takeStep). A new
      // step takes a sort toast's Undo off too, for good; a reset keeps it,
      // since live steps outlive it (R14).
      .addCase(set, (state) => {
        state.toasts = withoutLiveUndo(withoutUndo(state.toasts), null);
      })
      .addCase(pushLiveStep, (state, action) => {
        state.toasts = withoutLiveUndo(
          withoutUndo(state.toasts),
          action.payload.id
        );
      })
      .addCase(resetHistory, (state) => {
        state.toasts = withoutUndo(state.toasts);
      })
      // KAN-206. Leaving a session forgets how it was folded.
      //
      // This is the half of the reset that the tabGroupId pairing does NOT
      // provide, and believing otherwise is the mistake this case exists to
      // correct. Pairing stops one session's folds reaching a DIFFERENT
      // session; it does nothing about returning to the same one, where the
      // recorded set still names the session on screen and folds it on arrival.
      // collapseAllWindows.test.tsx switches away AND BACK for that reason --
      // the intuitive "switch away and check the other session" passes without
      // this case.
      //
      // Guarded on the session actually CHANGING rather than clearing on every
      // selection, because selecting the session already open is reachable:
      // clicking its row in the left pane dispatches this with the id it
      // already holds (TabGroupEntryContainer:229). Unguarded, clicking the row
      // you are already reading would unfold everything you had just folded.
      //
      // NOT for the reason a first draft of this comment gave. It cited the
      // search effect re-selecting the first result on every keystroke, which
      // customMiddleware's viewStateOnlyActions note still describes -- but
      // that effect has since grown a guard of its own
      // (TabGroupEntryContainer:104) and keeps the selection when it is still
      // among the results, so it does not re-dispatch per keystroke.
      .addCase(selectTabContainer, (state, action) => {
        if (
          state.collapsedWindows &&
          state.collapsedWindows.tabGroupId !== action.payload
        ) {
          state.collapsedWindows = null;
        }
      })
      // KAN-263. A sync is read-then-write, and the header reads syncStatus.
      // Only the write's pending was wired, so for the whole cloud read the
      // status stayed where the last edit left it ('idle', via markDirty) and
      // the header offered "sync now" for a sync already running -- a live
      // button that starts a second, overlapping sync (KAN-264). The thunk
      // body sets every completion status itself; it cannot set the start.
      .addCase(syncStateWithFirestore.pending, (state) => {
        state.syncStatus = 'loading';
        state.hasStartedSync = true;
        state.syncsInFlight += 1;
      })
      .addCase(syncStateWithFirestore.fulfilled, (state) => {
        endCloudCall(state);
      })
      .addCase(syncStateWithFirestore.rejected, (state, action) => {
        // KAN-269. Postponed, not failed: the condition declined it because
        // another sync is running. It never started, so there is nothing to
        // count down and no failure to paint.
        if (action.meta.condition) {
          state.isSyncQueued = true;
          return;
        }
        endCloudCall(state);
        state.syncStatus = 'error';
      })
      .addCase(saveToFirestoreIfDirty.pending, (state) => {
        state.syncStatus = 'loading';
        state.hasStartedSync = true;
        state.syncsInFlight += 1;
      })
      .addCase(saveToFirestoreIfDirty.fulfilled, (state) => {
        endCloudCall(state);
        if (state.isSignedIn && !state.isDirty) {
          state.syncStatus = 'success';
        } else {
          state.syncStatus = 'idle';
        }
      })
      .addCase(saveToFirestoreIfDirty.rejected, (state) => {
        endCloudCall(state);
        state.syncStatus = 'error';
      })
      .addCase(openSettingsPage.fulfilled, (state) => {
        state.isSettingsPage = true;
        // Back from Settings shows every session (Q2).
        state.searchInputText = '';
      })
      .addCase(showToast.fulfilled, () => {})
      // KAN-294. Any action of the sessions slice means the store no longer
      // holds the placeholder: a load, another page's sessions taken in, or
      // this page's own edit. By prefix, because it is every reducer of that
      // slice, present and future; its thunks are 'global/...' and do not
      // match, but each ends in one of its reducers, which does.
      .addMatcher(
        (action: UnknownAction) =>
          action.type.startsWith(`${TAB_CONTAINER_SLICE_NAME}/`),
        (state) => {
          state.holdsPlaceholderSessions = false;
        }
      );
  },
});

export const {
  openReviewCard,
  closeReviewCard,
  openTabGroupsPrompt,
  closeTabGroupsPrompt,
  openWhatsNew,
  closeWhatsNew,
  openFocusModal,
  closeFocusModal,
  openDeleteCloudDataModal,
  closeDeleteCloudDataModal,
  openImportBookmarks,
  closeImportBookmarks,
  requestImportButtonFocus,
  importButtonFocused,
  openCloudDeletedNotice,
  closeCloudDeletedNotice,
  askToReplaceSessions,
  cancelReplaceSessions,
  openCloudConsentModal,
  closeCloudConsentModal,
  openPinGuide,
  closePinGuide,
  openSetup,
  closeSetup,
  openReplayNote,
  closeReplayNote,
  setEndingCard,
  openFullViewCallout,
  closeFullViewCallout,
  noteFirstSave,
  noteSessionSaved,
  setFirstSavePopping,
  setSearchInputText,
  toastAdded,
  toastsRemoved,
  stepToastsClosed,
  closeAllToasts,
  closeOfferToast,
  closeSettingsPage,
  setIsDirty,
  setIsDirtyWithoutSync,
  setIsNotDirty,
  setSignedIn,
  setFirebaseAuthed,
  takeQueuedSync,
  setCloudConfigured,
  setFirebaseUnauthed,
  setHasSyncedBefore,
  endPlaceholderSessions,
  setLoggedOut,
  setSyncStatus,
  setSyncNowRunning,
  deleteCheckStarted,
  deleteCheckEnded,
  deletingStarted,
  deletingEnded,
  authListenerSignInFailed,
  setUserId,
  removeUserId,
  setAwaitsDeviceId,
  deviceIdReadFinished,
  setHasTabGroupsPermission,
  toggleWindowCollapse,
  expandWindow,
  setAllWindowsCollapsed,
  peekSavedSession,
  endSavedSessionPeek,
  peekOpenNow,
  endOpenNowPeek,
  requestSessionRename,
  clearSessionRenameRequest,
  runShownHere,
  runStoppedHere,
  setRunSaveCard,
  runDragTried,
  setRunPinCard,
  setRunSaveEcho,
} = globalStateSlice.actions;

// KAN-750. Signed in and set to sync, but no sync has begun: the slow
// Firebase sign-in is pending. The glyph shows this wait as syncing; a failed
// sign-in ends it (R14).
export const selectAwaitsBootSync = (state: RootState): boolean =>
  state.globalState.isSignedIn &&
  cloudSyncAllowed(state.settingsDataState) &&
  state.globalState.isCloudConfigured &&
  !state.globalState.hasStartedSync &&
  !state.globalState.hasAuthListenerSignInFailed;

// KAN-750. A Delete cloud data check or delete is running: a second does not start.
export const isDeleteCloudDataRunning = (state: RootState): boolean =>
  state.globalState.deleteCheckStartedAt !== null ||
  state.globalState.deletingStartedAt !== null;

export default globalStateSlice.reducer;
