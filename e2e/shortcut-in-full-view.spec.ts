import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { savedWindow, session } from './fixtures/savedWindows';
import { FULL, FULL_VIEW_PATH, POPUP, openPage } from './fixtures/onboarding';
import { standIn } from './fixtures/standInPages';
import {
  defaultViewFull,
  fullViewTabs,
  popupContexts,
  pressCommand,
} from './fixtures/shortcuts';

// KAN-1025. ⌥⇧F and ⌥⇧C with the full view in front press its own control (picks 1-B, 2-A), so the
// KAN-578 card shows on it; unanswered unless a test says so.

const BACK_CARD = 'Going back closes this tab. Pin it to keep it open.';
const COMPACT_CARD =
  'Opening compact view closes this tab. Pin it to keep it open.';
const UNANSWERED = { isClosesThisTabCardAnswered: false };
// Currently open folds only beside an unfolded saved session (selectIsOpenNowFolded).
const OPEN_NOW_FOLDED = {
  foldOpenNowInTabView: true,
  foldSavedSessionInTabView: false,
};
const seedOneSession = (context: BrowserContext) =>
  seedSessions(
    context,
    buildContainer([session('S1', 'Trip', [savedWindow('w1', '', 2)])])
  );

const outsideCards = ':not([role="dialog"] *)';
const chip = (page: Page) =>
  page
    .locator('[data-open-now-header]')
    .getByRole('button', { name: 'Back to your tab', exact: true });
const headerBack = (page: Page) =>
  page
    .getByRole('button', { name: 'Back to your tab', exact: true })
    .and(page.locator(`:not([data-open-now-header] *)${outsideCards}`));
const compactButton = (page: Page) =>
  page
    .getByRole('button', { name: 'Open compact view', exact: true })
    .and(page.locator(outsideCards));
const card = (page: Page) => page.getByRole('dialog');

// A page to come back to, made active, then the full view opened in front of it.
async function fullViewFrom(
  context: BrowserContext,
  worker: Worker,
  extensionId: string
) {
  const from = await worker.evaluate(async (url) => {
    const tab = await chrome.tabs.create({ url, active: true });
    return tab.id ?? -1;
  }, standIn('Quarterly plan'));
  await expect
    .poll(() =>
      worker.evaluate((id) => chrome.tabs.get(id).then((t) => t.status), from)
    )
    .toBe('complete');
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  return { page, from };
}

const activeTabId = (worker: Worker) =>
  worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    return tab?.id ?? -1;
  });

// The card is drawn by the control's own ClosesThisTab, under it.
async function expectCardOn(page: Page, control: Locator, text: string) {
  await expect(card(page)).toContainText(text);
  const anchored = await card(page).evaluate(
    (el, target) => el.parentElement?.contains(target) ?? false,
    await control.elementHandle()
  );
  expect(anchored).toBe(true);
  const [c, t] = [await card(page).boundingBox(), await control.boundingBox()];
  if (c === null || t === null) throw new Error('no box');
  expect(c.x < t.x + t.width && t.x < c.x + c.width).toBe(true);
}

test.describe('⌥⇧F from the full view', () => {
  test('Compact: the card points at the chip; Go back goes back and closes the full view', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, UNANSWERED);
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await pressCommand(serviceWorker, 'open-full-view');

    await expectCardOn(page, chip(page), BACK_CARD);
    expect(await activeTabId(serviceWorker)).not.toBe(from);
    await card(page)
      .getByRole('button', { name: 'Go back', exact: true })
      .click();
    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => page.isClosed()).toBe(true);
  });

  test('Compact, Currently open folded: the card points at Open compact view', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, { ...UNANSWERED, ...OPEN_NOW_FOLDED });
    await seedOneSession(context);
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    await expect(compactButton(page)).toBeVisible();
    // PREMISE: folded, the chip is not drawn.
    await expect(chip(page)).toHaveCount(0);

    await pressCommand(serviceWorker, 'open-full-view');

    await expectCardOn(page, compactButton(page), BACK_CARD);
  });

  test('Full, Currently open folded: the card points at the header ←', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await defaultViewFull(context, serviceWorker, {
      ...UNANSWERED,
      ...OPEN_NOW_FOLDED,
    });
    await seedOneSession(context);
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    await expect(headerBack(page)).toBeEnabled();
    await expect(chip(page)).toHaveCount(0);

    await pressCommand(serviceWorker, 'open-full-view');

    await expectCardOn(page, headerBack(page), BACK_CARD);
  });

  test('answered: no card, straight back', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await pressCommand(serviceWorker, 'open-full-view');

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => page.isClosed()).toBe(true);
  });

  // Review Focus 4.
  test('pinned: no card; back to the tab, and the full view stays', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, UNANSWERED);
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await serviceWorker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({
        active: true,
        lastFocusedWindow: true,
      });
      if (tab?.id === undefined) throw new Error('no full view');
      await chrome.tabs.update(tab.id, { pinned: true });
    });
    // The page's Back plan re-reads 50ms after a tab event; reloaded, its first read sees the pin.
    await page.reload();
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await pressCommand(serviceWorker, 'open-full-view');

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect(card(page)).toHaveCount(0);
    expect(page.isClosed()).toBe(false);
    expect(await fullViewTabs(serviceWorker)).toHaveLength(1);
  });
});

