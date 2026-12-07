import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';

// KAN-1054. A dialog takes no pointer until its rise lands (KAN-654), and
// Chrome re-tests hover only after a layout, not when pointer-events turns
// back on. A pointer already resting where a button lands must still light it.

const WELCOME = 'Tab Keeper Manage tabs now. Keep them for later.';

async function openWelcome(
  context: BrowserContext,
  extensionId: string,
  rate = 1
) {
  const page = await context.newPage();
  await page.setViewportSize({ width: 790, height: 550 });
  // Slowed so the pointer is surely in place before the dialog lands.
  const cdp = await context.newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate', { playbackRate: rate });
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  const dialog = page.getByRole('dialog', { name: WELCOME });
  const button = dialog.getByRole('button', {
    name: 'Get started',
    exact: true,
  });
  return { page, dialog, button };
}

const landed = (page: Page) =>
  page.evaluate(() => {
    const d = document.querySelector('dialog[open]');
    return (
      d !== null && d.getAnimations().every((a) => a.playState === 'finished')
    );
  });

test.describe('hover after a rise (KAN-1054)', () => {
  test.use({ freshProfile: true });

  test('a pointer resting where Get started lands lights it once the welcome lands', async ({
    context,
    extensionId,
  }) => {
    // Where the button lands, from a first welcome left to land.
    const first = await openWelcome(context, extensionId);
    await expect.poll(() => landed(first.page)).toBe(true);
    const box = (await first.button.boundingBox())!;
    await first.page.close();

    const { page, dialog, button } = await openWelcome(
      context,
      extensionId,
      0.1
    );
    await expect(dialog).toBeVisible();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    // Still rising, so the move found no button: the test is of the land, not the move.
    expect(await landed(page)).toBe(false);
    expect(await button.evaluate((el) => el.matches(':hover'))).toBe(false);

    await expect.poll(() => landed(page), { timeout: 10_000 }).toBe(true);
    // No pointer move from here on.
    await expect
      .poll(() => button.evaluate((el) => el.matches(':hover')), {
        timeout: 1000,
      })
      .toBe(true);
  });

  test('a pointer resting beside Get started leaves it unlit once the welcome lands', async ({
    context,
    extensionId,
  }) => {
    const first = await openWelcome(context, extensionId);
    await expect.poll(() => landed(first.page)).toBe(true);
    const box = (await first.button.boundingBox())!;
    await first.page.close();

    const { page, dialog, button } = await openWelcome(
      context,
      extensionId,
      0.1
    );
    await expect(dialog).toBeVisible();
    // 24px left of the button, still on the dialog.
    await page.mouse.move(box.x - 24, box.y + box.height / 2);
    await expect.poll(() => landed(page), { timeout: 10_000 }).toBe(true);
    // The recheck has had time to run (it lights the button within ~110ms above).
    await page.waitForTimeout(500);
    expect(await button.evaluate((el) => el.matches(':hover'))).toBe(false);
    expect(await dialog.evaluate((el) => el.matches(':hover'))).toBe(true);
  });
});
