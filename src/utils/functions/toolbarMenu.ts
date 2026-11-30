// KAN-1026. The toolbar icon's right-click menu: open the full or compact view, Settings, Help, or a feedback email.
// No saves: sessions live in the page's localStorage, which the worker cannot reach.
// Worker-safe, like shortcutCommands.ts: no window, no redux, chrome types only.
import type { DefaultView } from './defaultView';
import type { ShortcutTab } from './shortcutCommands';

export const TOOLBAR_MENU_ITEMS = [
  'open-full-view',
  'open-compact-view',
  'settings',
  'help',
  'share-feedback',
] as const;
export type ToolbarMenuItem = (typeof TOOLBAR_MENU_ITEMS)[number];

const isToolbarMenuItem = (id: unknown): id is ToolbarMenuItem =>
  TOOLBAR_MENU_ITEMS.some((item) => item === id);

// Each item's translation key: strings the app already ships in every language.
const TITLE_KEYS: Record<ToolbarMenuItem, string> = {
  'open-full-view': 'Open full view',
  'open-compact-view': 'Open compact view',
  settings: 'Settings',
  help: 'Help',
  'share-feedback': 'Share feedback',
};

// A language's translation.json, as read; anything not a string is ignored.
export type MenuStrings = Readonly<Record<string, unknown>>;

const titleOf = (item: ToolbarMenuItem, strings: MenuStrings): string => {
  const translated = strings[TITLE_KEYS[item]];
  return typeof translated === 'string' ? translated : TITLE_KEYS[item];
};

// The items, in Chrome's create form; the divider sits between the views and the rest.
export function toolbarMenuEntries(
  strings: MenuStrings,
  canOpenPopup: boolean
): chrome.contextMenus.CreateProperties[] {
  const item = (id: ToolbarMenuItem): chrome.contextMenus.CreateProperties => ({
    id,
    title: titleOf(id, strings),
    contexts: ['action'],
  });
  return [
    item('open-full-view'),
    ...(canOpenPopup ? [item('open-compact-view')] : []),
    { id: 'divider', type: 'separator', contexts: ['action'] },
    item('settings'),
    item('help'),
    item('share-feedback'),
  ];
}

const isStrings = (value: unknown): value is MenuStrings =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// The language's strings, else English's, else none (each title is then its English key). Never rejects.
export async function menuStringsFor(
  language: string,
  read: (language: string) => Promise<unknown>
): Promise<MenuStrings> {
  for (const tried of language === 'en' ? ['en'] : [language, 'en']) {
    try {
      const strings = await read(tried);
      if (isStrings(strings)) return strings;
    } catch (error) {
      console.warn(`Could not read the ${tried} menu strings:`, error);
    }
  }
  return {};
}

export interface ToolbarMenuDrawApi {
  removeAll(): Promise<void>;
  create(entry: chrome.contextMenus.CreateProperties): Promise<void>;
}

// Replaces whatever the menu held. Never rejects: an item Chrome refuses is logged and the rest still go in.
export async function drawToolbarMenu(
  api: ToolbarMenuDrawApi,
  strings: MenuStrings,
  canOpenPopup: boolean
): Promise<void> {
  try {
    await api.removeAll();
  } catch (error) {
    console.warn('Could not clear the toolbar menu:', error);
  }
  for (const entry of toolbarMenuEntries(strings, canOpenPopup)) {
    try {
      await api.create(entry);
    } catch (error) {
      console.warn(
        `Could not add ${String(entry.id)} to the toolbar menu:`,
        error
      );
    }
  }
}

// What the items do, named for that; background.ts supplies the chrome calls.
export interface ToolbarMenuApi {
  openFullView(windowId: number): Promise<void>;
  openCompactView(tab: ShortcutTab & { id: number }): Promise<void>;
  showInFullView(windowId: number, show: SettingsShow): Promise<void>;
  showInCompactView(windowId: number, show: SettingsShow): Promise<void>;
  openFeedbackMail(windowId: number): Promise<void>;
  isFullView(tab: ShortcutTab): boolean;
  defaultView(): Promise<DefaultView>;
  canOpenPopup(): boolean;
}

export type SettingsShow = 'settings' | 'help';

export const isSettingsShow = (value: unknown): value is SettingsShow =>
  value === 'settings' || value === 'help';

// Settings and Help open in the view the toolbar icon opens; on the full view, there.
async function showSettings(
  api: ToolbarMenuApi,
  show: SettingsShow,
  tab: ShortcutTab
): Promise<void> {
  const view = await api.defaultView().catch((error: unknown) => {
    console.warn('Could not read the default view:', error);
    return 'compact' as const;
  });
  const inCompact =
    view === 'compact' && api.canOpenPopup() && !api.isFullView(tab);
  await (inCompact
    ? api.showInCompactView(tab.windowId, show)
    : api.showInFullView(tab.windowId, show));
}

// Never rejects: a menu click has no one to report to, so every failure is logged.
export async function routeToolbarMenu(
  api: ToolbarMenuApi,
  id: unknown,
  tab: ShortcutTab | undefined
): Promise<void> {
  if (!isToolbarMenuItem(id) || tab?.id === undefined) return;
  const clicked = { ...tab, id: tab.id };
  try {
    if (id === 'open-full-view') await api.openFullView(tab.windowId);
    else if (id === 'open-compact-view') await api.openCompactView(clicked);
    else if (id === 'share-feedback') await api.openFeedbackMail(tab.windowId);
    else await showSettings(api, id, tab);
  } catch (error) {
    console.warn(`Could not act on the toolbar menu's ${id}:`, error);
  }
}
