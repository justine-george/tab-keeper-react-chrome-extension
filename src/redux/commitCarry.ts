// KAN-280 Part F (spec O12c). Where a receiver sends a carry: a saved item to KAN-350's move, a live one to its copy.
// KAN-1062. A saved item carried with Option/Ctrl held to the copy too (carryCopies), never into its own session.
import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { carryCopies } from './carry';
import type { CarriedItem } from './carriedItem';
import {
  dropCarriedGroup,
  dropCarriedTab,
  dropCarriedWindow,
  type CarriedSpot,
} from './dropCarried';
import { dropOnSessionRow } from './dropOnSessionRow';
import { moveToNewSession } from './moveToNewSession';
import {
  copyOnSessionRow,
  copyToNewSession,
  copyToSpot,
  copyWindowTo,
  liveCopy,
  savedCopy,
  type CopySource,
} from './copyToSession';
import { noteSessionSaved } from './slices/globalStateSlice';
import {
  stepSince,
  type CarriedRef,
} from './slices/tabContainerDataStateSlice';
import { noteStep } from './stepGlides';
import type { RootState } from './store';

// Whether the receiver took the carry.
type Took = ThunkAction<boolean, RootState, unknown, UnknownAction>;

// How a release lands `item` in `tabGroupId` (a new session: null): moved, or
// copied from a source; 'refused' for a saved copy into its own session.
type Landing =
  | { as: 'move'; ref: CarriedRef }
  | { as: 'copy'; source: CopySource }
  | { as: 'refused' };

function landingOf(
  state: RootState,
  item: CarriedItem,
  tabGroupId: string | null
): Landing {
  if (item.source === 'live')
    return { as: 'copy', source: liveCopy(item.live) };
  if (!carryCopies()) return { as: 'move', ref: item.ref };
  if (item.ref.tabGroupId === tabGroupId) return { as: 'refused' };
  const source = savedCopy(state.tabContainerDataState.tabGroups, item.ref);
  return source === null ? { as: 'refused' } : { as: 'copy', source };
}

export const carryToSessionRow =
  (item: CarriedItem, tabGroupId: string): Took =>
  (dispatch, getState) => {
    const landing = landingOf(getState(), item, tabGroupId);
    switch (landing.as) {
      case 'move':
        return dispatch(dropOnSessionRow(landing.ref, tabGroupId));
      case 'copy':
        return dispatch(copyOnSessionRow(landing.source, tabGroupId));
      case 'refused':
        return false;
    }
  };

// KAN-988. A new session like any other: the header mark's shutter slides (KAN-388).
export const carryToNewSession =
  (item: CarriedItem, fallbackTitle: string, typedTitle: string = ''): Took =>
  (dispatch, getState) => {
    const history = getState().undoRedo.present;
    const landing = landingOf(getState(), item, null);
    const took =
      landing.as === 'move'
        ? dispatch(moveToNewSession(landing.ref, fallbackTitle, typedTitle))
        : landing.as === 'copy' &&
          dispatch(copyToNewSession(landing.source, fallbackTitle, typedTitle));
    if (took) {
      dispatch(noteSessionSaved());
      // KAN-993. Its undo closes the list up, as a saved session's does.
      noteStep(stepSince(getState, history), 'sessions', 'add');
    }
    return took;
  };

// A tab or group let go inside a window; a window never lands there.
export const carryToSpot =
  (item: CarriedItem, spot: CarriedSpot & { toChromeGroupId?: string }): Took =>
  (dispatch, getState) => {
    const landing = landingOf(getState(), item, spot.tabGroupId);
    if (landing.as === 'refused') return false;
    if (landing.as === 'copy')
      return dispatch(copyToSpot(landing.source, spot));
    const { ref } = landing;
    switch (ref.kind) {
      case 'tab':
      case 'pair':
        return dispatch(dropCarriedTab(ref, spot));
      case 'group':
        return dispatch(dropCarriedGroup(ref, spot));
      case 'window':
        return false;
    }
  };

// A window let go between windows; a tab or group never lands there.
export const carryWindowTo =
  (item: CarriedItem, spot: { tabGroupId: string; toIndex: number }): Took =>
  (dispatch, getState) => {
    const landing = landingOf(getState(), item, spot.tabGroupId);
    if (landing.as === 'refused') return false;
    if (landing.as === 'copy') {
      return dispatch(copyWindowTo(landing.source, spot));
    }
    const { ref } = landing;
    return ref.kind === 'window'
      ? dispatch(dropCarriedWindow(ref, spot))
      : false;
  };
