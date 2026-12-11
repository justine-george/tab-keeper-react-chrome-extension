import type { AppDispatch } from './store';
import {
  closeWhatsNew,
  openSettingsPage,
  openWhatsNew,
} from './slices/globalStateSlice';
import {
  holdReviewAsks,
  noteReviewMoment,
  storedAnswerIsUnderOldRules,
} from './reviewAsk';
import { openShortcutsBeside } from '../hooks/useCommandShortcuts';
import {
  releasesToShow,
  settingsPageOf,
  anyHoldsReviewAsk,
  anyTellsOfKeyMove,
  forFullViewKey,
  type ShownRelease,
} from '../utils/functions/whatsNew';
import { WHATS_NEW_SINCE_KEY } from '../utils/functions/whatsNewSince';

// KAN-861. What's new after an update: the first-open entry and its answers.

const removeSince = (): void => {
  chrome.storage.local.remove(WHATS_NEW_SINCE_KEY).catch((error) => {
    console.warn("Could not clear What's new:", error);
  });
};

// '' where Chrome bound none, or can't say.
async function fullViewKey(): Promise<string> {
  try {
    const commands = await chrome.commands.getAll();
    return commands.find((c) => c.name === 'open-full-view')?.shortcut ?? '';
  } catch (error) {
    console.warn("Could not read Chrome's shortcuts for What's new:", error);
    return '';
  }
}

// The opener when an update left releases to show. Anything else clears a stored key; showing never does.
export async function decideWhatsNew(
  dispatch: AppDispatch
): Promise<(() => void) | null> {
  const items = await chrome.storage.local.get(WHATS_NEW_SINCE_KEY);
  if (!(WHATS_NEW_SINCE_KEY in items)) return null;
  const released = releasesToShow(
    items[WHATS_NEW_SINCE_KEY],
    chrome.runtime.getManifest().version
  );
  const shown = anyTellsOfKeyMove(released)
    ? forFullViewKey(released, await fullViewKey())
    : released;
  if (shown.length === 0) {
    removeSince();
    return null;
  }
  return () => dispatch(openWhatsNew(shown));
}

export type WhatsNewAnswer =
  'gotIt' | 'openSettings' | 'changeShortcuts' | 'dismissed';

// Every answer clears the key, which closes it on any other page showing it.
export const answerWhatsNew =
  (answer: WhatsNewAnswer, shown: readonly ShownRelease[]) =>
  (dispatch: AppDispatch): void => {
    removeSince();
    dispatch(closeWhatsNew());
    // No ask straight after an entry that holds it, not even one another page noted.
    if (anyHoldsReviewAsk(shown)) dispatch(holdReviewAsks());
    // KAN-1045. ✕ and Esc ask too, of someone who rated or said never before pauses existed.
    else if (
      answer === 'gotIt' ||
      (answer === 'dismissed' && storedAnswerIsUnderOldRules())
    )
      dispatch(noteReviewMoment({ kind: 'updated' }));
    if (answer === 'openSettings') {
      const page = settingsPageOf(shown);
      if (page !== null) void dispatch(openSettingsPage(page));
    }
    // Last: a new tab closes the popup.
    if (answer === 'changeShortcuts')
      openShortcutsBeside().catch((error) => {
        console.warn("Could not open Chrome's shortcuts:", error);
      });
  };
