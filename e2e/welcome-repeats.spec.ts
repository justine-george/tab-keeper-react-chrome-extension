import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures/extension';
import { openPopup } from './fixtures/onboarding';

// KAN-1060 on the real build: the welcome cover plays again 3 s after it rests, until the pointer reaches the card.

test.use({ freshProfile: true });

const welcome = (page: Page) =>
  page.getByRole('dialog', {
    name: 'Tab Keeper Manage tabs now. Keep them for later.',
    exact: true,
  });
// Play again shows only while the cover rests; it hides as a play starts.
const replay = (dialog: Locator) => dialog.locator('[data-hero-frame] button');

test('the cover plays again after a 3 s rest; once the pointer is on the card, it rests for good', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  const dialog = welcome(page);
  await expect(dialog).toBeVisible();
  // The pointer starts at the page's corner, on the backdrop: not the card.
  await expect(replay(dialog)).toHaveAttribute('data-resting', '', {
    timeout: 15000,
  });
  const rested = Date.now();
  await expect(replay(dialog)).not.toHaveAttribute('data-resting', '', {
    timeout: 5000,
  });
  // The rest lasted about 3 s.
  expect(Date.now() - rested).toBeGreaterThan(2500);

  // The pointer on the card: this play finishes, and no other starts.
  const box = await dialog.boundingBox();
  if (box === null) throw new Error('no welcome box');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height - 10);
  await expect(replay(dialog)).toHaveAttribute('data-resting', '', {
    timeout: 6000,
  });
  await page.waitForTimeout(4500);
  await expect(replay(dialog)).toHaveAttribute('data-resting', '');
  expect(
    await page.evaluate(() =>
      document
        .getAnimations()
        .filter(
          (a) =>
            a.effect instanceof KeyframeEffect &&
            a.effect.target instanceof Element &&
            a.effect.target.closest('[data-hero-drawing]') !== null
        )
        .every((a) => a.playState === 'finished')
    )
  ).toBe(true);
});
