// KAN-1025. ⌥⇧C opens the compact view, ⌥⇧P the full view, and ⌥⇧P from the full view goes back.
// KAN-1039. ⌥⇧C with the compact view open closes it.
// From a web tab the worker acts; from the full view it asks the page, which presses its own control so the first-time card shows.
// Worker-safe, like openInPopup.ts: no window, no redux, chrome types only.
import { returnFromFullView, chromeBackApi } from './backFromFullView';
import type { DefaultView } from './defaultView';
import {
  canOpenPopup,
  chromePopupApi,
  openInPopup,
  openPopupOnce,
} from './openInPopup';
import { tabKeeperPageOf } from './pinnedTabKeeper';
import {
  askUntilClosed,
  CLOSE_COMPACT_VIEW_MESSAGE,
  type CloseCompactViewRequest,
} from './closeCompactView';

export const SHORTCUT_COMMANDS = [
  'open-compact-view',
  'open-full-view',
] as const;
export type ShortcutCommand = (typeof SHORTCUT_COMMANDS)[number];

export function isShortcutCommand(name: string): name is ShortcutCommand {
  return SHORTCUT_COMMANDS.some((command) => command === name);
}

export const SHORTCUT_COMMAND_MESSAGE = 'shortcutCommand';

export interface ShortcutCommandRequest {
  type: typeof SHORTCUT_COMMAND_MESSAGE;
  command: ShortcutCommand;
}

export function isShortcutCommandRequest(
  message: unknown
): message is ShortcutCommandRequest {
  return (
    typeof message === 'object' &&
    message !== null &&
    'type' in message &&
    message.type === SHORTCUT_COMMAND_MESSAGE &&
    'command' in message &&
    typeof message.command === 'string' &&
    isShortcutCommand(message.command)
  );
}

// What routeShortcut reads of the tab in front; chrome.tabs.Tab is one.
export type ShortcutTab = Pick<chrome.tabs.Tab, 'windowId'> &
  Partial<Pick<chrome.tabs.Tab, 'id' | 'url' | 'pendingUrl'>>;

export interface ShortcutApi {
  isFullView(tab: ShortcutTab): boolean;
  // true only when the page pressed a control for it; no listener reads false.
  askPage(tabId: number, command: ShortcutCommand): Promise<boolean>;
  openFullView(windowId: number): Promise<void>;
  openPopupIn(windowId: number): Promise<void>;
  canOpenPopup(): boolean;
  // The page's own fallbacks, for a full view that cannot answer yet.
  returnFrom(fullViewTabId: number): Promise<void>;
  compactFrom(fullViewTabId: number): Promise<void>;
  // Chrome shows one compact view at a time, so neither names a window.
  isCompactViewOpen(): Promise<boolean>;
  closeCompactView(): Promise<void>;
}

async function fromFullView(
  api: ShortcutApi,
  command: ShortcutCommand,
  tabId: number
): Promise<void> {
  const answered = await api.askPage(tabId, command).catch(() => false);
  if (answered) return;
  if (command === 'open-full-view') await api.returnFrom(tabId);
  else if (api.canOpenPopup()) await api.compactFrom(tabId);
}

async function fromWebTab(
  api: ShortcutApi,
  command: ShortcutCommand,
  windowId: number
): Promise<void> {
  if (command === 'open-full-view') await api.openFullView(windowId);
  else if (api.canOpenPopup()) await api.openPopupIn(windowId);
}

// KAN-1026. ⌥⇧C's open without its close: the toolbar menu's Open compact view. May reject.
export function openCompactViewFor(
  api: ShortcutApi,
  tab: ShortcutTab & { id: number }
): Promise<void> {
  return api.isFullView(tab)
    ? fromFullView(api, 'open-compact-view', tab.id)
    : fromWebTab(api, 'open-compact-view', tab.windowId);
}

// KAN-1043. The toolbar icon clicked on the full view: ⤡ under Compact, ← Back to your tab under Full. Never rejects.
export async function clickOnFullView(
  api: ShortcutApi,
  view: DefaultView,
  tabId: number
): Promise<void> {
  const command = view === 'full' ? 'open-full-view' : 'open-compact-view';
  try {
    await fromFullView(api, command, tabId);
  } catch (error) {
    console.warn('Could not act on the toolbar click:', error);
  }
}

// Never rejects: a key press has no one to report to, so every failure is logged.
export async function routeShortcut(
  api: ShortcutApi,
  command: ShortcutCommand,
  tab: ShortcutTab | undefined
): Promise<void> {
  try {
    if (
      command === 'open-compact-view' &&
      (await api.isCompactViewOpen().catch(() => false))
    ) {
      await api.closeCompactView();
      return;
    }
    if (tab?.id === undefined) return;
    await (api.isFullView(tab)
      ? fromFullView(api, command, tab.id)
      : fromWebTab(api, command, tab.windowId));
  } catch (error) {
    console.warn(`Could not act on ${command}:`, error);
  }
}

const isPopupOpen = async (): Promise<boolean> =>
  typeof chrome.runtime.getContexts === 'function' &&
  (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length > 0;

// The real ShortcutApi but openFullView, which background.ts passes so one open runs at a time.
export function chromeShortcutApi(
  openFullView: (windowId: number) => Promise<void>
): ShortcutApi {
  return {
    isFullView: (tab) =>
      tabKeeperPageOf(tab, (path) => chrome.runtime.getURL(path)) ===
      'fullView',
    askPage: async (tabId, command) => {
      const request: ShortcutCommandRequest = {
        type: SHORTCUT_COMMAND_MESSAGE,
        command,
      };
      const reply: unknown = await chrome.tabs.sendMessage(tabId, request);
      return reply === true;
    },
    openFullView,
    openPopupIn: (windowId) => openPopupOnce(chromePopupApi, windowId),
    canOpenPopup,
    returnFrom: (tabId) => returnFromFullView(chromeBackApi, tabId),
    compactFrom: (tabId) => openInPopup(chromePopupApi, tabId),
    // getContexts is Chrome 116+; without it the press opens, as before KAN-1039.
    isCompactViewOpen: isPopupOpen,
    closeCompactView: () =>
      askUntilClosed({
        ask: async () => {
          const request: CloseCompactViewRequest = {
            type: CLOSE_COMPACT_VIEW_MESSAGE,
          };
          const reply: unknown = await chrome.runtime.sendMessage(request);
          return reply === true;
        },
        isOpen: isPopupOpen,
        wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      }),
  };
}
