import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  drawToolbarMenu,
  menuStringsFor,
  routeToolbarMenu,
  toolbarMenuEntries,
  type ToolbarMenuApi,
  type ToolbarMenuDrawApi,
} from '../../../utils/functions/toolbarMenu';

// KAN-1026. The toolbar icon's right-click menu: what it lists, and what each item does.

const de = {
  'Open full view': 'Vollansicht öffnen',
  'Open compact view': 'Kompaktansicht öffnen',
  Settings: 'Einstellungen',
  Help: 'Hilfe',
  'Share feedback': 'Feedback geben',
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe('what the menu lists', () => {
  // The Help item opens Tour & setup (KAN-1066) but keeps its label.
  test('the Help item is still labelled Help', () => {
    const en = { ...de, Help: 'Help' };
    expect(toolbarMenuEntries(en, true).find((e) => e.id === 'help')).toEqual({
      id: 'help',
      title: 'Help',
      contexts: ['action'],
    });
  });

  test('both views, a divider, Settings, Help, Share feedback, in the language given', () => {
    expect(toolbarMenuEntries(de, true)).toEqual([
      {
        id: 'open-full-view',
        title: 'Vollansicht öffnen',
        contexts: ['action'],
      },
      {
        id: 'open-compact-view',
        title: 'Kompaktansicht öffnen',
        contexts: ['action'],
      },
      { id: 'divider', type: 'separator', contexts: ['action'] },
      { id: 'settings', title: 'Einstellungen', contexts: ['action'] },
      { id: 'help', title: 'Hilfe', contexts: ['action'] },
      { id: 'share-feedback', title: 'Feedback geben', contexts: ['action'] },
    ]);
  });

  test('a Chrome that cannot open the popup gets no Open compact view', () => {
    expect(toolbarMenuEntries(de, false).map((e) => e.id)).toEqual([
      'open-full-view',
      'divider',
      'settings',
      'help',
      'share-feedback',
    ]);
  });

  test('a string missing from the language shows its English key', () => {
    const noHelp = Object.fromEntries(
      Object.entries(de).filter(([key]) => key !== 'Help')
    );
    expect(
      toolbarMenuEntries(noHelp, true).find((e) => e.id === 'help')?.title
    ).toBe('Help');
  });

  // chrome.contextMenus.ACTION_MENU_TOP_LEVEL_LIMIT; the divider counts.
  test('never more items than Chrome allows', () => {
    expect(toolbarMenuEntries(de, true).length).toBeLessThanOrEqual(6);
  });
});

describe('the strings', () => {
  test('reads the language asked for', async () => {
    const read = vi.fn(async (language: string) =>
      language === 'de' ? de : {}
    );
    expect(await menuStringsFor('de', read)).toEqual(de);
    expect(read).toHaveBeenCalledWith('de');
  });

  test('falls back to English when the language cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const en = { Settings: 'Settings' };
    const read = vi.fn(async (language: string) => {
      if (language === 'de') throw new Error('gone');
      return en;
    });
    expect(await menuStringsFor('de', read)).toEqual(en);
  });

  test('falls back to no strings (English keys) when nothing can be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await menuStringsFor('de', async () => 'not an object')).toEqual({});
  });
});

describe('drawing it', () => {
  function fakeDraw(over: Partial<ToolbarMenuDrawApi> = {}) {
    const calls: unknown[] = [];
    const api: ToolbarMenuDrawApi = {
      removeAll: async () => {
        calls.push('removeAll');
      },
      create: async (entry) => {
        calls.push(entry.id);
      },
      ...over,
    };
    return { api, calls };
  }

  test('clears the old items first, then creates each in order', async () => {
    const { api, calls } = fakeDraw();
    await drawToolbarMenu(api, de, true);
    expect(calls).toEqual([
      'removeAll',
      'open-full-view',
      'open-compact-view',
      'divider',
      'settings',
      'help',
      'share-feedback',
    ]);
  });

  test('never rejects: a failed create is logged and the rest still go in', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api, calls } = fakeDraw({
      create: async (entry) => {
        if (entry.id === 'help') throw new Error('refused');
        calls.push(entry.id);
      },
    });
    await expect(drawToolbarMenu(api, de, true)).resolves.toBeUndefined();
    expect(calls).toContain('share-feedback');
    expect(warn).toHaveBeenCalled();
  });

  test('never rejects when the old items cannot be cleared', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeDraw({
      removeAll: async () => {
        throw new Error('no');
      },
    });
    await expect(drawToolbarMenu(api, de, true)).resolves.toBeUndefined();
  });
});

