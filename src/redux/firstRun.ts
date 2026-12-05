import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';
import { v4 as uuidv4 } from 'uuid';

import type { AppDispatch, RootState } from './store';
import { backToTourAndSetup, followWithSetup } from './firstOpenFollowUps';
import { shouldShowSetup } from '../utils/functions/onboarding';
import { TOAST_MESSAGES } from '../utils/constants/common';
import {
  requestEnding,
  selectEndingTarget,
  selectIsEndingShown,
} from './onboardingEnding';
import { showSession } from './showSession';
import { selectIsSavedSessionFolded } from './savedSessionFold';
import {
  closeCloudConsentModal,
  closeFullViewCallout,
  closeReplayNote,
  closeSettingsPage,
  openCloudConsentModal,
  openReplayNote,
  openSetup,
  runDragTried,
  runShownHere,
  runStoppedHere,
  setEndingCard,
  setRunPinCard,
  setRunSaveCard,
  setRunSaveEcho,
  setSearchInputText,
  type RunDragWay,
} from './slices/globalStateSlice';
import {
  beginSetup,
  countWelcomeShow,
  endFirstRun,
  markFullViewCalloutSeen,
  recordFirstRun,
  setFirstRunSession,
  setFirstRunSessionNameTyped,
  setFirstRunStep,
  setPinTabKeeperInNewWindows,
} from './slices/settingsDataStateSlice';
import {
  deleteTabContainerInternal,
  saveToTabContainerInternal,
} from './slices/tabContainerDataStateSlice';
import {
  buildSampleSession,
  holdsOnlySampleTabs,
  isSampleSession,
  type SampleNames,
} from '../utils/functions/sampleSession';
import {
  latestSession,
  needsSession,
  newRun,
  nextRunStep,
  pinCardFor,
  previousRunStep,
  runStepKind,
  sessionsForRun,
  stepKindOf,
  type FirstRun,
  type RunPinCard,
  type RunAtOpen,
  type RunEnding,
  type RunHello,
  type RunStep,
  type RunView,
} from '../utils/functions/firstRun';
import { holdTourLock, RUN_LOCK } from '../utils/functions/tourLock';
import {
  isSearchActive,
  selectVisibleTabGroups,
} from '../utils/functions/local';
import { storedSessionCount } from '../utils/functions/storedSessions';
import { selectImportedSessionIds } from './bookmarkImport';
import { hasTabsToSave } from '../utils/functions/capture';
import { isTabView } from '../utils/functions/viewMode';
import { requestTabView } from '../utils/functions/popOut';
import type { DefaultView } from '../utils/functions/defaultView';

// The guided first run in this page: starting it, moving it, ending it.

type Thunk<R> = ThunkAction<R, RootState, unknown, UnknownAction>;

// A lock's release is no application data; one per store, so a test can stand up two pages.
const locks = new WeakMap<() => RootState, Promise<() => void>>();

// Leaves and ends in this page so far: a start or resume that waited for the lock across one stands down.
const leavesAndEnds = new WeakMap<() => RootState, number>();
const leavesAndEndsSoFar = (getState: () => RootState): number =>
  leavesAndEnds.get(getState) ?? 0;
const countLeaveOrEnd = (getState: () => RootState): void => {
  leavesAndEnds.set(getState, leavesAndEndsSoFar(getState) + 1);
};

export const thisView = (): RunView => (isTabView() ? 'full' : 'popup');

// The record, while it runs in this view and this page shows it.
export const selectRunHere = (state: RootState): FirstRun | null => {
  const run = state.settingsDataState.firstRun;
  return state.globalState.isRunHere &&
    run !== null &&
    run.ended === null &&
    run.view === thisView()
    ? run
    : null;
};

// Round 2 (KAN-1023). The full view's drag step is showing here.
export const selectIsDragStepHere = (state: RootState): boolean => {
  const run = selectRunHere(state);
  return run !== null && stepKindOf(run) === 'drag';
};

// A drop that landed: at the drag step, its way ticks in the card. A copy
// counts only into the run's own session, the one the card names.
export const noteRunDrag =
  (
    drop: { way: 'opened' } | { way: 'saved'; intoSessionId: string }
  ): Thunk<void> =>
  (dispatch, getState) => {
    const state = getState();
    if (!selectIsDragStepHere(state)) return;
    if (
      drop.way === 'saved' &&
      drop.intoSessionId !== selectRunHere(state)?.sessionId
    ) {
      return;
    }
    const way: RunDragWay = drop.way;
    dispatch(runDragTried(way));
  };

