import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { saveRowMenu, sessionHeaderMenu } from './fixtures/menus';
import { standIn } from './fixtures/standInPages';
import { sessionIds } from './fixtures/betweenSessions';

// KAN-1093. A right-click on a menu button opens that button's own menu, as a
// press does: not the row's right-click menu around it, and not Chrome's.
// Every menu button in the app is an OverflowMenu; this walks all seven.

const tab = (tabId: string, title: string, chromeGroupId?: string) => ({
  tabId,
  favicon: '',
  title,
  url: `https://${tabId}.example/`,
  ...(chromeGroupId ? { chromeGroupId } : {}),
});

const SAVED = buildSession({
  tabGroupId: 'S1',
  title: 'Kyoto trip',
  windowCount: 1,
  tabCount: 3,
  isSelected: true,
  windows: [
    {
      windowId: 'w1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 3,
      title: 'Hotels',
      tabs: [
        tab('t1', 'Ryokan near Gion'),
        tab('t2', 'Nishiki Market', 'g1'),
        tab('t3', 'Ramen in Kyoto', 'g1'),
      ],
      chromeTabGroups: [{ groupId: 'g1', title: 'Food', color: 'orange' }],
    },
  ],
});

// A second window with a live group, Temples, between two loose tabs.
async function stage(worker: Worker) {
  await worker.evaluate(async (urls) => {
    const win = await chrome.windows.create({ focused: false, url: urls });
    const ids = win!.tabs!.map((t) => t.id!);
    const group = await chrome.tabs.group({
      tabIds: [ids[1], ids[2]],
      createProperties: { windowId: win!.id },
    });
    await chrome.tabGroups.update(group, { title: 'Temples', color: 'red' });
  }, ['Kyoto weather', 'Fushimi Inari', 'Kinkaku-ji', 'Bus pass'].map(standIn));
}

// Every contextmenu, heard on capture before any handler stops it, so a spec can read whether Chrome's menu was suppressed.
async function watchContextMenus(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const seen: MouseEvent[] = [];
    Object.defineProperty(globalThis, '__contextMenus', { value: seen });
    window.addEventListener('contextmenu', (event) => seen.push(event), true);
  });
}

const contextMenusPrevented = (page: Page): Promise<boolean[]> =>
  page.evaluate(() => {
    const seen: unknown = Reflect.get(globalThis, '__contextMenus');
    if (!Array.isArray(seen)) throw new Error('no contextmenu watch here');
    return seen.map((event: unknown) =>
      event instanceof MouseEvent ? event.defaultPrevented : false
    );
  });

const pane = (page: Page, name: string) =>
  page.locator(`[data-pane="${name}"]`);
const MENU_BUTTON = '[aria-haspopup="menu"]';

test.beforeEach(async ({ context, serviceWorker }) => {
  await watchContextMenus(context);
  await stage(serviceWorker);
  await seedSettings(context, { foldSavedSessionInTabView: false });
  await seedSessions(context, {
    ...buildContainer([SAVED]),
    selectedTabGroupId: 'S1',
  });
});

async function openTabView(context: BrowserContext, extensionId: string) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(pane(page, 'open-now').getByText('Temples')).toBeVisible();
  await expect(pane(page, 'detail').getByText('Food')).toBeVisible();
  return page;
}

