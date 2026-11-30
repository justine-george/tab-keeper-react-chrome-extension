import { placeholderTarget } from './utils/functions/local';
import {
  asDefaultView,
  DEFAULT_VIEW_KEY,
  openFullViewFromToolbar,
  popupFor,
  reapplyDefaultView,
  type ActionApi,
  type DefaultViewStore,
} from './utils/functions/defaultView';
import {
  chromeBackApi,
  isReturnFromFullViewRequest,
  returnFromFullView,
} from './utils/functions/backFromFullView';
import {
  chromePreviewBackApi,
  isReturnFromPreviewRequest,
  returnFromPreview,
} from './utils/functions/backFromPreview';
import { recordFullViewOrigins } from './utils/functions/fullViewOrigin';
import {
  chromeTabApi,
  isOpenInTabRequest,
  OPEN_IN_TAB_MESSAGE,
  openOrFocusTabView,
} from './utils/functions/popOut';
import {
  canOpenPopup,
  chromePopupApi,
  isOpenInPopupRequest,
  openInPopup,
  openPopupOnce,
} from './utils/functions/openInPopup';
import { keepPinnedTabKeeperWindows } from './utils/functions/pinnedTabKeeperWindows';
import { recordRecentTabs } from './utils/functions/recentTabs';
import {
  chromeShortcutApi,
  clickOnFullView,
  isShortcutCommand,
  openCompactViewFor,
  routeShortcut,
  type ShortcutTab,
} from './utils/functions/shortcutCommands';
import {
  drawToolbarMenu,
  menuStringsFor,
  routeToolbarMenu,
  type ToolbarMenuApi,
} from './utils/functions/toolbarMenu';
import { feedbackMailLink } from './utils/functions/feedbackMail';
import { startupLanguage } from './utils/functions/languages';
import { reopenPreferringHistory } from './utils/functions/reopen';
import type { Reopened } from './utils/functions/reopen';
import { isReopenPreferringHistoryRequest } from './utils/functions/reopenRequest';
import { restoreSession } from './utils/functions/restoreSession';
import {
  isOpenIntoWindowRequest,
  NOTHING_OPENED,
  openIntoWindow,
  type OpenIntoWindowAnswer,
} from './utils/functions/openIntoWindow';
import {
  reapplyToolbarIcon,
  TOOLBAR_ICON_KEY,
  TOOLBAR_MODE_KEY,
  type ToolbarIconApi,
  type ToolbarIconStore,
} from './utils/functions/toolbarIcon';
import { MIRRORED_LANGUAGE_KEY } from './utils/functions/mirroredLanguage';
import { readUiLanguage } from './utils/functions/uiLanguage';
import { recordWhatsNewSince } from './utils/functions/whatsNewSince';
import {
  UNINSTALL_SURVEY_FORM_KEY,
  uninstallSurveyInOrder,
} from './utils/functions/uninstallSurvey';
import {
  isRestoreSessionRequest,
  type MadeWindow,
} from './utils/functions/windows';

// Lazy load restores every tab past the first as a placeholder document, and
// something has to turn that placeholder into the real page when the user
// finally opens it. The popup cannot: restoring focuses the new window, Chrome
// destroys the popup, and any listener it registered dies with it well before
// the user clicks anything. A service worker outlives the popup, and Chrome
// revives it per event, so the swap also survives a browser restart.
chrome.tabs.onActivated.addListener(({ tabId }) => {
  chrome.tabs.get(tabId, (tab) => {
    // The tab can be gone by the time this runs. Reading a closed tab sets
    // lastError, and leaving it unread logs an unchecked-error warning.
    if (chrome.runtime.lastError || !tab?.url) return;

    const target = placeholderTarget(tab.url, chrome.runtime.id);
    if (target) {
      // KAN-561. Chrome refuses some (chrome://crash, file: without file access): the placeholder stays.
      chrome.tabs.update(tabId, { url: target }).catch((error) => {
        console.warn('Could not load a restored tab:', error);
      });
    }
  });
});

// KAN-458 A4. A save made from a Tab Keeper page reads which tab the user was on before it.
recordRecentTabs();

// KAN-507. Open compact view goes back to the tab ⤢ was pressed on.
recordFullViewOrigins();

