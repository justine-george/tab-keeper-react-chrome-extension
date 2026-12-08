import type { CommandShortcuts } from '../../../../hooks/useCommandShortcuts';
import { shortcutKeys } from '../../../../utils/functions/shortcutKeys';

// A part of a way: plain text, or one keycap. A way with a cleared Chrome command is just [{ unset: true }].
export type WayPart = { text: string } | { cap: string } | { unset: true };

// [Mac, other] for each named token. Any other {X} is drawn as X.
const NAMED_CAPS: Record<string, readonly [string, string]> = {
  mod: ['⌘', 'Ctrl'],
  copy: ['⌥', 'Ctrl'],
  alt: ['⌥', 'Alt'],
  shift: ['⇧', 'Shift'],
  backspace: ['⌫', 'Backspace'],
  menu: ['⋮', '⋮'],
};

/** A named token's key on this platform, e.g. copy → ⌥ on a Mac and Ctrl elsewhere; any other token is itself. */
export function capFor(token: string, isMac: boolean): string {
  const named = NAMED_CAPS[token];
  return named ? named[isMac ? 0 : 1] : token;
}

/** The line a way becomes while Chrome has no shortcut for a command it names. */
export const UNSET_WAY = 'Not set. Set it in Settings › Quick access.';

const COMMAND_PREFIX = 'cmd:';
const isChromeCommand = (
  name: string
): name is 'open-full-view' | 'open-compact-view' =>
  name === 'open-full-view' || name === 'open-compact-view';
const TOKEN = /\{([^{}]+)\}/;

/**
 * Splits a way's text into words and keycaps. `commands` is what Chrome has
 * bound now; `undefined` (not answered yet) draws a command token as nothing,
 * so "Not set" never flashes before the answer. When Chrome has cleared any
 * command the way names, the sentence no longer holds, so the whole way is
 * [{ unset: true }] and the caller shows its "Not set" line instead.
 */
export function wayParts(
  text: string,
  isMac: boolean,
  commands: CommandShortcuts
): WayPart[] {
  const parts: WayPart[] = [];
  let isUnset = false;
  // split with one capture group: even slots are words, odd slots are tokens.
  text.split(TOKEN).forEach((piece, i) => {
    if (i % 2 === 0) {
      if (piece !== '') parts.push({ text: piece });
      return;
    }
    const command = piece.slice(COMMAND_PREFIX.length);
    if (piece.startsWith(COMMAND_PREFIX) && isChromeCommand(command)) {
      const binding = commands?.[command];
      if (binding === undefined) return;
      if (binding === '') isUnset = true;
      else for (const cap of shortcutKeys(binding)) parts.push({ cap });
      return;
    }
    parts.push({ cap: capFor(piece, isMac) });
  });
  return isUnset ? [{ unset: true }] : parts;
}

/** The way as one line of words, caps' labels inline and a space between caps, for search. A way with a cleared command reads as `unsetLabel` alone. */
export function wayPlainText(
  text: string,
  isMac: boolean,
  commands: CommandShortcuts,
  unsetLabel = ''
): string {
  let out = '';
  let prevWasCap = false;
  for (const part of wayParts(text, isMac, commands)) {
    if ('text' in part) {
      out += part.text;
      prevWasCap = false;
    } else if ('cap' in part) {
      out += (prevWasCap ? ' ' : '') + part.cap;
      prevWasCap = true;
    } else {
      return unsetLabel;
    }
  }
  return out.trim();
}
