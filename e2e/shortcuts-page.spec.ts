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
      await expect(page.getByText('No shortcut matches "zzqx"')).toBeVisible();
      await expect(
        page.getByText('Search looks in task names and the ways to do them.')
      ).toBeVisible();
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

    // The no-match block is drawn on the panel, centred in what the pinned search leaves.
    test('the no-match block centres under the search, inside the panel', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId);
      // KAN-1069. Every painted frame is checked, not a settled one: the end
      // room (KAN-1065) must already be gone in the frame the block first shows.
      await page.evaluate(() => {
        const w = window as unknown as { painted: object[] };
        w.painted = [];
        const measure = () => {
          const pane = document.querySelector<HTMLElement>(
            '[data-panel="settings-details"]'
          )!;
          const search = document.querySelector(
            '[data-shortcuts-search]'
          )!.parentElement!;
          const block = document.querySelector('[data-no-match]')!;
          const kids = [...block.children].map((c) =>
            c.getBoundingClientRect()
          );
          const top = Math.min(...kids.map((r) => r.top));
          const bottom = Math.max(...kids.map((r) => r.bottom));
          const above = top - search.getBoundingClientRect().bottom;
          const below =
            pane.getBoundingClientRect().bottom -
            parseFloat(getComputedStyle(pane).borderBottomWidth) -
            bottom;
          return {
            scrolls: pane.scrollHeight > pane.clientHeight,
            height: bottom - top,
            above,
            below,
            framed: getComputedStyle(block).borderTopWidth,
          };
        };
        // A message posted from a frame callback runs after that frame paints.
        // Only frames that began with the block count: one that arrived after
        // the callback has not been painted yet.
        let drawnAtFrame = false;
        const afterPaint = new MessageChannel();
        afterPaint.port1.onmessage = () => {
          if (drawnAtFrame) w.painted.push(measure());
        };
        const frame = () => {
          drawnAtFrame = !!document.querySelector('[data-no-match]');
          afterPaint.port2.postMessage(0);
          requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      });
      // Focus first and let its own layout settle, so only the typing is measured.
      await field(page).focus();
      await page.evaluate(async () => {
        for (let i = 0; i < 10; i++)
          await new Promise((r) => requestAnimationFrame(r));
      });
      await field(page).fill('zzqx');
      await expect(page.getByText('No shortcut matches "zzqx"')).toBeVisible();
      type Read = {
        scrolls: boolean;
        height: number;
        above: number;
        below: number;
        framed: string;
      };
      const painted = () =>
        page.evaluate(() => (window as unknown as { painted: Read[] }).painted);
      await expect
        .poll(async () => (await painted()).length)
        .toBeGreaterThan(5);
      const frames = await painted();
      for (const m of frames) {
        expect(m.scrolls).toBe(false);
        expect(Math.abs(m.above - m.below)).toBeLessThanOrEqual(1);
      }
      const read = frames[frames.length - 1];
      // PREMISE: the block is drawn, and clear of the search.
      expect(read.height).toBeGreaterThan(100);
      expect(read.above).toBeGreaterThan(0);
      // No frame of its own: the pane is already the panel.
      expect(read.framed).toBe('0px');
    });
  });
}

// KAN-1066 D11. Fixes from the mock comparison: tag before the way, 22px caps here, Quick access unchanged.
test.describe('mock fit (popup at 16px)', () => {
  const open = async (
    context: BrowserContext,
    extensionId: string
  ): Promise<Page> => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, 'index.html', POPUP);
    await page.locator('[aria-label="Settings"]').click();
    await page.locator('button[aria-label="Shortcuts & gestures"]').click();
    await expect(field(page)).toBeVisible();
    return page;
  };

  test('a view tag comes before the way text', async ({
    context,
    extensionId,
  }) => {
    const page = await open(context, extensionId);
    const tag = page.getByText('Full view', { exact: true }).first();
    await expect(tag).toBeVisible();
    // The tag is its line's first child, so the way text follows it.
    expect(
      await tag.evaluate((el) => el === el.parentElement?.firstElementChild)
    ).toBe(true);
    expect(await tag.evaluate((el) => el.previousSibling === null)).toBe(true);
  });

  test('the keycaps on this page are 22px tall', async ({
    context,
    extensionId,
  }) => {
    const page = await open(context, extensionId);
    const heights = await page
      .locator('[data-settings-section] kbd')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    expect(heights.length).toBeGreaterThan(0);
    expect(new Set(heights)).toEqual(new Set([22]));
  });

  test('Quick access keycaps stay 26px tall', async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    await context.addInitScript(() => {
      const c = Reflect.get(globalThis, 'chrome');
      const commands = c && Reflect.get(c, 'commands');
      if (commands) {
        Reflect.set(commands, 'getAll', () =>
          Promise.resolve([{ name: '_execute_action', shortcut: '⌥⇧K' }])
        );
      }
    });
    const page = await openPage(context, extensionId, 'index.html', POPUP);
    await page.locator('[aria-label="Settings"]').click();
    await page.locator('button[aria-label="Quick access"]').click();
    const caps = page.getByTestId('shortcut-list').locator('kbd');
    await expect(caps.last()).toHaveText('K');
    const heights = await caps.evaluateAll((els) =>
      els.map((e) => e.getBoundingClientRect().height)
    );
    expect(new Set(heights)).toEqual(new Set([26]));
  });
});
