// KAN-1039. The worker's ask for ⌥⇧C with the compact view open; only the popup answers, then closes.
// Worker-safe: no window at import, chrome types only.
import { isTabView } from './viewMode';

export const CLOSE_COMPACT_VIEW_MESSAGE = 'closeCompactView';

export interface CloseCompactViewRequest {
  type: typeof CLOSE_COMPACT_VIEW_MESSAGE;
}

export function isCloseCompactViewRequest(
  message: unknown
): message is CloseCompactViewRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === CLOSE_COMPACT_VIEW_MESSAGE
  );
}

// The page's half. A full view ignores the ask; the popup answers true before it closes, so the worker hears it.
export function listenForCloseCompactView(
  close: () => void = () => window.close()
): () => void {
  if (isTabView()) return () => {};
  const onMessage = (
    message: unknown,
    _sender: chrome.runtime.MessageSender,
    sendResponse: (closed: boolean) => void
  ) => {
    if (!isCloseCompactViewRequest(message)) return;
    sendResponse(true);
    close();
  };
  chrome.runtime.onMessage.addListener(onMessage);
  return () => chrome.runtime.onMessage.removeListener(onMessage);
}

// The worker's half, named for what each call is for.
export interface CloseAskApi {
  // true only when the popup answered.
  ask(): Promise<boolean>;
  isOpen(): Promise<boolean>;
  wait(ms: number): Promise<void>;
}

// A popup opened a moment ago has no listener yet, so the worker asks until it answers or is gone: 20 × 50 ms.
export async function askUntilClosed(
  api: CloseAskApi,
  tries = 20,
  gapMs = 50
): Promise<void> {
  for (let ask = 1; ask <= tries; ask += 1) {
    if (await api.ask().catch(() => false)) return;
    if (ask === tries) break;
    await api.wait(gapMs);
    if (!(await api.isOpen())) return;
  }
  throw new Error('The compact view did not close.');
}
