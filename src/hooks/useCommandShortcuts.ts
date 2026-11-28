import { useEffect, useState } from 'react';

import type { ShortcutCommand } from '../utils/functions/shortcutCommands';

export type CommandName = '_execute_action' | ShortcutCommand;

// '' = no key bound.
export type CommandShortcuts = Record<CommandName, string> | undefined;

function keysOf(
  commands: chrome.commands.Command[]
): Record<CommandName, string> {
  const keyOf = (name: CommandName) =>
    commands.find((c) => c.name === name)?.shortcut ?? '';
  return {
    _execute_action: keyOf('_execute_action'),
    'open-compact-view': keyOf('open-compact-view'),
    'open-full-view': keyOf('open-full-view'),
  };
}

/**
 * The keys Chrome has actually bound to each command (KAN-256, KAN-1025) --
 * read from chrome.commands.getAll(), never from the manifest's suggestion,
 * which Chrome honours only when the key is free.
 *
 * `undefined` until the first answer, so a caller can tell "not yet known"
 * from "known to be unset" and not flash "Not set" for a frame.
 *
 * Read again when the page becomes visible or focused: the keys are changed
 * on Chrome's own page, and the user comes back from it.
 */
// `enabled` false reads nothing and stays undefined, for a caller that draws no key.
export function useCommandShortcuts(enabled = true): CommandShortcuts {
  // Initialised, not set in the effect: outside an extension there is no
  // chrome.commands and the answer is known at mount. Setting it from the
  // effect would be a synchronous setState in an effect -- a render for
  // nothing (react-hooks/set-state-in-effect).
  const hasCommands =
    typeof chrome !== 'undefined' && chrome.commands !== undefined;
  const reads = enabled && hasCommands;
  const [shortcuts, setShortcuts] = useState<CommandShortcuts>(
    enabled && !hasCommands ? keysOf([]) : undefined
  );

  useEffect(() => {
    if (!reads) return;
    let cancelled = false;
    // Only the newest read may answer: an older one can settle after it.
    let newest = 0;
    const read = () => {
      const mine = ++newest;
      void Promise.resolve(chrome.commands.getAll()).then((commands) => {
        if (cancelled || mine !== newest) return;
        setShortcuts(keysOf(commands));
      });
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') read();
    };
    read();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', read);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', read);
    };
  }, [reads]);

  return shortcuts;
}

/** The one place Chrome lets a user rebind an extension's shortcuts. */
export const CHROME_SHORTCUTS_URL = 'chrome://extensions/shortcuts';

/**
 * Opens Chrome's shortcuts page right after this tab, as its child, so closing
 * it returns here. The popup is no tab, so it just opens one.
 */
export async function openShortcutsBeside(): Promise<void> {
  const current = await chrome.tabs.getCurrent().catch(() => undefined);
  if (current?.id === undefined || !Number.isInteger(current.index)) {
    await chrome.tabs.create({ url: CHROME_SHORTCUTS_URL });
    return;
  }
  await chrome.tabs.create({
    url: CHROME_SHORTCUTS_URL,
    index: current.index + 1,
    openerTabId: current.id,
    windowId: current.windowId,
  });
}