// KAN-470 A. An update closes every Tab Keeper tab: the windows that pinned one get a stub back.
keepPinnedTabKeeperWindows();

// KAN-861. An update records the version it came from; the next open shows What's new.
recordWhatsNewSince();

// KAN-7 §7. Default view, applied again at every start: Task 1 measured whether Chrome keeps setPopup itself.
const chromeActionApi: ActionApi = {
  setPopup: (details) => chrome.action.setPopup(details),
};
const defaultViewStore: DefaultViewStore = {
  read: () =>
    chrome.storage.local
      .get(DEFAULT_VIEW_KEY)
      .then((items) => items[DEFAULT_VIEW_KEY]),
};
// Never rejects (reapplyDefaultView logs its own failures), so a press chained on it always runs.
// Chained, so it settles only once every reapply has (load and onInstalled both run at install).
let defaultViewApplied: Promise<unknown> = Promise.resolve();
const reapplyDefaultViewNow = () => {
  defaultViewApplied = defaultViewApplied.then(() =>
    reapplyDefaultView(defaultViewStore, chromeActionApi)
  );
};
// Also at load: disabling then enabling resets the popup and fires neither event.
reapplyDefaultViewNow();
chrome.runtime.onStartup.addListener(reapplyDefaultViewNow);
chrome.runtime.onInstalled.addListener(reapplyDefaultViewNow);
// KAN-518. A spec that stages Default view waits on this, or a reapply that read before it lands after it.
Object.assign(globalThis, {
  tabKeeperDefaultViewApplied: () => defaultViewApplied,
});

// KAN-932. The same three moments as Default view above.
const toolbarIconStore: ToolbarIconStore = {
  read: () =>
    chrome.storage.local
      .get([TOOLBAR_ICON_KEY, TOOLBAR_MODE_KEY])
      .then((items) => ({
        icon: items[TOOLBAR_ICON_KEY],
        mode: items[TOOLBAR_MODE_KEY],
      })),
};
const chromeIconApi: ToolbarIconApi = {
  setIcon: (details) => chrome.action.setIcon(details),
};
const reapplyToolbarIconNow = () =>
  void reapplyToolbarIcon(toolbarIconStore, chromeIconApi);
reapplyToolbarIconNow();
chrome.runtime.onStartup.addListener(reapplyToolbarIconNow);
chrome.runtime.onInstalled.addListener(reapplyToolbarIconNow);

// KAN-642. Chrome keeps the URL across restarts; it changes only on install/update or a language change.
const applyUninstallSurvey = uninstallSurveyInOrder(
  {
    setUninstallURL: (url) => chrome.runtime.setUninstallURL(url),
    version: () => chrome.runtime.getManifest().version,
    uiLanguage: readUiLanguage,
    // Called through, so a spec can stub the draw in the worker.
    random: () => Math.random(),
  },
  {
    readLanguage: () =>
      chrome.storage.local
        .get(MIRRORED_LANGUAGE_KEY)
        .then((items) => items[MIRRORED_LANGUAGE_KEY]),
    readForm: () =>
      chrome.storage.local
        .get(UNINSTALL_SURVEY_FORM_KEY)
        .then((items) => items[UNINSTALL_SURVEY_FORM_KEY]),
    writeForm: (form) =>
      chrome.storage.local.set({ [UNINSTALL_SURVEY_FORM_KEY]: form }),
  }
);
// The newest apply settles last (they queue), so this is the URL Chrome holds.
let uninstallSurveyApplied: Promise<string | undefined> =
  Promise.resolve(undefined);
const reapplyUninstallSurvey = () => {
  uninstallSurveyApplied = applyUninstallSurvey();
};
chrome.runtime.onInstalled.addListener(reapplyUninstallSurvey);
chrome.storage.local.onChanged.addListener((changes) => {
  if (MIRRORED_LANGUAGE_KEY in changes) {
    reapplyUninstallSurvey();
    redrawToolbarMenu();
  }
});
// A spec uninstalls only once the URL it expects is set; Chrome opens nothing before.
Object.assign(globalThis, {
  tabKeeperUninstallSurveyApplied: () => uninstallSurveyApplied,
});

