import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';

import { markHadSavedSession } from '../redux/slices/settingsDataStateSlice';
import type { RootState } from '../redux/store';
import { isSampleSession } from '../utils/functions/sampleSession';

// Marks this device's list as having held a session of the user's (his call, 2026-10-27 02:26): the first-save pop is once per install.
export function useMarkHadSavedSession(): void {
  const dispatch = useDispatch();
  // KAN-862. An import marks the list itself (markHadImportedSession); this is any other session of the user's.
  const holdsSessionNotImported = useSelector((state: RootState) =>
    state.tabContainerDataState.tabGroups.some(
      (g) =>
        !isSampleSession(g.tabGroupId) &&
        !state.settingsDataState.importedSessionIds.includes(g.tabGroupId)
    )
  );
  const hasHadSavedSession = useSelector(
    (state: RootState) => state.settingsDataState.hasHadSavedSession
  );
  const hasHadOnlyImportedSessions = useSelector(
    (state: RootState) => state.settingsDataState.hasHadOnlyImportedSessions
  );
  useEffect(() => {
    if (
      holdsSessionNotImported &&
      (!hasHadSavedSession || hasHadOnlyImportedSessions)
    ) {
      dispatch(markHadSavedSession());
    }
  }, [
    dispatch,
    holdsSessionNotImported,
    hasHadSavedSession,
    hasHadOnlyImportedSessions,
  ]);
}
