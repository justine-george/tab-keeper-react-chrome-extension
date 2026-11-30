import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { openFullView, openPopup, storedSettings } from './fixtures/onboarding';
import { saveRowSaveAll } from './fixtures/sessionActions';

// KAN-1044 on the real build: the first save's toast, and the review card's
// store reviews: a spin that lands, a sideways carousel, and the next showing
// landing on the next review.

const DAY = 24 * 60 * 60 * 1000;
const ASKABLE = { isNeverAskAgainToRate: false, isAutoSync: false };
const FIRST = 'Underrated extension, I tried dozens of them, this is the best.';
const SECOND = 'Thank you for making my life easier!';
const THIRD =
  'Just what i needed to manage my messy open tabs and multiple browsing sessions!';

const reviews = (page: Page) =>
  page.getByRole('group', { name: 'Reviews on the Chrome Web Store' });

// The review drawn in the box: the slide whose left edge is the box's. What a
// person sees, not just what the accessibility tree says.
const drawnReview = (page: Page) =>
  page.evaluate(() => {
    const group = document.querySelector(
      '[aria-label="Reviews on the Chrome Web Store"]'
    );
    const box = group?.querySelector('figure > div')?.getBoundingClientRect();
    if (!group || !box) return null;
    const slide = [...group.querySelectorAll('blockquote')].find(
      (q) => Math.abs(q.getBoundingClientRect().left - box.left) < 1
    );
    return slide?.textContent ?? null;
  });
// The one slide not hidden from screen readers.
const announcedReview = (page: Page) =>
  reviews(page).locator('blockquote:not([aria-hidden="true"])').textContent();

const spins = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => {
        const effect = a.effect as KeyframeEffect | null;
        return (
          effect?.target instanceof Element &&
          effect.target.closest('[data-testid="review-card"]') !== null &&
          String(effect.getTiming().easing).startsWith('linear(')
        );
      })
      .map((a) => a.playState)
  );

const expectLanded = async (page: Page, review: string) => {
  await expect.poll(() => drawnReview(page)).toBe(`“${review}”`);
  expect(await announcedReview(page)).toBe(`“${review}”`);
};

test('the first save: the toast says the tabs can be closed, and the reviews spin in and land on review 1', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openFullView(context, extensionId);

  await saveRowSaveAll(page).click();

  await expect(page.getByRole('status')).toContainText(
    'Saved. You can close these tabs now; Open brings them back.'
  );
  await expect(reviews(page)).toBeVisible();
  // The spin runs: one animation on the card with the spring's linear() curve.
  await expect.poll(() => spins(page)).toEqual(['running']);
  await expect.poll(() => spins(page)).toEqual([]);
  await expectLanded(page, FIRST);
  await expect(
    page.getByText('Featured on the Chrome Web Store')
  ).toBeVisible();
  expect(await storedSettings(page)).toMatchObject({ lastLandedReview: 0 });
});

test('a sideways swipe, a drag and a dot each move it', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openPopup(context, extensionId);
  await saveRowSaveAll(page).click();
  await expectLanded(page, FIRST);

  const box = (await reviews(page).locator('figure').boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width / 2, y);
  await page.mouse.wheel(60, 0);
  await expectLanded(page, SECOND);

  await page.mouse.move(box.x + box.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.25, y, { steps: 8 });
  await page.mouse.up();
  await expectLanded(page, THIRD);

  await page.getByRole('button', { name: 'Review 1 of 8' }).click();
  await expectLanded(page, FIRST);
});

test('a click on the Featured line opens the store’s reviews page and closes the card, but is no rating', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openPopup(context, extensionId);
  await saveRowSaveAll(page).click();
  await expectLanded(page, FIRST);

  const opened = context.waitForEvent('page');
  await page
    .getByRole('button', { name: 'Featured on the Chrome Web Store' })
    .click();

  expect((await opened).url()).toMatch(
    /chromewebstore\.google\.com\/.*\/reviews$/
  );
  await expect(page.getByTestId('review-card')).toHaveCount(0);
  expect(await storedSettings(page)).toMatchObject({
    isUserRatedAndReviewed: false,
    isSkippedUserReviewOnce: true,
  });
});

test('CONTROL: scrolling up or down over it leaves it', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openPopup(context, extensionId);
  await saveRowSaveAll(page).click();
  await expectLanded(page, FIRST);

  const box = (await reviews(page).locator('figure').boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 80);
  await page.waitForTimeout(600);
  await expectLanded(page, FIRST);
});

test('closed, the next showing lands on review 2', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const first = await openPopup(context, extensionId);
  await saveRowSaveAll(first).click();
  await expectLanded(first, FIRST);
  await first.getByRole('button', { name: 'Not now' }).click();
  await expect(reviews(first)).toHaveCount(0);

  // Three days on, a restore noted an ask for the next open.
  await first.evaluate(
    ({ gap }) => {
      const settings = JSON.parse(localStorage.getItem('settingsData') ?? '{}');
      settings.lastReviewRequestTime = Date.now() - gap;
      settings.pendingReviewAsk = {
        moment: { kind: 'restored' },
        at: Date.now(),
      };
      localStorage.setItem('settingsData', JSON.stringify(settings));
    },
    { gap: 3 * DAY }
  );
  await first.close();

  const next = await openPopup(context, extensionId);
  await expect(
    next.getByRole('complementary', { name: 'Your tabs are back' })
  ).toBeVisible();
  await expectLanded(next, SECOND);
  expect(await storedSettings(next)).toMatchObject({ lastLandedReview: 1 });
});

test('Reduce motion: no spin, review 1 at once', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, ASKABLE);
  const page = await openPopup(context, extensionId);
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await saveRowSaveAll(page).click();

  await expect(reviews(page)).toBeVisible();
  expect(await spins(page)).toEqual([]);
  expect(await drawnReview(page)).toBe(`“${FIRST}”`);
});
