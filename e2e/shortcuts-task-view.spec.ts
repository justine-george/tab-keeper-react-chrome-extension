import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { openPage, POPUP, FULL, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1079. Shortcuts & gestures as a task view: the "Ways for" switch, pills,
// sticky task headings, cards in the full view.

const VIEWS = [
  { name: 'popup', path: 'index.html', size: POPUP },
  { name: 'full view', path: FULL_VIEW_PATH, size: FULL },
];

async function open(
  context: BrowserContext,
  extensionId: string,
  path: string,
  size: { width: number; height: number },
  rootPx = 16
): Promise<Page> {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { theme: 'Chalk' });
  const page = await openPage(context, extensionId, path, size);
  await page.addStyleTag({
    content: `html{font-size:${rootPx}px !important}`,
  });
  await page.locator('[aria-label="Settings"]').first().click();
  await page.locator('button[aria-label="Shortcuts & gestures"]').click();
  await expect(
    page.getByRole('textbox', { name: 'Search shortcuts and gestures' })
  ).toBeVisible();
  await expect(page.locator('li[data-item]').first()).toBeVisible();
  return page;
}

// The item you're reading: the first whose bottom shows below the pinned bar
// and any heading stuck under it. Its key, and its top in the window.
const reading = (page: Page) =>
  page.evaluate(() => {
    const barBottom = document
      .querySelector('[data-shortcuts-bar]')!
      .getBoundingClientRect().bottom;
    const covered = Math.max(
      barBottom,
      ...[...document.querySelectorAll('[data-settings-section] h2')]
        .map((h) => h.getBoundingClientRect())
        .filter((r) => Math.abs(r.top - barBottom) <= 1)
        .map((r) => r.bottom)
    );
    const item = [
      ...document.querySelectorAll<HTMLElement>('li[data-item]'),
    ].find((li) => li.getBoundingClientRect().bottom > covered)!;
    return { key: item.dataset.item!, top: item.getBoundingClientRect().top };
  });

const topOf = (page: Page, key: string) =>
  page
    .locator(`li[data-item="${key}"]`)
    .evaluate((li) => li.getBoundingClientRect().top);

// Scroll until this item's bottom shows 6px below the bar and any stuck heading,
// so it is the one you're reading and the items above it are hidden.
const readFrom = (page: Page, key: string) =>
  page.evaluate(async (key) => {
    const pane = document.querySelector<HTMLElement>(
      '[data-panel="settings-details"]'
    )!;
    const bar = document.querySelector('[data-shortcuts-bar]')!;
    const li = document.querySelector(`li[data-item="${key}"]`)!;
    // Which heading is stuck changes as it scrolls: settle in a few steps.
    for (let i = 0; i < 4; i++) {
      const barBottom = bar.getBoundingClientRect().bottom;
      const covered = Math.max(
        barBottom,
        ...[...document.querySelectorAll('[data-settings-section] h2')]
          .map((h) => h.getBoundingClientRect())
          .filter((r) => Math.abs(r.top - barBottom) <= 1)
          .map((r) => r.bottom)
      );
      pane.scrollTop += li.getBoundingClientRect().bottom - covered - 6;
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, key);

// Until the list's motion (taskMotion) has landed.
const settled = (page: Page) =>
  page.waitForFunction(() =>
    document.getAnimations().every((a) => a.id !== 'task-motion')
  );

const pressView = (page: Page, view: 'Compact view' | 'Full view') =>
  page
    .getByRole('group', { name: 'Ways for' })
    .getByRole('button', { name: view, exact: true })
    .click();

for (const { name, path, size } of VIEWS) {
  test.describe(name, () => {
    test('switching views keeps the item you were reading in place', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId, path, size);
      // In both views, right under a full-view-only item (Move open tabs between windows).
      await readFrom(page, 'Move and copy/Cancel a drag');
      const before = await reading(page);
      // PREMISE: reading the item it scrolled to.
      expect(before.key).toBe('Move and copy/Cancel a drag');
      const other = name === 'popup' ? 'Full view' : 'Compact view';
      await pressView(page, other);
      await settled(page);
      expect(await topOf(page, before.key)).toBeCloseTo(before.top, 0);
    });

    test('an item the other view drops gives its place to the next', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId, path, size);
      if (name === 'popup') {
        await pressView(page, 'Full view');
        await settled(page);
      }
      await readFrom(page, 'Move and copy/Move open tabs between windows');
      const before = await reading(page);
      // PREMISE: reading the full-view-only item.
      expect(before.key).toBe('Move and copy/Move open tabs between windows');
      await pressView(page, 'Compact view');
      await settled(page);
      expect(await topOf(page, 'Move and copy/Cancel a drag')).toBeCloseTo(
        before.top,
        0
      );
    });

    test('a task heading sticks under the pinned bar', async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId, path, size);
      // Mid-way through Move and copy, so its heading has passed the bar.
      await readFrom(page, 'Move and copy/Move into a new window');
      const read = await page.evaluate(() => {
        const bar = document
          .querySelector('[data-shortcuts-bar]')!
          .getBoundingClientRect();
        return [
          ...document.querySelectorAll<HTMLElement>(
            '[data-settings-section] h2'
          ),
        ]
          .filter(
            (h) => Math.abs(h.getBoundingClientRect().top - bar.bottom) <= 1
          )
          .map((h) => h.textContent);
      });
      expect(read).toEqual(['Move and copy']);
    });
  });
}

