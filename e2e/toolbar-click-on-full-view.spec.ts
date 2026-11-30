import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { seedSettings } from './fixtures/seed';
import { FULL, FULL_VIEW_PATH, openPage } from './fixtures/onboarding';
import { standIn } from './fixtures/standInPages';
import {
  defaultViewFull,
  fullViewTabs,
  popupContexts,
} from './fixtures/shortcuts';

// KAN-1043. The toolbar icon clicked on the full view does what Default view's other view is:
// Compact → ⤡ Open compact view, Full → ← Back to your tab, each with its KAN-578 card the first time.

const BACK_CARD = 'Going back closes this tab. Pin it to keep it open.';
const COMPACT_CARD =
  'Opening compact view closes this tab. Pin it to keep it open.';
const UNANSWERED = { isClosesThisTabCardAnswered: false };

const outsideCards = ':not([role="dialog"] *)';
const chip = (page: Page) =>
  page
    .locator('[data-open-now-header]')
    .getByRole('button', { name: 'Back to your tab', exact: true });
const compactButton = (page: Page) =>
  page
    .getByRole('button', { name: 'Open compact view', exact: true })
    .and(page.locator(outsideCards));
const card = (page: Page) => page.getByRole('dialog');

// The click as Chrome hands it to action.onClicked: the tab in front of the last-focused window.
const clickToolbar = (worker: Worker) =>
  worker.evaluate(async () => {
    const click: unknown = Reflect.get(globalThis, 'tabKeeperToolbarClick');
    if (typeof click !== 'function') throw new Error('no toolbar hook');
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    if (tab === undefined) throw new Error('no tab in front');
    await click(tab);
  });

const activeTabId = (worker: Worker) =>
  worker.evaluate(async () => {
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    return tab?.id ?? -1;
  });

// The popup Chrome would show for a click on the tab: its own, else the global one.
const popupOn = (worker: Worker, tabId: number) =>
  worker.evaluate((id) => chrome.action.getPopup({ tabId: id }), tabId);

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
  const fullView = await activeTabId(worker);
  // PREMISE: the full view took its tab's click, so Chrome sends it to the worker.
  await expect.poll(() => popupOn(worker, fullView)).toBe('');
  return { page, from, fullView };
}

// The card is drawn by the control's own ClosesThisTab, under it.
async function expectCardOn(page: Page, control: Locator, text: string) {
  await expect(card(page)).toContainText(text);
  const anchored = await card(page).evaluate(
    (el, target) => el.parentElement?.contains(target) ?? false,
    await control.elementHandle()
  );
  expect(anchored).toBe(true);
}

test.describe('the full view takes its own click', () => {
  test('and takes it again after a reload, which clears it', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page, fullView } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    // CONTROL: every other tab keeps the compact view's popup.
    expect(
      await serviceWorker.evaluate(() => chrome.action.getPopup({}))
    ).toMatch(/\/index\.html$/);

    await page.reload();

    await expect.poll(() => popupOn(serviceWorker, fullView)).toBe('');
  });

  test('a tab that leaves the full view gives the click back', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const { page, fullView } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );

    await page.goto(standIn('Elsewhere'));

    await expect
      .poll(() => popupOn(serviceWorker, fullView))
      .toMatch(/\/index\.html$/);
  });
});

test.describe('Default view Compact: the click is ⤡', () => {
  test('first time: the compact view card points at Open compact view', async ({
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
    await expect(compactButton(page)).toBeVisible();

    await clickToolbar(serviceWorker);

    await expectCardOn(page, compactButton(page), COMPACT_CARD);
    expect(await activeTabId(serviceWorker)).not.toBe(from);
    expect(await popupContexts(serviceWorker)).toBe(0);
  });

  test('answered: the full view closes, back on the tab, and the popup opens there', async ({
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

    await clickToolbar(serviceWorker);

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => page.isClosed()).toBe(true);
    await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  });

  // The full view stays in front, so the popup opens over a tab whose own popup is ''.
  test('pinned, alone in its window: the popup opens over it, and it takes its click back', async ({
    context,
    serviceWorker,
  }) => {
    await seedSettings(context, {});
    const opened = context.waitForEvent('page', (p) =>
      p.url().includes('view=tab')
    );
    const fullView = await serviceWorker.evaluate(async (path) => {
      const win = await chrome.windows.create({
        url: chrome.runtime.getURL(path),
        focused: true,
      });
      const tab = win?.tabs?.[0];
      if (tab?.id === undefined) throw new Error('no window');
      await chrome.tabs.update(tab.id, { pinned: true });
      return tab.id;
    }, FULL_VIEW_PATH);
    const page = await opened;
    await expect(compactButton(page)).toBeVisible();
    await expect.poll(() => popupOn(serviceWorker, fullView)).toBe('');
    expect(await activeTabId(serviceWorker)).toBe(fullView);

    await clickToolbar(serviceWorker);

    await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
    expect(await fullViewTabs(serviceWorker)).toEqual([
      { id: fullView, active: true, pinned: true },
    ]);
    await expect.poll(() => popupOn(serviceWorker, fullView)).toBe('');
  });
});

test.describe('Default view Full: the click is ← Back to your tab', () => {
  test('first time: the card points at the chip', async ({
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
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await clickToolbar(serviceWorker);

    await expectCardOn(page, chip(page), BACK_CARD);
    expect(await activeTabId(serviceWorker)).not.toBe(from);
  });

  test('answered: back on the tab, the full view closes, and no popup', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await defaultViewFull(context, serviceWorker);
    const { page, from } = await fullViewFrom(
      context,
      serviceWorker,
      extensionId
    );
    await expect(chip(page)).not.toHaveAttribute('aria-disabled');

    await clickToolbar(serviceWorker);

    await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
    await expect.poll(() => page.isClosed()).toBe(true);
    expect(await popupContexts(serviceWorker)).toBe(0);
  });
});

test('Default view changed on the open full view: the next click follows it', async ({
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
  await page.locator('[aria-label="Settings"]').first().click();
  await page.locator('button[aria-label="Quick access"]').click();
  await page
    .getByRole('group', { name: 'Default view', exact: true })
    .getByRole('button', { name: 'Full view', exact: true })
    .click();
  await expect
    .poll(() => serviceWorker.evaluate(() => chrome.action.getPopup({})))
    .toBe('');

  await clickToolbar(serviceWorker);

  // Full: back, not the compact view.
  await expect.poll(() => activeTabId(serviceWorker)).toBe(from);
  await expect.poll(() => page.isClosed()).toBe(true);
  expect(await popupContexts(serviceWorker)).toBe(0);
});
