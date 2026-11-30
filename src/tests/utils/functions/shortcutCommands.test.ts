import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  clickOnFullView,
  isShortcutCommand,
  isShortcutCommandRequest,
  openCompactViewFor,
  routeShortcut,
  SHORTCUT_COMMAND_MESSAGE,
  type ShortcutApi,
  type ShortcutCommand,
} from '../../../utils/functions/shortcutCommands';

// KAN-1025. ⌥⇧C and ⌥⇧F: what the worker does with each press, per tab in front.

const FULL_VIEW_URL = 'chrome-extension://id/index.html?view=tab';
const webTab = { id: 7, windowId: 3, url: 'https://example.com/' };
const fullViewTab = { id: 9, windowId: 3, url: FULL_VIEW_URL };

type Call = [string, ...unknown[]];

function fakeApi(over: Partial<ShortcutApi> = {}) {
  const calls: Call[] = [];
  const api: ShortcutApi = {
    isFullView: (tab) => tab.url === FULL_VIEW_URL,
    askPage: async (tabId, command) => {
      calls.push(['askPage', tabId, command]);
      return false;
    },
    openFullView: async (windowId) => {
      calls.push(['openFullView', windowId]);
    },
    openPopupIn: async (windowId) => {
      calls.push(['openPopupIn', windowId]);
    },
    canOpenPopup: () => true,
    returnFrom: async (tabId) => {
      calls.push(['returnFrom', tabId]);
    },
    compactFrom: async (tabId) => {
      calls.push(['compactFrom', tabId]);
    },
    isCompactViewOpen: async () => false,
    closeCompactView: async () => {
      calls.push(['closeCompactView']);
    },
    ...over,
  };
  return { api, calls };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('from a web tab', () => {
  test('⌥⇧C opens the popup in its window', async () => {
    const { api, calls } = fakeApi();
    await routeShortcut(api, 'open-compact-view', webTab);
    expect(calls).toEqual([['openPopupIn', 3]]);
  });

  test('⌥⇧F opens the full view in its window', async () => {
    const { api, calls } = fakeApi();
    await routeShortcut(api, 'open-full-view', webTab);
    expect(calls).toEqual([['openFullView', 3]]);
  });

  // Review Focus 5: Chrome before 127 has no openPopup.
  test('⌥⇧C does nothing, and logs no error, without openPopup', async () => {
    const error = vi.spyOn(console, 'error');
    const { api, calls } = fakeApi({ canOpenPopup: () => false });
    await routeShortcut(api, 'open-compact-view', webTab);
    expect(calls).toEqual([]);
    expect(error).not.toHaveBeenCalled();
  });

  // Review Focus 1: a popup already open, or a page Chrome opens none on.
  test('⌥⇧C resolves when the popup cannot open', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeApi({
      openPopupIn: () =>
        Promise.reject(new Error('Could not find an active browser window.')),
    });
    await expect(routeShortcut(api, 'open-compact-view', webTab)).resolves.toBe(
      undefined
    );
    expect(warn).toHaveBeenCalled();
  });

  test('⌥⇧F resolves when the full view cannot open', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeApi({
      openFullView: () => Promise.reject(new Error('No window.')),
    });
    await expect(routeShortcut(api, 'open-full-view', webTab)).resolves.toBe(
      undefined
    );
  });
});

