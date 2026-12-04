import type { BrowserContext, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { seedSettings } from './fixtures/seed';
import {
  defaultViewFull,
  fullViewTabs,
  openWebTab,
  popupContexts,
} from './fixtures/shortcuts';

// KAN-1026. The toolbar icon's right-click menu, on the built artifact.
// Playwright cannot right-click the toolbar; the worker exposes tabKeeperToolbarMenu, called as Chrome's onClicked is.

type MenuItem =
  | 'open-full-view'
  | 'open-compact-view'
  | 'settings'
  | 'help'
  | 'share-feedback';

// Picks `id` with the last-focused window's active tab, as Chrome passes it.
const pick = (worker: Worker, id: MenuItem) =>
  worker.evaluate(async (item) => {
    const handler: unknown = Reflect.get(globalThis, 'tabKeeperToolbarMenu');
    if (typeof handler !== 'function')
      throw new Error('no tabKeeperToolbarMenu');
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    await handler(item, tab);
  }, id);

// Every create from here on, recorded as it reaches Chrome.
// The menu as Chrome holds it: every create since the last removeAll.
const recordMenu = (worker: Worker) =>
  worker.evaluate(() => {
    const items: { title?: string; type?: string }[] = [];
    Reflect.set(globalThis, '__menuItems', items);
    const create = chrome.contextMenus.create.bind(chrome.contextMenus);
    const removeAll = chrome.contextMenus.removeAll.bind(chrome.contextMenus);
    chrome.contextMenus.create = ((
      props: chrome.contextMenus.CreateProperties,
      done?: () => void
    ) => {
      items.push({ title: props.title, type: props.type });
      return create(props, done);
    }) as typeof chrome.contextMenus.create;
    chrome.contextMenus.removeAll = (() => {
      items.length = 0;
      return removeAll();
    }) as typeof chrome.contextMenus.removeAll;
  });

const menuNow = (worker: Worker) =>
  worker.evaluate(async () => {
    const drawn: unknown = Reflect.get(globalThis, 'tabKeeperToolbarMenuDrawn');
    if (typeof drawn !== 'function')
      throw new Error('no tabKeeperToolbarMenuDrawn');
    await drawn();
    const items = Reflect.get(globalThis, '__menuItems') as {
      title?: string;
      type?: string;
    }[];
    return items.map((m) => m.title ?? m.type);
  });

const setLanguage = (worker: Worker, language: string) =>
  worker.evaluate(
    (lang) => chrome.storage.local.set({ uninstallSurveyLanguage: lang }),
    language
  );

// The popup's text, read from an extension page in the background: Playwright gets no page for the popup.
const popupText = async (context: BrowserContext, worker: Worker) => {
  const url = await worker.evaluate(async () => {
    const reader = chrome.runtime.getURL('manifest.json');
    await chrome.tabs.create({ url: reader, active: false });
    return reader;
  });
  await expect
    .poll(() => context.pages().some((p) => p.url() === url))
    .toBe(true);
  const reader = context.pages().find((p) => p.url() === url)!;
  return () =>
    reader.evaluate(
      () =>
        chrome.extension.getViews({ type: 'popup' })[0]?.document.body
          .innerText ?? ''
    );
};

const fullViewPage = async (context: BrowserContext): Promise<Page> => {
  await expect
    .poll(
      () =>
        context.pages().find((p) => p.url().includes('index.html?view=tab')) !==
        undefined
    )
    .toBe(true);
  const page = context
    .pages()
    .find((p) => p.url().includes('index.html?view=tab'))!;
  await page.waitForLoadState();
  return page;
};

test('the manifest asks for contextMenus, and the worker listens for its clicks', async ({
  serviceWorker,
}) => {
  expect(
    await serviceWorker.evaluate(() => ({
      permission: chrome.runtime
        .getManifest()
        .permissions?.includes('contextMenus'),
      listening: chrome.contextMenus.onClicked.hasListeners(),
    }))
  ).toEqual({ permission: true, listening: true });
});

test('the menu is drawn in Tab Keeper’s language, and again when it changes', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await recordMenu(serviceWorker);

  await setLanguage(serviceWorker, 'de');
  // Draws queue one behind another; the last one is what Chrome shows.
  await expect
    .poll(() => menuNow(serviceWorker))
    .toEqual([
      'Vollansicht öffnen',
      'Kompaktansicht öffnen',
      'separator',
      'Einstellungen',
      'Hilfe',
      'Feedback geben',
    ]);
  await setLanguage(serviceWorker, 'fr');
  await expect
    .poll(() => menuNow(serviceWorker))
    .toEqual([
      'Ouvrir la vue complète',
      'Ouvrir la vue compacte',
      'separator',
      'Paramètres',
      'Aide',
      'Envoyer un commentaire',
    ]);
});