test.describe('⌥⇧C from the full view', () => {
  test('Compact: the compact view card points at Open compact view', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, UNANSWERED);
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    await expect(compactButton(page)).toBeVisible();

    await pressCommand(serviceWorker, 'open-compact-view');

    await expectCardOn(page, compactButton(page), COMPACT_CARD);
  });

  test('Full: the compact view card points at the header ←', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await defaultViewFull(context, serviceWorker, UNANSWERED);
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    await expect(headerBack(page)).toBeEnabled();

    await pressCommand(serviceWorker, 'open-compact-view');

    await expectCardOn(page, headerBack(page), COMPACT_CARD);
  });

  test('answered: back to the tab, and the popup opens there', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await expect(compactButton(page)).toBeVisible();
    expect(await popupContexts(serviceWorker)).toBe(0);

    await pressCommand(serviceWorker, 'open-compact-view');

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  });
});

// The key as Chrome has it bound, not a literal: headless Linux and mac name it differently.
const fullViewKey = (worker: Worker) =>
  worker.evaluate(
    async () =>
      (await chrome.commands.getAll()).find((c) => c.name === 'open-full-view')
        ?.shortcut ?? ''
  );

test.describe('tooltips name their key', () => {
  test("the chip's tooltip", async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    const key = await fullViewKey(serviceWorker);
    // PREMISE: Chrome bound the suggested key.
    expect(key).not.toBe('');
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await chip(page).hover();

    await expect(page.locator('[data-tooltip-chip]')).toHaveText(
      `Back to your tab (${key})`
    );
  });

  // Demo follow-up (pick C): ⌥⇧K closes an open compact view, ⌥⇧F goes on to the full view.
  for (const view of ['compact', 'full'] as const)
    test(`Default view ${view}: the compact view's ⤢ tooltip`, async ({
      context,
      extensionId,
      serviceWorker,
    }) => {
      if (view === 'full') await defaultViewFull(context, serviceWorker);
      else await seedSettings(context, {});
      const page = await openPage(context, extensionId, 'index.html', POPUP);
      const key = await fullViewKey(serviceWorker);
      expect(key).not.toBe('');

      await page.locator('[aria-label="Open full view"]').first().hover();

      await expect(page.locator('[data-tooltip-chip]')).toHaveText(
        `Open full view (${key})`
      );
    });

  test("Full: the header ←'s tooltip", async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await defaultViewFull(context, serviceWorker);
    const { page } = await fullViewFrom(context, serviceWorker, extensionId);
    const key = await fullViewKey(serviceWorker);
    expect(key).not.toBe('');
    await expect(headerBack(page)).toBeEnabled();

    await headerBack(page).hover();

    await expect(page.locator('[data-tooltip-chip]')).toHaveText(
      `Back to your tab (${key})`
    );
  });
});

// Final review: Settings draws none of the controls, and setup covers them.
test.describe('away from the controls', () => {
  const openSettings = async (page: Page) => {
    await page.locator('[aria-label="Settings"]').first().click();
    await expect(page.getByTestId('shortcut-list')).toHaveCount(0);
    await page.locator('button[aria-label="Quick access"]').click();
    await expect(page.getByTestId('shortcut-list')).toBeVisible();
  };

  test('Compact, on Settings: ⌥⇧F goes home and the card points at the chip', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, UNANSWERED);
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await openSettings(page);
    // PREMISE: Settings draws no chip.
    await expect(chip(page)).toHaveCount(0);

    await pressCommand(serviceWorker, 'open-full-view');

    await expectCardOn(page, chip(page), BACK_CARD);
    expect(await activeTabId(serviceWorker)).not.toBe(from);
  });

  test('Full, on Settings: ⌥⇧F goes home and the card points at the chip', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await defaultViewFull(context, serviceWorker, UNANSWERED);
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await openSettings(page);
    await expect(chip(page)).toHaveCount(0);

    await pressCommand(serviceWorker, 'open-full-view');

    await expectCardOn(page, chip(page), BACK_CARD);
    expect(await activeTabId(serviceWorker)).not.toBe(from);
  });

  test('answered, on Settings: ⌥⇧F goes straight back', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await openSettings(page);

    await pressCommand(serviceWorker, 'open-full-view');

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => page.isClosed()).toBe(true);
  });

  test('under setup: ⌥⇧F does nothing, and leaves no card behind', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, { ...UNANSWERED, setupState: 'pending' });
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    const setup = page.getByRole('dialog', {
      name: 'Make Tab Keeper yours',
      exact: true,
    });
    await expect(setup).toBeVisible();
    // PREMISE: the chip is drawn under the modal.
    await expect(chip(page)).toHaveCount(1);

    await pressCommand(serviceWorker, 'open-full-view');
    // Held: a press that acted would have switched or carded by now.
    await new Promise((resolve) => setTimeout(resolve, 500));

    expect(await activeTabId(serviceWorker)).not.toBe(from);
    expect(page.isClosed()).toBe(false);
    // Checked under setup: a click to close it would dismiss a stray card, a keyboard Done would not.
    await expect(page.locator('[data-ask-card]')).toHaveCount(0);
    await setup.getByText('Skip setup', { exact: true }).click();
    await expect(setup).toHaveCount(0);
    await expect(page.locator('[data-ask-card]')).toHaveCount(0);
  });
});
