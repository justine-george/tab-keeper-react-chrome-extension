import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { openPage, POPUP, FULL, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1066. The Shortcuts & gestures page's search: pinned, filters as you type, and / finds it.

const SIZES = [
  { name: 'popup at 16px', path: 'index.html', size: POPUP, rootPx: 16 },
  { name: 'popup at 24px', path: 'index.html', size: POPUP, rootPx: 24 },
  { name: 'full view', path: FULL_VIEW_PATH, size: FULL, rootPx: 16 },
];

const field = (page: Page) =>
  page.getByRole('textbox', { name: 'Search shortcuts and gestures' });

for (const { name, path, size, rootPx } of SIZES) {
  test.describe(name, () => {
    const open = async (
      context: BrowserContext,
      extensionId: string
    ): Promise<Page> => {
      await seedSessions(context, buildContainer());
      await seedSettings(context, {});
      const page = await openPage(context, extensionId, path, size);
      await page.addStyleTag({
        content: `html{font-size:${rootPx}px !important}`,
      });
      await page.locator('[aria-label="Settings"]').click();
      await page.locator('button[aria-label="Shortcuts & gestures"]').click();
      await expect(field(page)).toBeVisible();
      return page;
    };

    test('typing copy leaves the Move and copy task and its matching item', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      await field(page).fill('copy');
      await expect(
        page.getByRole('heading', { name: 'Move and copy' })
      ).toBeVisible();
      await expect(page.getByText('Copy instead of move')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Rename' })).toHaveCount(
        0
      );
    });

    test('/ focuses the field, which shows the / keycap while empty', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      await page.locator('body').click({ position: { x: 1, y: 1 } });
      await page.keyboard.press('/');
      await expect(field(page)).toBeFocused();
      await expect(field(page)).toHaveValue('');
      await expect(
        page.locator('[data-pane-layer="search-chip"]')
      ).toBeVisible();
    });

    test('Esc clears the text, a second Esc leaves the field', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      await field(page).fill('copy');
      await field(page).press('Escape');
      await expect(field(page)).toHaveValue('');
      await expect(field(page)).toBeFocused();
      await field(page).press('Escape');
      await expect(field(page)).not.toBeFocused();
    });

    test('text that matches nothing says so', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      await field(page).fill('zzqx');
      await expect(page.getByText('Nothing matches “zzqx”.')).toBeVisible();
      await expect(page.getByRole('heading')).toHaveCount(0);
    });

    test('leaving for Display and coming back shows an empty field', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      await field(page).fill('copy');
      await page.locator('button[aria-label="Display"]').click();
      await page.locator('button[aria-label="Shortcuts & gestures"]').click();
      await expect(field(page)).toHaveValue('');
    });

    test('scrolled to its end the field stays at the top, with one underline', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      const read = await page.evaluate(async () => {
        const pane = document.querySelector<HTMLElement>(
          '[data-panel="settings-details"]'
        )!;
        const input = document.querySelector<HTMLInputElement>(
          'input[aria-label="Search shortcuts and gestures"]'
        )!;
        const frame = () => new Promise((r) => requestAnimationFrame(r));
        pane.scrollTop = pane.scrollHeight;
        await frame();
        await frame();
        const wrapper = input.closest(
          '[data-shortcuts-search]'
        )!.parentElement!;
        const lines = [wrapper, ...wrapper.querySelectorAll('*')].filter(
          (el) =>
            parseFloat(getComputedStyle(el).borderBottomWidth) > 0 &&
            el.getBoundingClientRect().width >=
              wrapper.getBoundingClientRect().width * 0.9
        ).length;
        return {
          scrolled: pane.scrollTop,
          fromTop:
            input.getBoundingClientRect().top -
            pane.getBoundingClientRect().top,
          height: input.getBoundingClientRect().height,
          lines,
        };
      });
      // PREMISE: the page really scrolled.
      expect(read.scrolled).toBeGreaterThan(200);
      expect(read.fromTop).toBeGreaterThanOrEqual(0);
      expect(read.fromTop).toBeLessThan(read.height);
      expect(read.lines).toBe(1);
    });

    test('the glass box lines up with the section headings', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      const edges = await page.evaluate(() => {
        const row = document.querySelector('[data-shortcuts-search]')!;
        const glass = row.querySelector('span')!.getBoundingClientRect().left;
        const heading = document
          .querySelector('[data-settings-section] h2')!
          .getBoundingClientRect().left;
        return { glass, heading };
      });
      expect(Math.abs(edges.glass - edges.heading)).toBeLessThanOrEqual(1);
    });
  });
}