// Opens the full view: the click on any other tab under Default view Full, the shortcut and the puzzle menu.
// One open at a time: a double click would otherwise query before either create.
let openingFullView: Promise<void> | undefined;
const onToolbarClick = (
  tab: Pick<chrome.tabs.Tab, 'windowId'>
): Promise<void> =>
  (openingFullView ??= openFullViewFromToolbar(chromeTabApi, tab).finally(
    () => {
      openingFullView = undefined;
    }
  ));

// KAN-1025. ⌥⇧C and ⌥⇧F; ⌥⇧F's open shares the toolbar's one-at-a-time guard. After the startup reapply, like openInPopup.
const shortcutApi = chromeShortcutApi((windowId) =>
  onToolbarClick({ windowId })
);

// KAN-1043. On the full view the click reaches here under either Default view (the page claims its tab's click) and presses its control.
const onIconClick = async (tab: ShortcutTab): Promise<void> => {
  if (tab.id === undefined || !shortcutApi.isFullView(tab)) {
    await onToolbarClick(tab);
    return;
  }
  const view = asDefaultView(
    await defaultViewStore.read().catch((error: unknown) => {
      console.warn('Could not read the default view:', error);
      return undefined;
    })
  );
  const tabId = tab.id;
  // After the startup reapply, like ⌥⇧C: openInPopup reads the popup Chrome holds.
  await defaultViewApplied.then(() =>
    clickOnFullView(shortcutApi, view, tabId)
  );
};
chrome.action.onClicked.addListener((tab) => void onIconClick(tab));
// The e2e harness cannot click the toolbar; it calls this instead.
Object.assign(globalThis, { tabKeeperToolbarClick: onIconClick });

const onShortcut = (name: string, tab?: chrome.tabs.Tab): Promise<void> =>
  isShortcutCommand(name)
    ? defaultViewApplied.then(() => routeShortcut(shortcutApi, name, tab))
    : Promise.resolve();
chrome.commands.onCommand.addListener(
  (name, tab) => void onShortcut(name, tab)
);
// The e2e harness cannot press a command; it calls this instead.
Object.assign(globalThis, { tabKeeperCommand: onShortcut });

// KAN-1026. The toolbar icon's right-click menu, in Tab Keeper's language (the page mirrors it; Chrome's until it has).
const menuLanguage = async () =>
  startupLanguage(
    (await chrome.storage.local.get(MIRRORED_LANGUAGE_KEY))[
      MIRRORED_LANGUAGE_KEY
    ],
    readUiLanguage()
  );
const readLocale = async (language: string): Promise<unknown> => {
  const response = await fetch(
    chrome.runtime.getURL(`locales/${language}/translation.json`)
  );
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
};
const chromeMenuDrawApi = {
  removeAll: () => chrome.contextMenus.removeAll(),
  create: (entry: chrome.contextMenus.CreateProperties) =>
    new Promise<void>((resolve, reject) => {
      chrome.contextMenus.create(entry, () => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve();
      });
    }),
};
// One draw at a time, in order, so an older language never lands last. Never rejects.
let toolbarMenuDrawn: Promise<void> = Promise.resolve();
function redrawToolbarMenu(): void {
  toolbarMenuDrawn = toolbarMenuDrawn.then(async () => {
    const language = await menuLanguage().catch(() =>
      startupLanguage(undefined, undefined)
    );
    await drawToolbarMenu(
      chromeMenuDrawApi,
      await menuStringsFor(language, readLocale),
      canOpenPopup()
    );
  });
}
// At load too: enabling a disabled extension fires no onInstalled.
redrawToolbarMenu();
chrome.runtime.onInstalled.addListener(redrawToolbarMenu);

const toolbarMenuApi: ToolbarMenuApi = {
  openFullView: (windowId) => onToolbarClick({ windowId }),
  // After the startup reapply, like ⌥⇧C.
  openCompactView: (tab) =>
    defaultViewApplied.then(() => openCompactViewFor(shortcutApi, tab)),
  showInFullView: (windowId, show) =>
    openOrFocusTabView(chromeTabApi, {
      type: OPEN_IN_TAB_MESSAGE,
      windowId,
      show,
    }),
  // After the startup reapply, like ⌥⇧C: openPopupOnce puts back the popup it found.
  showInCompactView: (windowId, show) =>
    defaultViewApplied.then(() =>
      openPopupOnce(
        chromePopupApi,
        windowId,
        `${popupFor('compact')}?show=${show}`
      )
    ),
  isFullView: (tab) => shortcutApi.isFullView(tab),
  defaultView: async () => asDefaultView(await defaultViewStore.read()),
  canOpenPopup,
  // Measured headed (11-29): Mail opens the draft and Chrome closes the tab itself.
  openFeedbackMail: async (windowId) => {
    const url = feedbackMailLink(
      await menuLanguage(),
      chrome.runtime.getManifest().version
    );
    await chrome.tabs.create({ url, windowId });
  },
};
const onToolbarMenu = (id: unknown, tab?: chrome.tabs.Tab): Promise<void> =>
  routeToolbarMenu(toolbarMenuApi, id, tab);