// R3. Settings or a search hide every card; another session or the fold hides a session step's.
export const selectIsRunCardShown = (state: RootState): boolean => {
  const run = selectRunHere(state);
  if (run === null || state.globalState.isSettingsPage) return false;
  if (isSearchActive(state.globalState.searchInputText)) return false;
  const kind = stepKindOf(run);
  if (kind === null || !needsSession(kind)) return true;
  if (isTabView() && selectIsSavedSessionFolded(state)) return false;
  const shown = selectVisibleTabGroups(
    state.tabContainerDataState.tabGroups,
    state.globalState.searchInputText,
    state.globalState.hasTabGroupsPermission
  )[0];
  return run.sessionId !== null && shown?.tabGroupId === run.sessionId;
};

// KAN-582: not 'delete', which points at the session header's ⋮.
const ROW_KINDS = ['row', 'open', 'switch', 'replace'] as const;

// Spec delta 2: the row the run points at is drawn engaged, so its Open, Switch and Delete show.
export const selectRunEngagedRowId = (state: RootState): string | null => {
  const run = selectRunHere(state);
  if (run === null || !selectIsRunCardShown(state)) return null;
  const kind = stepKindOf(run);
  return ROW_KINDS.some((k) => k === kind) ? run.sessionId : null;
};

// KAN-879. The ending card's row, drawn engaged so its Open shows.
export const selectEndingRowId = (state: RootState): string | null => {
  if (!selectIsEndingShown(state)) return null;
  const target = selectEndingTarget(state);
  return target.kind === 'session' ? target.sessionId : null;
};

// Hard rule 2: while the Delete step shows, the run's Delete (in its header's ⋮) explains only.
export const selectRunHoldsDelete = (
  state: RootState,
  tabGroupId: string
): boolean => {
  const run = selectRunHere(state);
  return (
    run !== null && run.sessionId === tabGroupId && stepKindOf(run) === 'delete'
  );
};

// The row button the current step lights, if it is one the run also blocks.
export const selectRunLitRowButton = (
  state: RootState
): 'open' | 'switch' | 'replace' | null => {
  const run = selectRunHere(state);
  const kind = run === null ? null : stepKindOf(run);
  return kind === 'open' || kind === 'switch' || kind === 'replace'
    ? kind
    : null;
};

const hasSession = (state: RootState, id: string): boolean =>
  state.tabContainerDataState.tabGroups.some((g) => g.tabGroupId === id);

const isLoading = (state: RootState): boolean =>
  state.globalState.holdsPlaceholderSessions && storedSessionCount() > 0;

const stopRunHere = (): Thunk<void> => (dispatch, getState) => {
  const held = locks.get(getState);
  locks.delete(getState);
  void held?.then((release) => release());
  if (getState().globalState.isRunHere) dispatch(runStoppedHere());
};

// A3. Taken with steal: a newer page's start makes this page stand down.
const holdLock = (): Thunk<Promise<() => void>> => (dispatch, getState) => {
  const held = locks.get(getState);
  if (held !== undefined) return held;
  const taken = holdTourLock(RUN_LOCK, () => {
    locks.delete(getState);
    dispatch(runStoppedHere());
  });
  locks.set(getState, taken);
  return taken;
};

// The open-time resume shows the run here without writing it.
export const resumeRunHere =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const before = leavesAndEndsSoFar(getState);
    await dispatch(holdLock());
    if (leavesAndEndsSoFar(getState) !== before) return;
    dispatch(runShownHere());
  };

// Lets the lock go and stops showing the run, leaving the record as it is; resolves once let go.
export const leaveRunHere =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    countLeaveOrEnd(getState);
    const held = locks.get(getState);
    locks.delete(getState);
    if (getState().globalState.isRunHere) dispatch(runStoppedHere());
    const release = await held;
    release?.();
  };

// Every start writes a new record; it never deletes the run it replaces (A4).
export const startRun =
  (run: FirstRun): Thunk<Promise<void>> =>
  async (dispatch, getState) => {
    dispatch(closeSettingsPage());
    dispatch(setSearchInputText(''));
    dispatch(closeFullViewCallout());
    dispatch(setRunSaveCard(null));
    dispatch(setRunPinCard(null));
    // KAN-879. Never on a replay: a Help tour takes away an ending shown or waiting.
    dispatch(setEndingCard(null));
    const before = leavesAndEndsSoFar(getState);
    // Held before the record is written: no page sees a record no page holds.
    await dispatch(holdLock());
    if (leavesAndEndsSoFar(getState) !== before) return;
    dispatch(recordFirstRun(run));
    dispatch(runShownHere());
  };