test('the popup switch to Full view shows a full-view-only item, and Compact view hides it', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  const resize = page.getByText('Resize the panes', { exact: true });
  await expect(resize).toHaveCount(0);
  await pressView(page, 'Full view');
  await expect(resize).toHaveCount(1);
  await pressView(page, 'Compact view');
  await expect(resize).toHaveCount(0);
});

// Cards fill the gaps under shorter ones: none overlap, each starts 10px under
// the card above it in its column, and the order still runs across.
test('full view: cards fill the gaps and keep their order across', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, FULL_VIEW_PATH, FULL);
  const lists = await page.evaluate(() =>
    [...document.querySelectorAll('[data-settings-section] ul')].map((ul) =>
      [...ul.querySelectorAll<HTMLElement>('li[data-item]')].map((li) => {
        const r = li.getBoundingClientRect();
        return { left: r.left, top: r.top, bottom: r.bottom };
      })
    )
  );
  let stacked = 0;
  for (const cards of lists) {
    const columns = [...new Set(cards.map((c) => Math.round(c.left)))];
    // PREMISE: three columns at this width.
    expect(columns.length).toBeLessThanOrEqual(3);
    for (const left of columns) {
      const column = cards
        .filter((c) => Math.round(c.left) === left)
        .sort((a, b) => a.top - b.top);
      for (let i = 1; i < column.length; i++) {
        expect(column[i].top - column[i - 1].bottom).toBeGreaterThanOrEqual(9);
        expect(column[i].top - column[i - 1].bottom).toBeLessThanOrEqual(11);
        stacked++;
      }
    }
    // The first cards run across the top row, in order.
    const first = cards.slice(0, columns.length);
    expect(first.map((c) => Math.round(c.top))).toEqual(
      first.map(() => Math.round(cards[0].top))
    );
    for (let i = 1; i < first.length; i++)
      expect(first[i].left).toBeGreaterThan(first[i - 1].left);
  }
  // PREMISE: some card sits under another, so the gap rule was tested.
  expect(stacked).toBeGreaterThan(5);
});

// The empty bands between ink runs down the left of the pinned bar: search, switch, pills.
async function inkGaps(page: Page): Promise<number[]> {
  await page.mouse.move(2, 2);
  await page.waitForTimeout(300);
  const shot = await page.screenshot();
  return page.evaluate(async (b64) => {
    const field = document
      .querySelector('input[aria-label="Search shortcuts and gestures"]')!
      .getBoundingClientRect();
    const img = new Image();
    img.src = 'data:image/png;base64,' + b64;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const g = canvas.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const dpr = img.width / innerWidth;
    const x0 = Math.round((field.left - 40) * dpr);
    const x1 = Math.round((field.left + 200) * dpr);
    const y0 = Math.round((field.top - 4) * dpr);
    const y1 = Math.round((field.top + 160) * dpr);
    const w = x1 - x0;
    const d = g.getImageData(x0, y0, w, y1 - y0).data;
    const bg = [d[0], d[1], d[2]];
    const runs: [number, number][] = [];
    let start = -1;
    for (let y = 0; y <= y1 - y0; y++) {
      let ink = false;
      for (let x = 0; y < y1 - y0 && x < w; x++) {
        const i = (y * w + x) * 4;
        if (
          Math.abs(d[i] - bg[0]) +
            Math.abs(d[i + 1] - bg[1]) +
            Math.abs(d[i + 2] - bg[2]) >
          40
        ) {
          ink = true;
          break;
        }
      }
      if (ink && start < 0) start = y;
      if (!ink && start >= 0) {
        runs.push([start / dpr, (y - 1) / dpr]);
        start = -1;
      }
    }
    return runs.slice(1, 3).map((r, i) => r[0] - runs[i][1]);
  }, shot.toString('base64'));
}

