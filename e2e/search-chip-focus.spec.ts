import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { openPage, FULL, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1097. With the caret in a search field, / types a slash, so the field's / chip fades out; it comes back when the caret leaves.

const chip = (page: Page) => page.locator('[data-pane-layer="search-chip"]');
const savedField = (page: Page) =>
  page.getByRole('textbox', { name: 'Search saved tabs' });
const openField = (page: Page) =>
  page.getByRole('textbox', { name: 'Search open tabs' });

async function fullView(page: Page): Promise<void> {
  await expect(savedField(page)).toBeVisible();
  await expect(chip(page)).toHaveCount(1);
}

test('the saved search chip fades while the caret is in its field, and returns on blur', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  await fullView(page);
  const savedChip = page.locator(
    '[data-saved-search] [data-pane-layer="search-chip"]'
  );
  await expect(savedChip).toHaveCSS('opacity', '1');

  await savedField(page).click();
  await expect(savedChip).toHaveCSS('opacity', '0');

  // Focus elsewhere in the same row: / still jumps to the field, so the chip shows.
  await page.getByRole('button', { name: 'Sort sessions' }).focus();
  await expect(savedChip).toHaveCSS('opacity', '1');

  await page.keyboard.press('/');
  await expect(savedField(page)).toBeFocused();
  await expect(savedChip).toHaveCSS('opacity', '0');

  // Typing swaps the chip for the clear button, as before; emptying the field keeps it faded.
  await page.keyboard.type('a');
  await expect(chip(page)).toHaveCount(0);
  await page.keyboard.press('Backspace');
  await expect(savedChip).toHaveCSS('opacity', '0');

  await page.keyboard.press('Escape');
  await expect(savedField(page)).not.toBeFocused();
  await expect(savedChip).toHaveCSS('opacity', '1');
});

test('the open tabs search chip fades while the caret is in its field, and returns on blur', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  await fullView(page);
  const openChip = page.locator(
    '[data-open-now-search] [data-pane-layer="search-chip"]'
  );

  await openField(page).click();
  await expect(openChip).toHaveCount(1);
  await expect(openChip).toHaveCSS('opacity', '0');

  await page.keyboard.press('Tab');
  await expect(openField(page)).not.toBeFocused();
  await expect(openChip).toHaveCSS('opacity', '1');
});
