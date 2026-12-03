// KAN-361 (N1 B). The session header's New window target takes a carry the
// layer drives: a tab or group carried from the session list straight onto
// it, never entering the list, is let go there as a new first window of the
// session on screen.
//
// A carry receiver like the session list's rows (TabGroupEntryContainer),
// and registered only while it can take what is carried: a tab or group,
// into a session that offers it a landing (landingView -- the same test that
// draws the phantom the list adopts). For a window, for no carry, for an
// ordinary drag, and while searching (KAN-385), it is not there at all, so
// nothing is ever handed to it that it would refuse.
//
// An engine drag that comes up from the list over it is never handed here:
// the engine asks its own copy of the target first (RowDragArea, Q3 i).
import { useEffect, useMemo, type RefObject } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import type { AppDispatch, RootState } from '../../../redux/store';
import {
  copiesIntoOwnSession,
  currentCarry,
  registerCarryReceiver,
  setCarryLandsSaved,
  useCarried,
  type CarryReceiver,
} from '../../../redux/carry';
import { pickOf } from '../../../redux/carriedItem';
import { carryToSpot } from '../../../redux/commitCarry';
import { landingView } from '../../../utils/functions/carriedView';
import { useSavedSearch } from '../../../hooks/useSavedSearch';
import { NEW_FIRST_WINDOW, newWindowTargetHit } from './newWindowTarget';

export function useNewFirstWindowReceiver(
  // The header's target element.
  target: RefObject<HTMLElement | null>,
  // The session on screen, which the new window is made in.
  tabGroupId: string | undefined
): void {
  const dispatch: AppDispatch = useDispatch();
  const tabGroups = useSelector(
    (state: RootState) => state.tabContainerDataState.tabGroups
  );
  const { isSearching } = useSavedSearch();
  const hasTabGroupsPermission = useSelector(
    (state: RootState) => state.globalState.hasTabGroupsPermission
  );
  const carried = useCarried();

  const takes = useMemo(
    () =>
      !isSearching &&
      carried !== null &&
      pickOf(carried).kind !== 'window' &&
      tabGroupId !== undefined &&
      landingView(tabGroups, tabGroupId, carried, hasTabGroupsPermission) !==
        null,
    [isSearching, carried, tabGroupId, tabGroups, hasTabGroupsPermission]
  );

  useEffect(() => {
    if (!takes || tabGroupId === undefined) return;

    // Lit by this receiver, so leave unlights only what it lit: the engine
    // lights the same target for a drag it drives (markNewWindowTarget).
    let lit = false;
    const light = (on: boolean) => {
      lit = on;
      // KAN-1005. Lit, a live carry let go here is saved: it wears the +.
      setCarryLandsSaved(on);
      if (on) target.current?.setAttribute('data-landing', '');
      else target.current?.removeAttribute('data-landing');
    };

    // The target as drawn now, by the rule the engine reads it by -- the
    // element this receiver lights, not whichever the document finds first.
    const measureHit = (): ((x: number, y: number) => boolean) =>
      newWindowTargetHit(target.current) ?? (() => false);

    const receiver: CarryReceiver = {
      hit: (x, y) => measureHit()(x, y),
      measureHit,
      // Asked again when the copy key changes (rerouteCarry).
      hover() {
        const on = !copiesIntoOwnSession(tabGroupId);
        if (on !== lit) light(on);
      },
      leave() {
        if (lit) light(false);
      },
      // Commits synchronously and says whether anything moved; the layer
      // ends the carry after this either way.
      take() {
        const now = currentCarry()?.item;
        if (now === undefined) return false;
        const spot = { tabGroupId, toWindowId: NEW_FIRST_WINDOW, toIndex: 0 };
        return dispatch(carryToSpot(now, spot));
      },
    };

    const unregister = registerCarryReceiver(receiver);
    return () => {
      unregister();
      receiver.leave();
    };
  }, [takes, tabGroupId, target, dispatch]);
}
