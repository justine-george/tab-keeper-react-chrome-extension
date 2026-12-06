import type { Locator, Page } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import { documentLanded } from './fixtures/landed';
import { FULL, FULL_VIEW_PATH, openPage } from './fixtures/onboarding';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { stubToolbarPin } from './fixtures/toolbarPin';

// KAN-1083. Chrome computes a modal dialog's user-select as text whatever body says (KAN-1038), so a double or
// triple click in Setup selected the step's heading, cells and buttons. A modal selects nothing now; a field in one
// still selects its own text.

const selection = (page: Page) =>
  page.evaluate(() => getSelection()?.toString() ?? '');

async function tripleClick(page: Page, target: Locator) {
  await page.evaluate(() => getSelection()?.removeAllRanges());
  await target.click({ clickCount: 3 });
}

test('Setup: a triple click on a heading, a cell or a card selects nothing', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: true });
  await seedSettings(context, { setupState: 'pending' });
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  const setup = page.getByRole('dialog', {
    name: 'Make Tab Keeper yours',
    exact: true,
  });
  await expect(setup).toBeVisible();
  expect(await setup.evaluate((el) => getComputedStyle(el).userSelect)).toBe(
    'none'
  );
  const next = setup.getByRole('button', { name: 'Next', exact: true });

  // Theme step.
  await tripleClick(page, setup.getByRole('heading', { level: 3 }));
  expect(await selection(page)).toBe('');
  await next.click();
  await documentLanded(page);
  // Language step: the picked cell (another would rename the dialog), and the title.
  await tripleClick(page, setup.getByRole('button', { name: 'English' }));
  expect(await selection(page)).toBe('');
  await tripleClick(page, setup.locator('#setup-title'));
  expect(await selection(page)).toBe('');
  await next.click();
  await documentLanded(page);
  // Default view step: a card's caption, and the note under the cards.
  await tripleClick(page, setup.locator('[data-card-caption]').first());
  expect(await selection(page)).toBe('');
  await tripleClick(
    page,
    setup.getByText('You can change this any time in Settings.')
  );
  expect(await selection(page)).toBe('');
});

test('a field in a modal still selects its own text', async ({
  context,
  extensionId,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const tab = (tabId: string, title: string) => ({
    tabId,
    favicon: '',
    title,
    url: `https://${tabId}.example/`,
  });
  await seedSessions(context, {
    ...buildContainer([
      buildSession({
        tabGroupId: 'S1',
        title: 'Kyoto trip',
        windowCount: 1,
        tabCount: 2,
        isSelected: true,
        windows: [
          {
            windowId: 'w1',
            windowHeight: 1080,
            windowWidth: 1920,
            windowOffsetTop: 0,
            windowOffsetLeft: 0,
            tabCount: 2,
            title: 'Hotels',
            tabs: [tab('t1', 'Ryokan near Gion'), tab('t2', 'Kyoto bus pass')],
            chromeTabGroups: [],
          },
        ],
      }),
    ]),
    selectedTabGroupId: 'S1',
  });
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
  await expect(page.getByText('Ryokan near Gion').first()).toBeVisible();
  await sessionHeaderMenu(page).click();
  await page.getByRole('menuitem', { name: 'Copy all links' }).click();
  await page
    .locator('[data-toast]:not([aria-hidden])')
    .getByRole('button', { name: 'Edit' })
    .click();
  const editor = page.getByRole('dialog', { name: 'Edit copied links' });
  await expect(editor).toBeVisible();
  await documentLanded(page);

  const field = editor.locator('input[value="Ryokan near Gion"]');
  await field.dblclick();
  // A field's selection is its own, not the document's.
  expect(
    await field.evaluate((el: HTMLInputElement) =>
      el.value.slice(el.selectionStart ?? 0, el.selectionEnd ?? 0)
    )
  ).not.toBe('');
  // Text beside the fields selects nothing. Off the field first: a focused field reports its own selection.
  await field.evaluate((el: HTMLInputElement) => el.blur());
  await tripleClick(page, editor.getByRole('heading').first());
  expect(await selection(page)).toBe('');
});
