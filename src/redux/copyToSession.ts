// KAN-280 Part F (spec O12c). A live item's copy into a saved session: through dropOnTop like every drop, then D4 A's toast.
// KAN-1062. A saved item's too, carried with Option/Ctrl held: the same landing, from its window as stored.
import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import {
  landsAsTab,
  pickOf,
  savedItem,
  type CarriedPick,
  type LiveSnapshot,
} from './carriedItem';
import type { CarriedSpot } from './dropCarried';
import { dropOnTop, dropOnTopMoved } from './dropOnTop';
import {
  intoNewWindow,
  newSessionCopyDrop,
  sessionCopyDrop,
} from './dropSpecs';
import { placedWindowOf } from './livePlacement';
import { isSessionOnScreen } from './sessionOnScreen';
import { showToast } from './slices/globalStateSlice';
import { selectSkipsDuplicateTabs } from './slices/settingsDataStateSlice';
import {
  copyToNewSessionInternal,
  stepSince,
  type CarriedRef,
  type CopyFrom,
  type SessionCopy,
  type tabContainerData,
  type TabMasterContainer,
  type windowGroupData,
} from './slices/tabContainerDataStateSlice';
import { showSession } from './showSession';
import type { RootState } from './store';
import { noteRunDrag } from './firstRun';
import { TOAST_MESSAGES } from '../utils/constants/common';
import { copiedTabCount, copiesAnything } from '../utils/functions/liveCopy';
import {
  urlsIn,
  withoutPickedRepeats,
} from '../utils/functions/skipDuplicates';
import { newWindowPlacement } from '../components/home/rightpane/newWindowTarget';
import { revealSavedWindow } from '../components/home/rightpane/revealSavedWindow';

type Took = ThunkAction<boolean, RootState, unknown, UnknownAction>;

// What a copy lands: `pick` inside `window`, read when the release lands it.
export interface CopySource {
  from: CopyFrom;
  pick: CarriedPick;
  window: windowGroupData;
}

// A live item's window as placed when its carry started (P6).
export const liveCopy = (live: LiveSnapshot): CopySource => ({
  from: 'live',
  pick: live.pick,
  window: placedWindowOf(live),
});

// KAN-1062. A saved item's window as stored; null when the item is gone.
export function savedCopy(
  tabGroups: readonly tabContainerData[],
  ref: CarriedRef
): CopySource | null {
  const window = tabGroups
    .find((g) => g.tabGroupId === ref.tabGroupId)
    ?.windows.find((w) => w.windowId === ref.windowId);
  if (window === undefined) return null;
  return { from: 'saved', pick: pickOf(savedItem(ref)), window };
}

// KAN-906. What the copy lands, read at the drop: with Skip duplicates when saving on, the picked tabs the target has are left out.
function landingAtDrop(
  state: RootState,
  copy: SessionCopy,
  placed: windowGroupData
): { window: windowGroupData; leftOut: number } {
  const target = state.tabContainerDataState.tabGroups.find(
    (g) => g.tabGroupId === copy.to.tabGroupId
  );
  return selectSkipsDuplicateTabs(state) && target !== undefined
    ? withoutPickedRepeats(placed, copy.pick, urlsIn(target))
    : { window: placed, leftOut: 0 };
}

// Returns whether anything was saved. Every copy says so, wherever it lands (KAN-607), and copies everything,
// duplicates included (KAN-608), unless Skip duplicates when saving is on; Show only when the target is not on screen after the drop.
const copyToSession =
  (copy: SessionCopy, source: CopySource): Took =>
  (dispatch, getState) => {
    const placed = source.window;
    const drop = sessionCopyDrop(copy, placed, source.from);
    // The state the copy action is dispatched against, and what it lands: after dropOnTop applied what arrived while carried.
    const at: {
      state: TabMasterContainer | null;
      history: RootState['undoRedo']['present'] | null;
      landing: { window: windowGroupData; leftOut: number };
    } = { state: null, history: null, landing: { window: placed, leftOut: 0 } };
    dispatch(
      dropOnTop({
        ...drop,
        move: (i) => {
          const now = getState();
          at.state = now.tabContainerDataState;
          at.history = now.undoRedo.present;
          at.landing = landingAtDrop(now, copy, placed);
          return sessionCopyDrop(copy, at.landing.window, source.from).move(i);
        },
      })
    );
    const before = at.state;
    if (before === null) return false;
    const target = before.tabGroups.find(
      (g) => g.tabGroupId === copy.to.tabGroupId
    );
    const show =
      target === undefined || isSessionOnScreen(getState(), target.tabGroupId)
        ? undefined
        : { tabGroupId: target.tabGroupId };
    // A window, group or pair says how many tabs it copied (Justine, 2026-10-15); a tab, where it went.
    const several = copy.pick.kind !== 'tab';
    const { window: landed, leftOut } = at.landing;
    if (getState().tabContainerDataState === before) {
      // Every picked tab was left out: the reducer declined a copy of nothing.
      if (
        target !== undefined &&
        leftOut > 0 &&
        !copiesAnything(landed, copy.pick)
      ) {
        dispatch(
          showToast({
            toastText: several
              ? TOAST_MESSAGES.SESSION_ALREADY_HAS_THESE_TABS
              : TOAST_MESSAGES.SESSION_ALREADY_HAS_THIS_TAB,
            toastParams: { title: target.title },
            show,
          })
        );
      }
      return false;
    }
    if (target !== undefined) {
      dispatch(
        showToast({
          toastText: several
            ? TOAST_MESSAGES.COPIED_TABS_TO_SESSION
            : TOAST_MESSAGES.COPIED_TO_SESSION,
          toastParams: several
            ? {
                title: target.title,
                count: copiedTabCount(landed, copy.pick),
              }
            : { title: target.title },
          announcesSavedChange: true,
          announcesStep:
            at.history === null ? null : stepSince(getState, at.history),
          show,
          leftOut,
        })
      );
    }
    // Round 2 (KAN-1023). The tour's drag step ticks a copy into its session.
    dispatch(noteRunDrag({ way: 'saved', intoSessionId: copy.to.tabGroupId }));
    return true;
  };