chrome.contextMenus.onClicked.addListener(
  (info, tab) => void onToolbarMenu(info.menuItemId, tab)
);
// The e2e harness cannot right-click the toolbar; it calls these instead.
Object.assign(globalThis, {
  tabKeeperToolbarMenu: onToolbarMenu,
  tabKeeperToolbarMenuDrawn: () => toolbarMenuDrawn,
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Open now's Reopen with history (KAN-280 Part D). Here, not in the page:
  // the restore focuses a window, and the undo after it has to outlive the
  // popup. The answer carries the new ids for the tab view's row focus
  // (KAN-311); returning true keeps the channel open for it. A popup is gone
  // by then, and never reads it. It ALWAYS answers: a throw answers null, so
  // the page never mistakes silence for "nothing ran" and reopens a second
  // time.
  if (isReopenPreferringHistoryRequest(message)) {
    // sendResponse can throw: the popup that asked may already be gone by
    // the time the answer is ready. That is not a double reopen (the item
    // already came back or was recreated either way), so it only warns.
    const answer = (value: Reopened | null) => {
      try {
        sendResponse(value);
      } catch (error) {
        console.warn('Could not answer Reopen: ', error);
      }
    };
    void reopenPreferringHistory(message.item, message.pinTabKeeper).then(
      answer,
      (error) => {
        console.warn('Reopen failed: ', error);
        answer(null);
      }
    );
    return true;
  }

  if (isRestoreSessionRequest(message)) {
    // No response is sent unless asked: an Open's popup is gone by the time this finishes.
    if (message.answers !== true) {
      void restoreSession(message);
      return;
    }
    // KAN-893. A drop's page waits for the windows to keep its undo step; a throw answers none, never silence.
    const answer = (made: MadeWindow[]) => {
      try {
        sendResponse(made);
      } catch (error) {
        console.warn('Could not answer the restore: ', error);
      }
    };
    void restoreSession(message).then(answer, (error) => {
      console.warn('Restore failed: ', error);
      answer([]);
    });
    return true;
  }

  // KAN-892. Answers the created tab ids and what was left out, none when they went to new windows or the worker failed; a popup is gone by then.
  if (isOpenIntoWindowRequest(message)) {
    const answer = (result: OpenIntoWindowAnswer) => {
      try {
        sendResponse(result);
      } catch (error) {
        console.warn('Could not answer Open in this window: ', error);
      }
    };
    void openIntoWindow(message).then(answer, (error) => {
      console.warn('Open in this window failed: ', error);
      answer(NOTHING_OPENED);
    });
    return true;
  }

  if (isOpenInTabRequest(message)) {
    void openOrFocusTabView(chromeTabApi, message);
  }

  // KAN-437. The asking tab is the full view: the worker closes it, then opens the popup.
  // After the worker's startup reapply, which otherwise races it (measured: a set right after worker start was overwritten, 1 of 8 probe runs).
  // KAN-509. Under Default view Full, Back: the asking tab is the full view; no popup is involved.
  if (isReturnFromFullViewRequest(message)) {
    void returnFromFullView(chromeBackApi, sender.tab?.id);
  }

  if (isOpenInPopupRequest(message)) {
    void defaultViewApplied.then(() =>
      openInPopup(chromePopupApi, sender.tab?.id)
    );
  }

  // KAN-880. The Save as PDF preview's Back to Tab Keeper; after the startup reapply, like openInPopup.
  if (isReturnFromPreviewRequest(message)) {
    void defaultViewApplied.then(() =>
      returnFromPreview(chromePreviewBackApi, sender.tab?.id, message.from)
    );
  }
});