// Q7: the popup's welcome is the run's step 0, held by this page while it shows.
export const showWelcome =
  (run: FirstRun | null): Thunk<Promise<void>> =>
  async (dispatch) => {
    if (run === null) await dispatch(resumeRunHere());
    else await dispatch(startRun(run));
    dispatch(openCloudConsentModal({ variant: 'welcome' }));
  };

// KAN-623. From the popup's Hello: the full view opens on the compact-view card, unless the toolbar opens the full view too.
const fullRunFromPopup = (
  hello: RunHello,
  defaultView: DefaultView
): FirstRun => newRun('full', defaultView === 'full' ? 1 : 0, hello, 'popup');

// Get started: the welcome was the hello; the lock goes first so the new tab finds it free, and the record is written before the tab can end this popup.
export const welcomeGetStarted =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    dispatch(closeCloudConsentModal());
    await dispatch(leaveRunHere());
    dispatch(
      recordFirstRun(
        fullRunFromPopup('welcome', getState().settingsDataState.defaultView)
      )
    );
    await requestTabView('run');
  };

// KAN-623. Start on the popup's What's new: as Get started, into the full view's upgrader run.
export const whatsNewGetStarted =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    await dispatch(leaveRunHere());
    dispatch(
      recordFirstRun(
        fullRunFromPopup('whatsNew', getState().settingsDataState.defaultView)
      )
    );
    await requestTabView('run');
  };

// Show me here: the popup run, from its save card.
export const welcomeShowMeHere =
  (): Thunk<Promise<void>> => async (dispatch) => {
    dispatch(closeCloudConsentModal());
    await dispatch(startRun(newRun('popup', 1)));
  };

// Ends an unanswered welcome at once; else what the decision opens, null when nothing.
export function runOpener(
  decision: RunAtOpen,
  dispatch: AppDispatch
): (() => void) | null {
  switch (decision.action) {
    case 'nothing':
      return null;
    case 'endUnanswered':
      dispatch(endFirstRun('unanswered'));
      dispatch(markFullViewCalloutSeen());
      return null;
    case 'resume':
      return () => void dispatch(resumeRunHere());
    case 'reshowHello':
      return () => {
        dispatch(countWelcomeShow());
        // KAN-623. What's new is the run's own card, drawn by FirstRun; the welcome is the consent modal.
        void dispatch(
          decision.hello === 'welcome' ? showWelcome(null) : resumeRunHere()
        );
      };
    case 'start':
      return () => {
        // Q8: setup begins; the consent answer they gave is never touched.
        if (decision.beginsSetup) dispatch(beginSetup());
        void dispatch(
          decision.run.view === 'popup' && decision.run.hello === 'welcome'
            ? showWelcome(decision.run)
            : startRun(decision.run)
        );
      };
  }
}

export const goToRunStep =
  (step: RunStep): Thunk<void> =>
  (dispatch, getState) => {
    if (selectRunHere(getState()) !== null) dispatch(setFirstRunStep(step));
  };

// R10, Q3, A5. Decided once per page, for the save step at `step`, before or once it shows.
const decideSaveCard =
  (step: RunStep): Thunk<Promise<void>> =>
  async (dispatch, getState) => {
    const state = getState();
    const run = selectRunHere(state);
    if (run === null || runStepKind(run.view, step) !== 'save') return;
    if (state.globalState.runSaveCard !== null || isLoading(state)) return;
    if (run.sessionId !== null) {
      dispatch(setRunSaveCard(run.view === 'full' ? 'sessions' : 'save'));
      return;
    }
    const latest =
      run.view === 'full'
        ? latestSession(
            sessionsForRun(
              state.tabContainerDataState.tabGroups,
              selectImportedSessionIds(state)
            )
          )
        : undefined;
    if (latest !== undefined) {
      dispatch(setFirstRunSession(latest.tabGroupId));
      dispatch(setRunSaveCard('sessions'));
      return;
    }
    // A failed query falls back to the card whose way on needs no chrome call.
    const hasTabs = await hasTabsToSave('all-windows').catch(() => false);
    const now = getState();
    if (
      selectRunHere(now)?.step === run.step &&
      now.globalState.runSaveCard === null
    ) {
      dispatch(setRunSaveCard(hasTabs ? 'save' : 'nothingToSave'));
    }
  };