describe('from the full view in front', () => {
  test('⌥⇧F asks the page; a page that answers is left to it', async () => {
    const { api, calls } = fakeApi({
      askPage: async (tabId, command) => {
        calls.push(['askPage', tabId, command]);
        return true;
      },
    });
    await routeShortcut(api, 'open-full-view', fullViewTab);
    expect(calls).toEqual([['askPage', 9, 'open-full-view']]);
  });

  test('⌥⇧C asks the page; a page that answers is left to it', async () => {
    const { api, calls } = fakeApi({
      askPage: async (tabId, command) => {
        calls.push(['askPage', tabId, command]);
        return true;
      },
    });
    await routeShortcut(api, 'open-compact-view', fullViewTab);
    expect(calls).toEqual([['askPage', 9, 'open-compact-view']]);
  });

  // Review Focus 3: still loading, so no listener answers.
  test('⌥⇧F with no answer goes back itself, once', async () => {
    const { api, calls } = fakeApi();
    await routeShortcut(api, 'open-full-view', fullViewTab);
    expect(calls).toEqual([
      ['askPage', 9, 'open-full-view'],
      ['returnFrom', 9],
    ]);
  });

  test('⌥⇧C with no answer goes to the compact view itself, once', async () => {
    const { api, calls } = fakeApi();
    await routeShortcut(api, 'open-compact-view', fullViewTab);
    expect(calls).toEqual([
      ['askPage', 9, 'open-compact-view'],
      ['compactFrom', 9],
    ]);
  });

  test('⌥⇧C with no answer and no openPopup stays put', async () => {
    const { api, calls } = fakeApi({ canOpenPopup: () => false });
    await routeShortcut(api, 'open-compact-view', fullViewTab);
    expect(calls).toEqual([['askPage', 9, 'open-compact-view']]);
  });

  test('a rejecting ask counts as no answer', async () => {
    const { api, calls } = fakeApi({
      askPage: () => Promise.reject(new Error('Receiving end does not exist.')),
    });
    await routeShortcut(api, 'open-full-view', fullViewTab);
    expect(calls).toEqual([['returnFrom', 9]]);
  });
});

// KAN-1039. ⌥⇧C switches: with the compact view open it closes it, from any tab in front.
describe('with the compact view open', () => {
  const open = { isCompactViewOpen: async () => true };

  test('⌥⇧C over a web tab closes it and opens nothing', async () => {
    const { api, calls } = fakeApi(open);
    await routeShortcut(api, 'open-compact-view', webTab);
    expect(calls).toEqual([['closeCompactView']]);
  });

  test('⌥⇧C over the full view closes it and asks the page nothing', async () => {
    const { api, calls } = fakeApi(open);
    await routeShortcut(api, 'open-compact-view', fullViewTab);
    expect(calls).toEqual([['closeCompactView']]);
  });

  test('⌥⇧C with no tab named still closes it', async () => {
    const { api, calls } = fakeApi(open);
    await routeShortcut(api, 'open-compact-view', undefined);
    expect(calls).toEqual([['closeCompactView']]);
  });

  test('⌥⇧F still opens the full view, and leaves the compact view to Chrome', async () => {
    const { api, calls } = fakeApi(open);
    await routeShortcut(api, 'open-full-view', webTab);
    expect(calls).toEqual([['openFullView', 3]]);
  });

  // A close that fails leaves it open; opening it again would do nothing.
  test('a failed close opens nothing and resolves', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api, calls } = fakeApi({
      ...open,
      closeCompactView: () => Promise.reject(new Error('No popup.')),
    });
    await expect(routeShortcut(api, 'open-compact-view', webTab)).resolves.toBe(
      undefined
    );
    expect(calls).toEqual([]);
    expect(warn).toHaveBeenCalled();
  });

  // Chrome before 116 has no getContexts: the press opens, as before.
  test('a failed open check counts as closed, so ⌥⇧C opens it', async () => {
    const { api, calls } = fakeApi({
      isCompactViewOpen: () => Promise.reject(new Error('No getContexts.')),
    });
    await routeShortcut(api, 'open-compact-view', webTab);
    expect(calls).toEqual([['openPopupIn', 3]]);
  });
});

describe('with no tab to act on', () => {
  test.each<ShortcutCommand>(['open-compact-view', 'open-full-view'])(
    '%s without a tab does nothing',
    async (command) => {
      const { api, calls } = fakeApi();
      await routeShortcut(api, command, undefined);
      expect(calls).toEqual([]);
    }
  );

  test.each<ShortcutCommand>(['open-compact-view', 'open-full-view'])(
    '%s on a tab with no id does nothing',
    async (command) => {
      const { api, calls } = fakeApi();
      await routeShortcut(api, command, { windowId: 3, url: FULL_VIEW_URL });
      expect(calls).toEqual([]);
    }
  );
});

