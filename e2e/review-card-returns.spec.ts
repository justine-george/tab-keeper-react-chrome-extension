import type { BrowserContext, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { openFullView, openPopup, storedSettings } from './fixtures/onboarding';
import { saveRowSaveAll } from './fixtures/sessionActions';

// KAN-1047 on the real build: a card nobody answered shows again on the next
// open, up to three showings, and any press on it ends that on every page.
// Every seed passes reviewAskPausedAt: '', since a seeded profile starts as a
// user who said never (fixtures/seed.ts).

const HOUR = 60 * 60 * 1000;
const ASKABLE = { reviewAskPausedAt: '', isAutoSync: false };
const TIME_TITLE = 'Thanks for using Tab Keeper';

const card = (page: Page, title: string) =>
  page.getByRole('complementary', { name: title, exact: true });
const anyCard = (page: Page) => page.getByTestId('review-card');
const record = async (page: Page) =>
  (await storedSettings(page)).unansweredReviewCard;

// The open's own checks and the 300ms settle, many times over.
const settleLong = (page: Page) => page.waitForTimeout(1300);

const TRIP = buildSession({ tabGroupId: 'trip', title: 'Trip planning' });

// A card shown a minute ago on an earlier open, and never answered.
const unanswered = (context: BrowserContext, extra: object = {}) =>
  seedSettings(context, {
    ...ASKABLE,
    unansweredReviewCard: { moment: { kind: 'firstSave' }, showings: 1 },
    lastReviewRequestTime: Date.now() - 60_000,
    ...extra,
  });

test('a reload of the full view with no press shows the card again, with the time words', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openFullView(context, extensionId);
  await saveRowSaveAll(page).click();
  await expect(card(page, 'Your first session is saved')).toBeVisible();

  await page.reload();

  await expect(card(page, TIME_TITLE)).toBeVisible();
  expect(await record(page)).toEqual({
    moment: { kind: 'firstSave' },
    showings: 2,
  });
});

test('three unanswered showings in the popup, then the fourth open shows nothing', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([TRIP]));
  await seedSettings(context, {
    ...ASKABLE,
    extensionInstalledTime: Date.now() - 25 * HOUR,
  });

  for (let showing = 1; showing <= 3; showing++) {
    const page = await openPopup(context, extensionId);
    await expect(card(page, TIME_TITLE)).toBeVisible();
    await expect.poll(() => record(page)).toMatchObject({ showings: showing });
    await page.close();
  }

  const fourth = await openPopup(context, extensionId);
  await settleLong(fourth);
  await expect(anyCard(fourth)).toHaveCount(0);
  // Left stored, and the 2-day gap runs from the third showing.
  expect(await record(fourth)).toEqual({
    moment: { kind: 'time' },
    showings: 3,
  });
  expect(
    Date.now() - Number((await storedSettings(fourth)).lastReviewRequestTime)
  ).toBeLessThan(60_000);
});

test('✕ then reopen: no card', async ({ context, extensionId }) => {
  await seedSessions(context, buildContainer([TRIP]));
  await unanswered(context);
  const page = await openPopup(context, extensionId);
  const shown = card(page, TIME_TITLE);
  await expect(shown).toBeVisible();

  await shown.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(anyCard(page)).toHaveCount(0);
  expect(await record(page)).toBeNull();
  await page.close();

  const next = await openPopup(context, extensionId);
  await settleLong(next);
  await expect(anyCard(next)).toHaveCount(0);
});

test('No thanks then reopen: no card', async ({ context, extensionId }) => {
  await seedSessions(context, buildContainer([TRIP]));
  await unanswered(context, { isSkippedUserReviewOnce: true });
  const page = await openPopup(context, extensionId);
  const shown = card(page, TIME_TITLE);
  await expect(shown).toBeVisible();

  await shown.getByRole('button', { name: 'No thanks', exact: true }).click();
  await expect(anyCard(page)).toHaveCount(0);
  await page.close();

  const next = await openPopup(context, extensionId);
  await settleLong(next);
  await expect(anyCard(next)).toHaveCount(0);
});

test('Rate in the full view closes the popup’s card', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([TRIP]));
  await unanswered(context);
  const popup = await openPopup(context, extensionId);
  await expect(card(popup, TIME_TITLE)).toBeVisible();
  const full = await openFullView(context, extensionId);
  const fullCard = card(full, TIME_TITLE);
  await expect(fullCard).toBeVisible();
  // PREMISE: the card is up on both pages at once.
  await expect(card(popup, TIME_TITLE)).toBeVisible();

  await fullCard
    .getByRole('button', { name: 'Rate Tab Keeper', exact: true })
    .click();

  await expect(anyCard(full)).toHaveCount(0);
  await expect(anyCard(popup)).toHaveCount(0);
  expect(await record(popup)).toBeNull();
});

// KAN-861's update key, seeded in the worker: Chrome cannot be made to report an update here.
const updatedFrom = (worker: Worker, version: string) =>
  worker.evaluate(
    (v) => chrome.storage.local.set({ whatsNewSince: v }),
    version
  );

// KAN-1048. From 2.1.0 the list reaches 2.2.0, whose entry holds the ask; one without is unit-tested (useReviewAskReturning.test.tsx).
test('after a What’s new that told of a default change, the card waits for the next open', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  await seedSessions(context, buildContainer([TRIP]));
  await unanswered(context);
  await updatedFrom(serviceWorker, '2.1.0');
  const page = await openPopup(context, extensionId);
  const whatsNew = page.locator('dialog[data-whats-new]');
  await expect(whatsNew).toBeVisible();
  await settleLong(page);
  await expect(anyCard(page)).toHaveCount(0);

  await whatsNew.getByRole('button', { name: 'Got it' }).click();
  await expect(whatsNew).toHaveCount(0);
  await settleLong(page);
  await expect(anyCard(page)).toHaveCount(0);
  expect(await record(page)).toEqual({
    moment: { kind: 'firstSave' },
    showings: 1,
  });
  await page.close();

  const next = await openPopup(context, extensionId);
  await expect(card(next, TIME_TITLE)).toBeVisible();
  // The returning card, not a new "updated" ask: the count went on.
  expect(await record(next)).toEqual({
    moment: { kind: 'firstSave' },
    showings: 2,
  });
});

test('CONTROL: a reload of the full view with the card answered shows nothing', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([TRIP]));
  await unanswered(context);
  const page = await openFullView(context, extensionId);
  const shown = card(page, TIME_TITLE);
  await expect(shown).toBeVisible();
  await shown.getByRole('button', { name: 'Not now', exact: true }).click();
  await expect(anyCard(page)).toHaveCount(0);

  await page.reload();
  await page.locator('[aria-label="Sort sessions"]').first().waitFor();
  await settleLong(page);
  await expect(anyCard(page)).toHaveCount(0);
});
