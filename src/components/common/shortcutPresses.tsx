import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';

import {
  isShortcutCommandRequest,
  type ShortcutCommand,
} from '../../utils/functions/shortcutCommands';

// KAN-1025. ⌥⇧G / ⌥⇧C in the full view: the worker asks this page, which presses the
// drawn control that answers it (lowest rank first), so its first-time card shows there.

interface Entry {
  command: ShortcutCommand;
  rank: number;
  press: () => void;
}

type Register = (entry: Entry) => () => void;

const RegisterContext = createContext<Register | null>(null);

// How long a reveal waits for a control to draw before doing the plain action.
const REVEAL_WAIT_MS = 1000;

function lowestFor(
  entries: ReadonlySet<Entry>,
  command: ShortcutCommand
): Entry | undefined {
  let first: Entry | undefined;
  for (const entry of entries) {
    if (entry.command !== command) continue;
    if (first === undefined || entry.rank < first.rank) first = entry;
  }
  return first;
}

interface Pending {
  command: ShortcutCommand;
  // Falls back when no control draws in time.
  timer: ReturnType<typeof setTimeout>;
  drawn: boolean;
}

export function ShortcutPressesProvider({
  listens,
  reveal,
  fallback,
  children,
}: {
  // The full view only; the popup is never asked.
  listens: boolean;
  // With no control drawn for the command: brings one into view (Settings → home) so its card can ask; false when it won't.
  reveal?: (command: ShortcutCommand) => boolean;
  // What the worker would have done, for a reveal that drew no control.
  fallback?: (command: ShortcutCommand) => void;
  children: ReactNode;
}) {
  const pending = useRef<Pending | null>(null);
  const handlers = useRef({ reveal, fallback });
  useLayoutEffect(() => {
    handlers.current = { reveal, fallback };
  });
  const [{ entries, register }] = useState(() => {
    const drawn = new Set<Entry>();
    const add: Register = (entry) => {
      drawn.add(entry);
      const waiting = pending.current;
      // After this commit's other registrations, so the lowest rank wins.
      if (waiting?.command === entry.command && !waiting.drawn) {
        waiting.drawn = true;
        setTimeout(() => {
          if (pending.current !== waiting) return;
          clearTimeout(waiting.timer);
          pending.current = null;
          lowestFor(drawn, waiting.command)?.press();
        }, 0);
      }
      return () => void drawn.delete(entry);
    };
    return { entries: drawn, register: add };
  });

  useEffect(() => {
    if (!listens) return;
    const onMessage = (
      message: unknown,
      _sender: chrome.runtime.MessageSender,
      sendResponse: (answer: boolean) => void
    ) => {
      if (!isShortcutCommandRequest(message)) return;
      const { command } = message;
      // Under a modal (setup) a card would open where nobody sees it.
      if (document.querySelector('dialog:modal') !== null) {
        sendResponse(true);
        return;
      }
      const first = lowestFor(entries, command);
      if (first !== undefined) {
        first.press();
        sendResponse(true);
        return;
      }
      if (handlers.current.reveal?.(command) === true) {
        if (pending.current !== null) clearTimeout(pending.current.timer);
        pending.current = {
          command,
          drawn: false,
          timer: setTimeout(() => {
            pending.current = null;
            handlers.current.fallback?.(command);
          }, REVEAL_WAIT_MS),
        };
        sendResponse(true);
        return;
      }
      sendResponse(false);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(onMessage);
      if (pending.current !== null) clearTimeout(pending.current.timer);
      pending.current = null;
    };
  }, [listens, entries]);

  return (
    <RegisterContext.Provider value={register}>
      {children}
    </RegisterContext.Provider>
  );
}

// Offers `press` for `command` while mounted; null offers nothing.
function useShortcutPress(
  command: ShortcutCommand,
  rank: number,
  press: (() => void) | null
): void {
  const register = useContext(RegisterContext);
  const latest = useRef(press);
  useLayoutEffect(() => {
    latest.current = press;
  });
  const offers = press !== null;
  useEffect(() => {
    if (register === null || !offers) return;
    return register({ command, rank, press: () => latest.current?.() });
  }, [register, command, rank, offers]);
}

// The hook for a render prop, where a hook cannot be called (ClosesThisTab's children).
export function ShortcutPress({
  command,
  rank,
  press,
}: {
  command: ShortcutCommand;
  rank: number;
  press: (() => void) | null;
}) {
  useShortcutPress(command, rank, press);
  return null;
}
