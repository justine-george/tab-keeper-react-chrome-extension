import type { Page } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-1058 (his pick H2). In Edit copied links, × sits ~400 px from the title
// it removes. Hovering a row fills it, as a row in the main list fills, and ×
// names the row in its tooltip.

const LONG = `https://long.example/${'a'.repeat(2000)}`;
const tab = (tabId: string, title: string, url: string) => ({
  tabId,
  favicon: '',
  title,
  url,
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
        tab('t1', 'Ryokan near Gion', 'https://ryokan.example/gion'),
        tab('t2', 'Kyoto bus pass', 'https://bus.example/pass'),
        // No title: the row is named by its address, which runs long.
        tab('t3', '', LONG),
      ],
      chromeTabGroups: [],
    },
  ],
});

const CHIP = '[data-tooltip-chip]';
const NONE = 'rgba(0, 0, 0, 0)';
const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Edit copied links' });
const row = (page: Page, title: string) =>
  dialog(page).locator(`li:has(input[value="${title}"])`);
const fill = (page: Page, title: string) =>
  row(page, title).evaluate((el) => getComputedStyle(el).backgroundColor);

async function openEditor(page: Page, extensionId: string) {
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(page.getByText('Ryokan near Gion').first()).toBeVisible();
  await sessionHeaderMenu(page).click();
  await page.getByRole('menuitem', { name: 'Copy all links' }).click();
  await page
    .locator('[data-toast]:not([aria-hidden])')
    .getByRole('button', { name: 'Edit' })
    .click();
  await expect(dialog(page)).toBeVisible();
  // The dialog takes no pointer while it rises.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running')
  );
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await seedSessions(context, {
    ...buildContainer([SAVED]),
    selectedTabGroupId: 'S1',
  });
  await seedSettings(context, { foldSavedSessionInTabView: false });
});

test("hovering a link's row fills that row only, and × names it in its tooltip", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  expect(await fill(page, 'Kyoto bus pass')).toBe(NONE);

  await row(page, 'Kyoto bus pass').hover();
  const hovered = await fill(page, 'Kyoto bus pass');
  expect(hovered).not.toBe(NONE);
  expect(await fill(page, 'Ryokan near Gion')).toBe(NONE);

  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .hover();
  await expect(page.locator(CHIP)).toHaveText('Remove Kyoto bus pass');
  // The row stays filled while the pointer is on its ×.
  expect(await fill(page, 'Kyoto bus pass')).toBe(hovered);
});

test("a note's row fills the same way, and its × names the note", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  await dialog(page).getByRole('button', { name: 'Add a note' }).click();
  const note = dialog(page).getByRole('textbox', { name: 'Note' });
  await note.fill('Day 1');

  await row(page, 'Day 1').hover();
  expect(await fill(page, 'Day 1')).not.toBe(NONE);
  await dialog(page).getByRole('button', { name: 'Remove Day 1' }).hover();
  await expect(page.locator(CHIP)).toHaveText('Remove Day 1');
});

test('a row named by a 2,000-character address: × and its tooltip carry its start and end, cut in the middle', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  const remove = dialog(page).getByRole('button', {
    name: /^Remove https:\/\/long\.example\//,
  });
  const name = (await remove.getAttribute('aria-label')) ?? '';
  expect(name.length).toBeLessThan(320);
  expect(name).toContain('…');
  expect(name.endsWith('aaa')).toBe(true);

  await remove.hover();
  await expect(page.locator(CHIP)).toHaveText(name);
  const chip = await page.locator(CHIP).boundingBox();
  expect(chip?.height ?? Infinity).toBeLessThan(300);
});
