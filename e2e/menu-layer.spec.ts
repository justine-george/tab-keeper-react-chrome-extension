import type { Locator, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { saveRowMenu } from './fixtures/menus';
import {
  FULL_RUN,
  cardAt,
  landedAt,
  nextTo,
  openRunFromHelp,
} from './fixtures/run';
import {
  boxOf,
  openSaved,
  savedWindow,
  session,
} from './fixtures/savedWindows';

// A menu is what the user just opened, so it draws over a toast and the tour's dim.

// What takes the pointer at a point: the menu, a toast, the tour's dim, or something else.
const topAt = (page: Page, x: number, y: number): Promise<string> =>
  page.evaluate(
    ([px, py]) => {
      const el = document.elementFromPoint(px, py);
      if (el === null) return 'nothing';
      if (el.closest('[role="menu"]')) return 'menu';
      if (el.closest('[data-toast]')) return 'toast';
      if (el.closest('[data-coach-dim]')) return 'dim';
      return el.tagName;
    },
    [x, y]
  );

const centre = async (loc: Locator) => {
  const b = await boxOf(loc);
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

const SESSIONS = Array.from({ length: 20 }, (_, i) =>
  session(`S${i + 1}`, `Session ${i + 1}`, [
    savedWindow(`w${i + 1}`, 'Notes', 1),
  ])
);

test('a row menu that reaches a toast draws over it, and its items take the pointer', async ({
  context,
  extensionId,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: SESSIONS,
  });
  // The menu opens at the pointer while it fits. Its height, read before any
  // toast (Esc would close one), sets the row point from which it runs down into
  // the toast without being pushed up.
  const menu = page.locator('[role="menu"][data-row-menu]');
  const first = await centre(
    page.locator('[data-pane="sessions"] [data-drag-row-id="S1"]')
  );
  await page.mouse.click(60, first.y, { button: 'right' });
  const height = (await boxOf(menu)).height;
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page
    .locator('[data-pane="sessions"] [data-tour-anchor="save"] button')
    .first()
    .click();
  const toast = page
    .locator('[role="status"] > [data-toast]:not([aria-hidden="true"])')
    .first();
  await expect(toast).toBeVisible();
  const toastBox = await boxOf(toast);
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('no viewport');
  const lowestTop = viewport.height - 16 - height;
  const wantTop = Math.min(
    lowestTop,
    toastBox.y + toastBox.height / 2 - height + 16
  );

  // The save slides the rows down to make room for the new one; read them once still.
  const rowTops = () =>
    page
      .locator('[data-pane="sessions"] [data-drag-row-id]')
      .evaluateAll((rows) => rows.map((r) => r.getBoundingClientRect().top));
  let before = await rowTops();
  await expect
    .poll(async () => {
      const now = await rowTops();
      const still = JSON.stringify(now) === JSON.stringify(before);
      before = now;
      return still;
    })
    .toBe(true);
  const pane = await boxOf(page.locator('[data-pane="sessions"]'));
  let at: { x: number; y: number } | null = null;
  for (const row of await page
    .locator('[data-pane="sessions"] [data-drag-row-id]')
    .all()) {
    const b = await row.boundingBox();
    if (b === null) continue;
    // A row cut off by the pane's bottom edge still takes a right-click on its shown part.
    const shownBottom = Math.min(b.y + b.height, pane.y + pane.height);
    if (shownBottom - b.y < 8) continue;
    const y = Math.max(b.y + 4, Math.min(shownBottom - 4, wantTop));
    if (y + height > toastBox.y + 16 && y <= lowestTop)
      at = { x: toastBox.x + 40, y };
  }
  if (at === null)
    throw new Error('no row point puts the menu across the toast');
  await page.mouse.click(at.x, at.y, { button: 'right' });
  await expect(menu).toBeVisible();
  await expect(toast).toBeVisible();

  // CONTROL: the two really overlap, or this proves nothing.
  const menuBox = await boxOf(menu);
  const overlapTop = Math.max(menuBox.y, toastBox.y);
  const overlapBottom = Math.min(
    menuBox.y + menuBox.height,
    toastBox.y + toastBox.height
  );
  expect(overlapBottom - overlapTop).toBeGreaterThan(16);

  const y = (overlapTop + overlapBottom) / 2;
  const inBoth = Math.max(menuBox.x, toastBox.x) + 20;
  const toastOnly = Math.min(menuBox.x, toastBox.x + toastBox.width) - 10;
  const last = menu.getByRole('menuitem').last();
  const lastAt = await centre(last);
  const read = await Promise.all([
    topAt(page, inBoth, y),
    topAt(page, lastAt.x, lastAt.y),
    // CONTROL: the toast is still up, beside the menu, when the two are read.
    topAt(page, toastOnly, y),
  ]);
  expect(menuBox.x).toBeGreaterThan(toastBox.x + 20);
  expect(read).toEqual(['menu', 'menu', 'toast']);
});

test('in the tour’s save step, the save menu draws over the dim and its save moves the tour on', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, FULL_RUN);
  await nextTo(page, 2);
  await nextTo(page, 3);
  await landedAt(page, 3);

  await saveRowMenu(page).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  const items = menu.getByRole('menuitem');
  await expect(items).not.toHaveCount(0);
  for (const item of await items.all()) {
    const { x, y } = await centre(item);
    await expect.poll(() => topAt(page, x, y)).toBe('menu');
  }

  await menu
    .getByRole('menuitem', { name: 'Save current window as a session' })
    .click();
  await expect(cardAt(page, 4)).toBeVisible();
});
