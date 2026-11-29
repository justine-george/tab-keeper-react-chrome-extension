import { useState } from 'react';
import { useSelector } from 'react-redux';

import type { RootState } from '../redux/store';

// KAN-1038. True when the list held a session earlier in this page's life and is empty now:
// the empty state fades in after the last delete, never as a page opens on it.
export function useEmptiedLive(isEmpty: boolean): boolean {
  const sessionCount = useSelector(
    (state: RootState) => state.tabContainerDataState.tabGroups.length
  );
  const [hasHeldOne, setHasHeldOne] = useState(sessionCount > 0);
  if (sessionCount > 0 && !hasHeldOne) setHasHeldOne(true);
  return isEmpty && hasHeldOne;
}