describe('names', () => {
  test('only the two view commands are shortcut commands', () => {
    expect(isShortcutCommand('open-compact-view')).toBe(true);
    expect(isShortcutCommand('open-full-view')).toBe(true);
    expect(isShortcutCommand('_execute_action')).toBe(false);
    expect(isShortcutCommand('')).toBe(false);
  });

  test('a request names a known command', () => {
    expect(
      isShortcutCommandRequest({
        type: SHORTCUT_COMMAND_MESSAGE,
        command: 'open-full-view',
      })
    ).toBe(true);
    expect(
      isShortcutCommandRequest({ type: SHORTCUT_COMMAND_MESSAGE, command: 'x' })
    ).toBe(false);
    expect(isShortcutCommandRequest({ type: 'openInPopup' })).toBe(false);
    expect(isShortcutCommandRequest(null)).toBe(false);
  });
});

// KAN-1026. The toolbar menu's Open compact view: ⌥⇧C's open, never its close.
describe('opening the compact view without the toggle', () => {
  test('from a web tab it opens the popup in its window', async () => {
    const { api, calls } = fakeApi();
    await openCompactViewFor(api, webTab);
    expect(calls).toEqual([['openPopupIn', 3]]);
  });

  test('with the compact view already open it closes nothing', async () => {
    const { api, calls } = fakeApi({ isCompactViewOpen: async () => true });
    await openCompactViewFor(api, webTab);
    expect(calls).toEqual([['openPopupIn', 3]]);
  });

  test('from the full view it asks the page, then goes itself', async () => {
    const { api, calls } = fakeApi();
    await openCompactViewFor(api, fullViewTab);
    expect(calls).toEqual([
      ['askPage', 9, 'open-compact-view'],
      ['compactFrom', 9],
    ]);
  });

  test('without openPopup it does nothing', async () => {
    const { api, calls } = fakeApi({ canOpenPopup: () => false });
    await openCompactViewFor(api, webTab);
    expect(calls).toEqual([]);
  });
});

// KAN-1043. The toolbar icon clicked on the full view presses the page's control for Default view's other view.
describe('the toolbar click on the full view', () => {
  test('Compact: asks the page for ⤡', async () => {
    const { api, calls } = fakeApi({
      askPage: async (tabId, command) => {
        calls.push(['askPage', tabId, command]);
        return true;
      },
    });
    await clickOnFullView(api, 'compact', 9);
    expect(calls).toEqual([['askPage', 9, 'open-compact-view']]);
  });

  test('Full: asks the page for ← Back to your tab', async () => {
    const { api, calls } = fakeApi({
      askPage: async (tabId, command) => {
        calls.push(['askPage', tabId, command]);
        return true;
      },
    });
    await clickOnFullView(api, 'full', 9);
    expect(calls).toEqual([['askPage', 9, 'open-full-view']]);
  });

  test('Compact, the page not answering: the worker opens the compact view from it', async () => {
    const { api, calls } = fakeApi();
    await clickOnFullView(api, 'compact', 9);
    expect(calls).toEqual([
      ['askPage', 9, 'open-compact-view'],
      ['compactFrom', 9],
    ]);
  });

  test('Full, the page not answering: the worker goes back from it', async () => {
    const { api, calls } = fakeApi();
    await clickOnFullView(api, 'full', 9);
    expect(calls).toEqual([
      ['askPage', 9, 'open-full-view'],
      ['returnFrom', 9],
    ]);
  });

  test('never closes the compact view first, as ⌥⇧C would', async () => {
    const { api, calls } = fakeApi({ isCompactViewOpen: async () => true });
    await clickOnFullView(api, 'compact', 9);
    expect(calls).not.toContainEqual(['closeCompactView']);
  });

  test('never rejects: a failed fallback is logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeApi({
      returnFrom: () => Promise.reject(new Error('No tab with id: 9.')),
    });
    await expect(clickOnFullView(api, 'full', 9)).resolves.toBe(undefined);
    expect(warn).toHaveBeenCalled();
  });
});