// The resumed or reloaded save step, decided once it shows.
export const beginSaveStep =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const run = selectRunHere(getState());
    if (run !== null) await dispatch(decideSaveCard(run.step));
  };

export const selectRunPinCard = (state: RootState): RunPinCard | null =>
  state.globalState.runPinCard;

// KAN-878. Once per run shown here: skip the pin card on a pinned tab that already pins in new windows; a late answer for a run gone from here is dropped.
export const decidePinCard =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const run = selectRunHere(getState());
    if (run === null || selectRunPinCard(getState()) !== null) return;
    if (run.view === 'popup') {
      dispatch(setRunPinCard('show'));
      return;
    }
    const tab = await chrome.tabs.getCurrent().catch(() => undefined);
    const now = getState();
    const still = selectRunHere(now);
    if (still === null) return;
    dispatch(
      setRunPinCard(
        pinCardFor(
          still,
          tab?.pinned ?? null,
          now.settingsDataState.pinTabKeeperInNewWindows
        )
      )
    );
  };

// KAN-436. Onto an undecided save step, the card is decided first, so the card glides there and is never drawn anew.
const moveRun =
  (
    to: (run: FirstRun, pinCard: RunPinCard) => RunStep | null
  ): Thunk<Promise<void>> =>
  async (dispatch, getState) => {
    const run = selectRunHere(getState());
    const target =
      run === null ? null : to(run, selectRunPinCard(getState()) ?? 'show');
    if (run === null || target === null) return;
    if (
      runStepKind(run.view, target) === 'save' &&
      getState().globalState.runSaveCard === null
    ) {
      await dispatch(decideSaveCard(target));
      // A second press, a Back or a lost lock in the meantime has moved on.
      if (selectRunHere(getState())?.step !== run.step) return;
    }
    dispatch(setFirstRunStep(target));
    // KAN-505. A step about the run's session shows it: a second save on the
    // "Saved." card put another on screen, and R3 would hide every card after.
    const kind = runStepKind(run.view, target);
    if (kind !== null && needsSession(kind) && run.sessionId !== null) {
      dispatch(showSession(run.sessionId));
    }
  };

export const advanceRun = (): Thunk<Promise<void>> => moveRun(nextRunStep);

export const stepRunBack = (): Thunk<Promise<void>> => moveRun(previousRunStep);

// §8, Q3: before the run's save, the save step's field shows the name an empty save would use.
export const selectRunAwaitsSave = (state: RootState): boolean => {
  const run = selectRunHere(state);
  const card = state.globalState.runSaveCard;
  return (
    run !== null &&
    run.sessionId === null &&
    stepKindOf(run) === 'save' &&
    (card === 'save' || card === 'nothingToSave')
  );
};

// R9: only a sample holding only its own tabs is removed, as an ordinary, undoable, synced delete with no toast.
const removeRunSample =
  (id: string | null): Thunk<void> =>
  (dispatch, getState) => {
    if (id === null || !isSampleSession(id)) return;
    const state = getState();
    const sample = state.tabContainerDataState.tabGroups.find(
      (g) => g.tabGroupId === id
    );
    // A sample the user moved a tab into is theirs now: it stays as an ordinary session.
    if (
      sample !== undefined &&
      !state.globalState.holdsPlaceholderSessions &&
      holdsOnlySampleTabs(sample)
    ) {
      dispatch(deleteTabContainerInternal(sample.tabGroupId));
    }
  };

// KAN-876. Every save on the save step is the run's: the example gives way to it, and the run moves on to it.
export const takeRunSave =
  (tabGroupId: string, isNameTyped: boolean): Thunk<void> =>
  (dispatch, getState) => {
    const run = selectRunHere(getState());
    if (run === null || stepKindOf(run) !== 'save') return;
    const id = run.sessionId;
    dispatch(setFirstRunSession(tabGroupId));
    dispatch(setFirstRunSessionNameTyped(isNameTyped));
    dispatch(removeRunSample(id));
    dispatch(showSession(tabGroupId));
    // Only the user's first save echoes.
    if (id === null || isSampleSession(id)) {
      dispatch(setRunSaveEcho(tabGroupId));
    }
    void dispatch(advanceRun());
  };

