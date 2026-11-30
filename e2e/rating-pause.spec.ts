import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { openPopup, storedSettings } from './fixtures/onboarding';

// KAN-1045 on the real build: Rate Tab Keeper and No thanks pause the rating
// card for six months instead of ending it, and someone who rated or said
// never before pauses existed is asked again, with No thanks.

const DAY = 24 * 60 * 60 * 1000;

const card = (page: Page) => page.getByTestId('review-card');
const noThanks = (page: Page) =>
  card(page).getByRole('button', { name: 'No thanks', exact: true });

// A restore on another page noted an ask a minute ago: the next open shows it, if the gate allows.
const withWaitingAsk = (context: BrowserContext, settings: object) =>
  seedSettings(context, {
    isAutoSync: false,
    reviewAskPausedAt: '',
    pendingReviewAsk: {
      moment: { kind: 'restored' },
      at: Date.now() - 60_000,
    },
    ...settings,
  });

// Long enough for the open's own ask and its settle, many times over.
const settleLong = (page: Page) => page.waitForTimeout(2000);

test.beforeEach(async ({ context }) => {
  await seedSessions(context, buildContainer([]));
});

test('someone who rated before pauses existed is asked again, and offered No thanks', async ({
  context,
  extensionId,
}) => {
  await withWaitingAsk(context, { isUserRatedAndReviewed: true });

  const page = await openPopup(context, extensionId);

  await expect(card(page)).toBeVisible();
  await expect(noThanks(page)).toBeVisible();
});

test('so is someone who pressed the old Never ask again', async ({
  context,
  extensionId,
}) => {
  await withWaitingAsk(context, { isNeverAskAgainToRate: true });

  const page = await openPopup(context, extensionId);

  await expect(noThanks(page)).toBeVisible();
});

test('No thanks closes the card and keeps it away', async ({
  context,
  extensionId,
}) => {
  await withWaitingAsk(context, { isUserRatedAndReviewed: true });
  const page = await openPopup(context, extensionId);
  const before = Date.now();

  await noThanks(page).click();

  await expect(card(page)).toHaveCount(0);
  const pausedAt = (await storedSettings(page)).reviewAskPausedAt;
  expect(typeof pausedAt === 'number' && pausedAt >= before).toBe(true);

  // A new moment a few days on: still inside the six months.
  await page.evaluate((gap) => {
    const s = JSON.parse(localStorage.getItem('settingsData') ?? '{}');
    s.lastReviewRequestTime = Date.now() - gap;
    s.pendingReviewAsk = { moment: { kind: 'restored' }, at: Date.now() };
    localStorage.setItem('settingsData', JSON.stringify(s));
  }, 3 * DAY);
  await page.reload();
  await settleLong(page);
  await expect(card(page)).toHaveCount(0);
});

test('six months after a pause, the card comes back', async ({
  context,
  extensionId,
}) => {
  await withWaitingAsk(context, {
    isUserRatedAndReviewed: true,
    reviewAskPausedAt: Date.now() - 184 * DAY,
  });

  const page = await openPopup(context, extensionId);

  await expect(card(page)).toBeVisible();
  await expect(noThanks(page)).toBeVisible();
});

test('CONTROL: five months after a pause, it does not', async ({
  context,
  extensionId,
}) => {
  await withWaitingAsk(context, {
    isUserRatedAndReviewed: true,
    reviewAskPausedAt: Date.now() - 150 * DAY,
  });

  const page = await openPopup(context, extensionId);
  await settleLong(page);

  await expect(card(page)).toHaveCount(0);
});