for (const rootPx of [16, 20]) {
  for (const { name, path, size } of VIEWS) {
    test(`${name} at ${rootPx}px: the bar's gaps read even: search, switch, pills`, async ({
      context,
      extensionId,
    }) => {
      const page = await open(context, extensionId, path, size, rootPx);
      const [toSwitch, toPills] = await inkGaps(page);
      // PREMISE: real gaps, not two runs of one word.
      expect(toSwitch).toBeGreaterThan(8);
      expect(Math.abs(toSwitch - toPills)).toBeLessThanOrEqual(1);
    });
  }
}

// The switch has its own row, so the / chip ends the search line: it ends where the
// cards do, as the magnifier starts where they do.
test('full view: the search row spans the cards, / chip to their right edge', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, FULL_VIEW_PATH, FULL);
  const edges = await page.evaluate(() => {
    const rect = (s: string) =>
      document.querySelector(s)!.getBoundingClientRect();
    const cards = [...document.querySelectorAll('li[data-item]')].map((li) =>
      li.getBoundingClientRect()
    );
    const frame = rect('[role="group"][aria-label="Ways for"]');
    const search = rect('[data-shortcuts-search]');
    return {
      glass: rect('[data-shortcuts-search] > span:first-child > *').left,
      chip: rect('[data-pane-layer="search-chip"]').right,
      left: Math.min(...cards.map((c) => c.left)),
      right: Math.max(...cards.map((c) => c.right)),
      switchBelowSearch: frame.top >= search.bottom,
    };
  });
  expect(edges.switchBelowSearch).toBe(true);
  expect(edges.glass).toBeCloseTo(edges.left, 0);
  expect(edges.chip).toBeCloseTo(edges.right, 0);
});

// His pick A: during a search, only the pills with a match show.
const pillNames = (page: Page) =>
  page.locator('[data-shortcuts-pills] button').allTextContents();
const search = (page: Page) =>
  page.getByRole('textbox', { name: 'Search shortcuts and gestures' });
const pillButton = (page: Page, name: string) =>
  page.locator('[data-shortcuts-pills] button', {
    hasText: new RegExp(`^${name}$`),
  });

test('a search shows only All and the pills with a match; clearing it shows them all', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  const every = await pillNames(page);
  // PREMISE: every task has a pill.
  expect(every.length).toBe(10);
  await search(page).fill('rename');
  await expect.poll(() => pillNames(page)).toEqual(['All', 'Rename']);
  await search(page).fill('');
  await expect.poll(() => pillNames(page)).toEqual(every);
});

test('a picked pill with no match falls back to All, and stays there after the search', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await pillButton(page, 'Open').click();
  await search(page).fill('rename');
  await expect(pillButton(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await expect(
    page.getByRole('heading', { name: 'Rename', exact: true })
  ).toBeVisible();
  await expect(page.getByText(/No shortcut matches/)).toHaveCount(0);
  await search(page).fill('');
  await expect(pillButton(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await expect(pillButton(page, 'Open')).toHaveAttribute(
    'aria-pressed',
    'false'
  );
});

test('a pill that keeps its match stays picked through a search', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await pillButton(page, 'Rename').click();
  await search(page).fill('rename');
  await expect(pillButton(page, 'Rename')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
});

test('a switch of view that leaves the picked pill no match falls back to All', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await pressView(page, 'Full view');
  await pillButton(page, 'Move and copy').click();
  // Only the full view's "Move open tabs between windows" says this.
  await search(page).fill('between windows');
  await expect(pillButton(page, 'Move and copy')).toHaveAttribute(
    'aria-pressed',
    'true'
  );
  await pressView(page, 'Compact view');
  await expect(pillButton(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => pillNames(page)).toEqual(['All']);
});
