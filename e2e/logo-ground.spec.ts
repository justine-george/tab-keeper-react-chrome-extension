import { readFileSync } from 'node:fs';

import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-1085. The logo's ground is Chrome's icon's on any theme: before, it was mint at 60% and took on the page,
// so the export page's header logo and its file's footer logo (the icon PNG) were two colours.

test.use({ deviceScaleFactor: 2 });

const ICON = readFileSync('public/icons/icon128.png').toString('base64');
const SESSION = buildSession({ tabGroupId: 'S1', title: 'Kyoto trip' });

// One pixel's rgb from a PNG, decoded in the page.
async function pixelOf(page: Page, png: string, x: number, y: number) {
  return page.evaluate(
    async ({ png, x, y }) => {
      const bytes = Uint8Array.from(atob(png), (c) => c.charCodeAt(0));
      const bmp = await createImageBitmap(new Blob([bytes]));
      const cv = new OffscreenCanvas(bmp.width, bmp.height);
      const cx = cv.getContext('2d');
      if (cx === null) throw new Error('no 2d context');
      cx.drawImage(bmp, 0, 0);
      return Array.from(cx.getImageData(x, y, 1, 1).data.slice(0, 3));
    },
    { png, x, y }
  );
}

// The ground shows in the strip left of the floppy (x < 15.2 of 128); read it halfway down.
async function groundOf(page: Page, selector: string) {
  const mark = page.locator(selector).first();
  const box = await mark.boundingBox();
  if (box === null) throw new Error(`no ${selector}`);
  const png = (await page.screenshot({ clip: box })).toString('base64');
  return pixelOf(
    page,
    png,
    Math.round(box.width * 0.06 * 2),
    Math.round(box.height)
  );
}

for (const theme of ['Chalk', 'Charcoal'] as const) {
  test(`in ${theme}, the popup's and the export page's logos have the icon's ground`, async ({
    context,
    extensionId,
  }) => {
    await seedSettings(context, { theme });
    await seedSessions(context, {
      ...buildContainer([SESSION]),
      selectedTabGroupId: 'S1',
    });
    const page = await context.newPage();
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await expect(page.getByText('Kyoto trip').first()).toBeVisible();

    const icon = await pixelOf(page, ICON, 7, 64);
    expect(icon, 'the premise: the icon ground').toEqual([135, 198, 142]);

    const MARK = 'svg:has([data-mark-part="shutter"])';
    expect(await groundOf(page, MARK)).toEqual(icon);

    const exported = await context.newPage();
    await exported.goto(
      `chrome-extension://${extensionId}/export.html?session=S1`
    );
    await expect(
      exported.getByRole('button', { name: 'Edit', exact: true })
    ).toBeVisible();
    expect(await groundOf(exported, MARK)).toEqual(icon);
  });
}