// Right-clicks the button and reads what opened: its own menu, named as it is and
// hung from its bottom edge; no row menu; Chrome's menu prevented. Then closes it the same way.
async function expectOwnMenu(page: Page, button: Locator) {
  const name = await button.getAttribute('aria-label');
  if (name === null) throw new Error('a menu button with no name');
  await button.click({ button: 'right' });

  const menu = page.getByRole('menu');
  await expect(menu).toHaveCount(1);
  await expect(menu).toHaveAccessibleName(name);
  await expect(page.locator('[data-row-menu]')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  const [b, m] = await Promise.all([button.boundingBox(), menu.boundingBox()]);
  if (b === null || m === null) throw new Error('no box');
  expect(Math.abs(m.y - (b.y + b.height))).toBeLessThanOrEqual(8);
  expect(await contextMenusPrevented(page)).toEqual([true]);

  // A second right-click closes it, as a second press does.
  await button.click({ button: 'right' });
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(page.locator('[data-row-menu]')).toHaveCount(0);
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  expect(await contextMenusPrevented(page)).toEqual([true, true]);
}

const CASES: {
  what: string;
  button: (page: Page) => Promise<Locator>;
}[] = [
  {
    what: 'Sort sessions',
    button: async (page) =>
      page.getByRole('button', { name: 'Sort sessions', exact: true }),
  },
  { what: "the save row's ⋮", button: async (page) => saveRowMenu(page) },
  {
    what: "the session header's ⋮",
    button: async (page) => sessionHeaderMenu(page),
  },
  {
    what: "a saved window's ⋮",
    button: async (page) => {
      const row = pane(page, 'detail').locator('[data-drag-row-id="w1"]');
      await row.locator('[data-window-drag-handle]').hover();
      return row.locator(`[aria-label="More actions"]${MENU_BUTTON}`).first();
    },
  },
  {
    what: "a saved group's ⋮",
    button: async (page) => {
      const band = pane(page, 'detail').locator('[data-band-id="g1"]');
      await band.locator('[data-group-drag-handle]').hover();
      return band.locator(`[aria-label="More actions"]${MENU_BUTTON}`).first();
    },
  },
  {
    what: "a live window's ⋮",
    button: async (page) => {
      const block = pane(page, 'open-now')
        .locator('[data-open-window-id]')
        .nth(1);
      await block.locator('[data-window-row]').first().hover();
      return block.getByRole('button', { name: 'More actions: Window 2' });
    },
  },
  {
    what: "a live group's ⋮",
    button: async (page) => {
      await pane(page, 'open-now').locator('[data-band-id]').first().hover();
      return pane(page, 'open-now').getByRole('button', {
        name: 'More actions: Temples',
      });
    },
  },
];

for (const { what, button } of CASES) {
  test(`right-click on ${what} opens and closes its own menu, as a press does`, async ({
    context,
    extensionId,
  }) => {
    const page = await openTabView(context, extensionId);
    await expectOwnMenu(page, await button(page));
  });
}

// KAN-1094. The save button and its ⋮ are one split button: a right-click on the
// button works the ⋮ menu, and saves nothing.
test('right-click on the save button opens and closes the save row’s ⋮ menu', async ({
  context,
  extensionId,
}) => {
  const page = await openTabView(context, extensionId);
  const saveButton = page.locator('div:has(> input#name)').getByRole('button', {
    name: 'Save all open windows as a session',
    exact: true,
  });
  const dots = saveRowMenu(page);

  await saveButton.click({ button: 'right' });
  const menu = page.getByRole('menu');
  await expect(menu).toHaveCount(1);
  await expect(menu).toHaveAccessibleName('More actions');
  await expect(dots).toHaveAttribute('aria-expanded', 'true');
  await expect(
    menu.getByRole('menuitem', { name: 'Save current window as a session' })
  ).toBeVisible();

  await saveButton.click({ button: 'right' });
  await expect(menu).toHaveCount(0);
  await expect(dots).toHaveAttribute('aria-expanded', 'false');
  expect(await contextMenusPrevented(page)).toEqual([true, true]);
  expect(await sessionIds(page)).toEqual(['S1']);
});

test('Shift+F10 on a focused ⋮ opens its own menu, not the row’s', async ({
  context,
  extensionId,
}) => {
  const page = await openTabView(context, extensionId);
  const row = pane(page, 'detail').locator('[data-drag-row-id="w1"]');
  await row.locator('[data-window-drag-handle]').hover();
  const button = row
    .locator(`[aria-label="More actions"]${MENU_BUTTON}`)
    .first();
  await button.focus();
  await page.keyboard.press('Shift+F10');
  await expect(page.getByRole('menu')).toHaveAccessibleName('More actions');
  await expect(page.locator('[data-row-menu]')).toHaveCount(0);
});

// CONTROL: the row around the ⋮ still opens its own right-click menu.
test('a right-click on the saved window row itself still opens the row’s menu', async ({
  context,
  extensionId,
}) => {
  const page = await openTabView(context, extensionId);
  await pane(page, 'detail')
    .locator('[data-drag-row-id="w1"] [data-window-drag-handle]')
    .click({ button: 'right' });
  await expect(page.locator('[data-row-menu]')).toHaveCount(1);
});