// S2 A on a session row: a tab or group becomes the session's first window, a window its first window.
export const copyOnSessionRow =
  (source: CopySource, tabGroupId: string): Took =>
  (dispatch, getState) => {
    const onScreen = isSessionOnScreen(getState(), tabGroupId);
    const { pick } = source;
    // The tab and group branches repeat `to` so each narrows its own pick.
    const copy: SessionCopy =
      pick.kind === 'window'
        ? { pick, to: { tabGroupId, toIndex: 0 } }
        : landsAsTab(pick)
          ? { pick, to: intoNewWindow(tabGroupId, 'first') }
          : { pick, to: intoNewWindow(tabGroupId, 'first') };
    const copied = dispatch(copyToSession(copy, source));
    const landed = getState().tabContainerDataState.tabGroups.find(
      (g) => g.tabGroupId === tabGroupId
    )?.windows[0]?.windowId;
    // On screen, the detail may be scrolled away from where the copy lands first.
    if (copied && onScreen && landed !== undefined) revealSavedWindow(landed);
    return copied;
  };

// A tab or group let go in the session on screen: a spot, or a New window target.
export const copyToSpot =
  (
    source: CopySource,
    spot: CarriedSpot & { toChromeGroupId?: string }
  ): Took =>
  (dispatch) => {
    const { pick } = source;
    if (pick.kind === 'window') return false;
    const { tabGroupId, toWindowId, toIndex, toChromeGroupId } = spot;
    const at = newWindowPlacement(toWindowId);
    const copy: SessionCopy = landsAsTab(pick)
      ? {
          pick,
          to:
            at === undefined
              ? {
                  tabGroupId,
                  windowId: toWindowId,
                  toIndex,
                  ...(toChromeGroupId === undefined ? {} : { toChromeGroupId }),
                }
              : intoNewWindow(tabGroupId, at),
        }
      : {
          pick,
          to:
            at === undefined
              ? { tabGroupId, windowId: toWindowId, toIndex }
              : intoNewWindow(tabGroupId, at),
        };
    return dispatch(copyToSession(copy, source));
  };

// A window let go between the windows of the session on screen.
export const copyWindowTo =
  (source: CopySource, spot: { tabGroupId: string; toIndex: number }): Took =>
  (dispatch) => {
    const { pick } = source;
    if (pick.kind !== 'window') return false;
    return dispatch(copyToSession({ pick, to: spot }, source));
  };

// N1 A. The save row: a new session holding the copy, shown, no toast (KAN-394).
export const copyToNewSession =
  (source: CopySource, fallbackTitle: string, typedTitle: string = ''): Took =>
  (dispatch, getState) => {
    const { pick, window: placed, from } = source;
    // KAN-906. Repeats among the picked tabs are left out; the copy still shows no toast (KAN-394).
    const snapshot = selectSkipsDuplicateTabs(getState())
      ? withoutPickedRepeats(placed, pick, new Set()).window
      : placed;
    const action = copyToNewSessionInternal(
      pick,
      snapshot,
      fallbackTitle,
      typedTitle,
      {},
      from
    );
    if (!dispatch(dropOnTopMoved(newSessionCopyDrop(pick, action)))) {
      return false;
    }
    dispatch(showSession(action.payload.tabGroupId));
    return true;
  };