// Q2, Q3. The sample becomes the run's session; R9 removes it at the end, or when an own save takes its place.
export const takeExampleForRun =
  (names: SampleNames): Thunk<void> =>
  (dispatch, getState) => {
    const state = getState();
    const run = selectRunHere(state);
    if (run === null || stepKindOf(run) !== 'save') return;
    if (run.sessionId !== null) {
      void dispatch(advanceRun());
      return;
    }
    // Sessions still to load: a save now would write over them on disk.
    if (isLoading(state)) return;
    const sample = buildSampleSession(names, new Date(), () => uuidv4());
    dispatch(saveToTabContainerInternal(sample));
    dispatch(setFirstRunSession(sample.tabGroupId));
    dispatch(showSession(sample.tabGroupId));
    void dispatch(advanceRun());
  };

export const endRun =
  (ending: RunEnding): Thunk<void> =>
  (dispatch, getState) => {
    countLeaveOrEnd(getState);
    const run = selectRunHere(getState());
    if (run !== null) {
      dispatch(removeRunSample(run.sessionId));
      dispatch(endFirstRun(ending));
      // Q6. The popup run has just pointed at ⤢; the callout would say it again.
      if (run.view === 'popup') dispatch(markFullViewCalloutSeen());
    }
    dispatch(stopRunHere());
  };

// KAN-499. Skip tutorial or Esc: the run ends here, and the note says where to see it again.
export const skipRun = (): Thunk<void> => (dispatch, getState) => {
  const run = selectRunHere(getState());
  dispatch(endRun('skipped'));
  if (run === null) return;
  // KAN-1075. A tour from Help goes back to Help: the note is news only after a first run.
  if (run.isReplay) {
    dispatch(backToTourAndSetup());
    return;
  }
  dispatch(openReplayNote({ leadsToSetup: false, leadsToEnding: false }));
};

// The last step done, then the note; a full-view run goes on to setup (begun for an upgrader) once the note closes, a popup run to the ending (KAN-879).
export const finishRunHere =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const run = selectRunHere(getState());
    dispatch(endRun('finished'));
    if (run === null) return;
    if (run.view === 'full') dispatch(beginSetup());
    if (run.isReplay) {
      // KAN-879. Setup never done follows a Help tour, as a replay; its own end lands on Tour & setup, where the pin row is (KAN-1075).
      if (
        run.view === 'full' &&
        shouldShowSetup(getState().settingsDataState)
      ) {
        dispatch(openSetup({ leadsToPinGuide: false, isReplay: true }));
        return;
      }
      // KAN-1075. Back to Help, with no note and no pin guide, as Run setup again ends.
      dispatch(backToTourAndSetup(TOAST_MESSAGES.TOUR_REPLAY_DONE));
      return;
    }
    dispatch(
      openReplayNote({
        leadsToSetup: run.view === 'full',
        leadsToEnding: run.view === 'popup',
      })
    );
  };

// Got it or Esc on the note.
export const leaveReplayNote =
  (): Thunk<Promise<void>> => async (dispatch, getState) => {
    const {
      doesReplayNoteLeadToSetup: leadsToSetup,
      doesReplayNoteLeadToEnding: leadsToEnding,
    } = getState().globalState;
    dispatch(closeReplayNote());
    if (leadsToSetup) await dispatch(followWithSetup());
    if (leadsToEnding) dispatch(requestEnding());
  };

// Pins Tab Keeper's own tab and turns on pinning in new windows; a refusal pins nothing, and the run ends either way.
export const pinThisTab = (): Thunk<Promise<void>> => async (dispatch) => {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id !== undefined && tab.pinned !== true) {
      await chrome.tabs.update(tab.id, { pinned: true });
    }
  } catch (error) {
    console.warn('Could not pin the Tab Keeper tab:', error);
  }
  dispatch(setPinTabKeeperInNewWindows(true));
  await dispatch(finishRunHere());
};

// Popup step 7: ⤢ ends the run before the new tab can end this popup.
export const endRunAtFullViewButton =
  (): Thunk<void> => (dispatch, getState) => {
    const run = selectRunHere(getState());
    if (run !== null && stepKindOf(run) === 'fullView') {
      dispatch(endRun('finished'));
    }
  };

// R2: the run's session gone ends it quietly; a record ended or replaced elsewhere stops it here.
export const reconcileRunHere = (): Thunk<void> => (dispatch, getState) => {
  const state = getState();
  if (
    !state.globalState.isRunHere ||
    state.globalState.holdsPlaceholderSessions
  ) {
    return;
  }
  const run = selectRunHere(state);
  if (run === null) {
    dispatch(stopRunHere());
    return;
  }
  if (run.sessionId !== null && !hasSession(state, run.sessionId)) {
    dispatch(endRun('sessionGone'));
  }
};