describe('what each item does', () => {
  const FULL_VIEW_URL = 'chrome-extension://id/index.html?view=tab';
  const webTab = { id: 7, windowId: 3, url: 'https://example.com/' };
  const fullViewTab = { id: 9, windowId: 3, url: FULL_VIEW_URL };

  function fakeApi(over: Partial<ToolbarMenuApi> = {}) {
    const calls: unknown[][] = [];
    const api: ToolbarMenuApi = {
      openFullView: async (windowId) => {
        calls.push(['openFullView', windowId]);
      },
      openCompactView: async (tab) => {
        calls.push(['openCompactView', tab.id]);
      },
      showInFullView: async (windowId, show) => {
        calls.push(['showInFullView', windowId, show]);
      },
      showInCompactView: async (windowId, show) => {
        calls.push(['showInCompactView', windowId, show]);
      },
      isFullView: (tab) => tab.url === FULL_VIEW_URL,
      defaultView: async () => 'compact',
      canOpenPopup: () => true,
      openFeedbackMail: async (windowId) => {
        calls.push(['openFeedbackMail', windowId]);
      },
      ...over,
    };
    return { api, calls };
  }

  test.each([
    ['open-full-view', ['openFullView', 3]],
    ['open-compact-view', ['openCompactView', 7]],
    ['settings', ['showInCompactView', 3, 'settings']],
    ['help', ['showInCompactView', 3, 'help']],
    ['share-feedback', ['openFeedbackMail', 3]],
  ])('%s acts on the window it was clicked in', async (id, call) => {
    const { api, calls } = fakeApi();
    await routeToolbarMenu(api, id, webTab);
    expect(calls).toEqual([call]);
  });

  test.each(['settings', 'help'] as const)(
    'Default view Full: %s opens the full view on it',
    async (id) => {
      const { api, calls } = fakeApi({ defaultView: async () => 'full' });
      await routeToolbarMenu(api, id, webTab);
      expect(calls).toEqual([['showInFullView', 3, id]]);
    }
  );

  test('from the full view, Settings opens there whatever the Default view', async () => {
    const { api, calls } = fakeApi();
    await routeToolbarMenu(api, 'settings', fullViewTab);
    expect(calls).toEqual([['showInFullView', 3, 'settings']]);
  });

  test('without openPopup, Help opens the full view', async () => {
    const { api, calls } = fakeApi({ canOpenPopup: () => false });
    await routeToolbarMenu(api, 'help', webTab);
    expect(calls).toEqual([['showInFullView', 3, 'help']]);
  });

  test('an unreadable Default view counts as Compact, the default', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api, calls } = fakeApi({
      defaultView: async () => {
        throw new Error('storage');
      },
    });
    await routeToolbarMenu(api, 'help', webTab);
    expect(calls).toEqual([['showInCompactView', 3, 'help']]);
  });

  test('an id that is not ours, or the divider, does nothing', async () => {
    const { api, calls } = fakeApi();
    await routeToolbarMenu(api, 'divider', webTab);
    await routeToolbarMenu(api, 'someone-else', webTab);
    await routeToolbarMenu(api, 42, webTab);
    expect(calls).toEqual([]);
  });

  test('a click Chrome sends without a tab does nothing', async () => {
    const { api, calls } = fakeApi();
    await routeToolbarMenu(api, 'settings', undefined);
    expect(calls).toEqual([]);
  });

  test('never rejects: a failed action is logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeApi({
      openFullView: async () => {
        throw new Error('no window');
      },
    });
    await expect(
      routeToolbarMenu(api, 'open-full-view', webTab)
    ).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });
});