test('Open full view from a web tab opens one full view, in front', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  expect(await fullViewTabs(serviceWorker)).toEqual([]);

  await pick(serviceWorker, 'open-full-view');

  await expect
    .poll(async () => (await fullViewTabs(serviceWorker)).map((t) => t.active))
    .toEqual([true]);
});

test('Open full view from the full view stays there (⌥⇧F would go back)', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  const { tabId } = await openWebTab(serviceWorker);
  await pick(serviceWorker, 'open-full-view');
  await expect
    .poll(async () => (await fullViewTabs(serviceWorker)).length)
    .toBe(1);
  const [fullView] = await fullViewTabs(serviceWorker);

  await pick(serviceWorker, 'open-full-view');

  await expect
    .poll(async () => await fullViewTabs(serviceWorker))
    .toEqual([{ id: fullView!.id, active: true, pinned: false }]);
  expect(
    await serviceWorker.evaluate(
      async (id) => (await chrome.tabs.get(id)).active,
      tabId
    )
  ).toBe(false);
});

test('Open compact view from a web tab opens the popup', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  expect(await popupContexts(serviceWorker)).toBe(0);

  await pick(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
});

test('Default view Full: Open compact view still opens the popup', async ({
  context,
  serviceWorker,
}) => {
  await defaultViewFull(context, serviceWorker);
  await openWebTab(serviceWorker);

  await pick(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  expect(await fullViewTabs(serviceWorker)).toEqual([]);
});

test('Default view Compact: Settings opens the compact view on Settings › Display', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  const text = await popupText(context, serviceWorker);

  await pick(serviceWorker, 'settings');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  await expect.poll(text).toContain('Toolbar icon');
  expect(await fullViewTabs(serviceWorker)).toEqual([]);
  // The icon's own popup is the plain one again.
  expect(
    await serviceWorker.evaluate(() => chrome.action.getPopup({}))
  ).toMatch(/\/index\.html$/);
});

test('Default view Compact: Help opens the compact view on Settings › Tour & setup', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  const text = await popupText(context, serviceWorker);

  await pick(serviceWorker, 'help');

  await expect.poll(text).toContain('Show me around');
  expect(await fullViewTabs(serviceWorker)).toEqual([]);
});

test('Default view Full: Settings opens the full view on Settings › Display', async ({
  context,
  serviceWorker,
}) => {
  await defaultViewFull(context, serviceWorker);
  await openWebTab(serviceWorker);

  await pick(serviceWorker, 'settings');

  const page = await fullViewPage(context);
  await expect(page.getByText('Themes', { exact: true })).toBeVisible();
  // Display's own control, so another category's page can't pass.
  await expect(page.getByText('Toolbar icon', { exact: true })).toBeVisible();
  expect(await popupContexts(serviceWorker)).toBe(0);
  expect(await serviceWorker.evaluate(() => chrome.action.getPopup({}))).toBe(
    ''
  );
});

test('Default view Full: Help opens the full view on Settings › Tour & setup', async ({
  context,
  serviceWorker,
}) => {
  await defaultViewFull(context, serviceWorker);
  await openWebTab(serviceWorker);

  await pick(serviceWorker, 'help');

  const page = await fullViewPage(context);
  await expect(
    page
      .locator('[data-pane="detail"]')
      .getByRole('button', { name: 'Show me around', exact: true })
  ).toBeVisible();
});

test('Default view Compact: Help from the full view opens there, not in the compact view', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  await pick(serviceWorker, 'open-full-view');
  const page = await fullViewPage(context);
  await page.getByRole('button', { name: 'Sort sessions' }).waitFor();

  await pick(serviceWorker, 'help');

  await expect(
    page
      .locator('[data-pane="detail"]')
      .getByRole('button', { name: 'Show me around', exact: true })
  ).toBeVisible();
  expect(await fullViewTabs(serviceWorker)).toHaveLength(1);
  expect(await popupContexts(serviceWorker)).toBe(0);
});

test('Share feedback starts the About page’s email draft, in Tab Keeper’s language', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  // Mail would open for real; the draft's address is what is checked.
  const opened = await serviceWorker.evaluate(async () => {
    await chrome.storage.local.set({ uninstallSurveyLanguage: 'de' });
    const urls: string[] = [];
    Reflect.set(globalThis, '__mailUrls', urls);
    chrome.tabs.create = (async (props: chrome.tabs.CreateProperties) => {
      urls.push(props.url ?? '');
      return { id: -1, windowId: props.windowId ?? -1 } as chrome.tabs.Tab;
    }) as typeof chrome.tabs.create;
    return chrome.runtime.getManifest().version;
  });

  await pick(serviceWorker, 'share-feedback');

  expect(
    await serviceWorker.evaluate(() => Reflect.get(globalThis, '__mailUrls'))
  ).toEqual([
    `mailto:justinegeo96@gmail.com?subject=Feedback: Tab Keeper v${opened} (de)`,
  ]);
});
