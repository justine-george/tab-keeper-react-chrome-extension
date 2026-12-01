import type { Page } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-1051. Edit on the links-copied toast opens the copied text; Copy reads
// it back, so the paste has the kept links as links and a note as text.
// Read back off the real clipboard by pasting, as the other copy specs do.

const PASTE = process.platform === 'darwin' ? 'Meta+V' : 'Control+V';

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
  tabCount: 4,
  isSelected: true,
  windows: [
    {
      windowId: 'w1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 4,
      title: 'Hotels',
      tabs: [
        tab('t1', 'Ryokan near Gion', 'https://ryokan.example/gion'),
        tab('t2', 'Kyoto bus pass', 'https://bus.example/pass'),
        tab('t3', 'Best ramen in Kyoto', 'https://ramen.example/kyoto'),
        tab('t4', 'Extensions', 'chrome://extensions/'),
      ],
    },
  ],
});

const LINES = [
  'https://ryokan.example/gion | Ryokan near Gion',
  'https://bus.example/pass | Kyoto bus pass',
  'https://ramen.example/kyoto | Best ramen in Kyoto',
  'chrome://extensions/ | Extensions',
];

const readClipboard = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText());

// Copy all links from the session's ⋮, and wait for this copy to land.
async function copyAll(page: Page) {
  await page.evaluate(() => navigator.clipboard.writeText('(not yet)'));
  await sessionHeaderMenu(page).click();
  await page.getByRole('menuitem', { name: 'Copy all links' }).click();
  await expect.poll(() => readClipboard(page)).not.toBe('(not yet)');
}

// Pastes into a rich and a plain box on a page of its own.
async function paste(page: Page) {
  const target = await page.context().newPage();
  await target.goto(
    'data:text/html,<div id="rich" contenteditable="true"></div><textarea id="plain" rows="30" cols="80"></textarea>'
  );
  await target.locator('#rich').click();
  await target.keyboard.press(PASTE);
  const rich = await target.locator('#rich').evaluate((el) => ({
    anchors: [...el.querySelectorAll('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]),
    text: (el as HTMLElement).innerText,
  }));
  await target.locator('#plain').click();
  await target.keyboard.press(PASTE);
  const plain = await target.locator('#plain').inputValue();
  await target.close();
  return { plain, rich };
}

const toasts = (page: Page) => page.locator('[data-toast]:not([aria-hidden])');
const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Edit copied links' });

async function openApp(page: Page, extensionId: string) {
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(page.getByText('Ryokan near Gion').first()).toBeVisible();
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await seedSessions(context, {
    ...buildContainer([SAVED]),
    selectedTabGroupId: 'S1',
  });
});

test('Edit, delete a line, add a note, Copy: the note pastes as text and the kept links as links', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page)).toBeVisible();
  const box = dialog(page).getByRole('textbox');
  await expect(box).toHaveValue(LINES.join('\n'));
  await expect(toasts(page)).toHaveCount(0);

  const edited = [
    "Reading for Friday's review:",
    LINES[0],
    LINES[2],
    LINES[3],
  ].join('\n');
  await box.fill(edited);
  await dialog(page).getByRole('button', { name: 'Copy 3 links' }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(toasts(page).getByText('3 links copied.')).toBeVisible();
  await expect.poll(() => readClipboard(page)).toBe(edited);
  const { plain, rich } = await paste(page);
  expect(plain).toBe(edited);
  expect(rich.anchors).toEqual([
    ['Ryokan near Gion', 'https://ryokan.example/gion'],
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
  ]);
  expect(rich.text).toContain("Reading for Friday's review:");
  expect(rich.text).toContain('Extensions (chrome://extensions/)');
});

test('With headings: an unedited Copy pastes one link per web tab', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  const copied = await readClipboard(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page).getByRole('textbox')).toHaveValue(copied);
  await dialog(page).getByRole('button', { name: 'Copy 4 links' }).click();

  await expect(dialog(page)).toBeHidden();
  const { plain, rich } = await paste(page);
  expect(plain).toBe(copied);
  expect(rich.anchors).toEqual([
    ['Ryokan near Gion', 'https://ryokan.example/gion'],
    ['Kyoto bus pass', 'https://bus.example/pass'],
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
  ]);
  expect(rich.text.startsWith('Kyoto trip')).toBe(true);
});

test('Escape closes the dialog and leaves the other toast up', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await copyAll(page);
  await expect(toasts(page)).toHaveCount(2);
  await toasts(page).last().getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(toasts(page)).toHaveCount(1);

  await page.keyboard.press('Escape');

  await expect(dialog(page)).toBeHidden();
  await expect(toasts(page)).toHaveCount(1);
});

test('Cancel leaves the clipboard as the copy left it', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await dialog(page).getByRole('textbox').fill('Something else');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();

  await expect(dialog(page)).toBeHidden();
  expect(await readClipboard(page)).toBe(LINES.join('\n'));
});
