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

// KAN-1025. ⌥⇧F / ⌥⇧C in the full view: the worker asks this page, which presses the
// drawn control that answers it (lowest rank first), so its first-time card shows there.

interface Entry {
  command: ShortcutCommand;
  rank: number;
  press: () => void;
}

type Register = (entry: Entry) => () => void;

const RegisterContext = createContext<Register | null>(null);

export function ShortcutPressesProvider({
  listens,
  children,
}: {
  // The full view only; the popup is never asked.
  listens: boolean;
  children: ReactNode;
}) {
  const [{ entries, register }] = useState(() => {
    const drawn = new Set<Entry>();
    const add: Register = (entry) => {
      drawn.add(entry);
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
      let first: Entry | undefined;
      for (const entry of entries) {
        if (entry.command !== message.command) continue;
        if (first === undefined || entry.rank < first.rank) first = entry;
      }
      first?.press();
      sendResponse(first !== undefined);
    };
    chrome.runtime.onMessage.addListener(onMessage);
    return () => chrome.runtime.onMessage.removeListener(onMessage);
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
