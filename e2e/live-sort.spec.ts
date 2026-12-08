import type { Page } from '@playwright/test';

import { grantedTest as test, expect } from './fixtures/grantedExtension';
import { openSaved, savedWindow, session } from './fixtures/savedWindows';

// KAN-1095. The sort sits at the end of the saved search row and holds its
// order on this device. A drag under a sort switches to Your order, and Undo
// puts the sort back.

const DAY = 86_400_000;
const at = (i: number) => Date.UTC(2026, 10, 1) - i * DAY;
// Newest first is Zebra, Mango, Apple: the name order is its reverse.
const SESSIONS = [
  {
    ...session('S1', 'Zebra', [savedWindow('z1', 'Window', 2)]),
    createdAt: at(0),
  },
  {
    ...session('S2', 'Mango', [savedWindow('m1', 'Window', 2)]),
    createdAt: at(1),
  },
  {
    ...session('S3', 'Apple', [savedWindow('a1', 'Window', 2)]),
    createdAt: at(2),
  },
];

const shown = (page: Page) =>
  page
    .locator('[data-pane="sessions"] [data-drag-row-id]')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-drag-row-id')));
const sortButton = (page: Page) =>
  page.getByRole('button', { name: 'Sort sessions', exact: true });
const dot = (page: Page) => page.locator('[data-trigger-mark]');

async function pick(page: Page, order: string): Promise<void> {
  await sortButton(page).click();
  await page.getByRole('menuitemradio', { name: order }).click();
}

async function dragToTop(page: Page, id: string): Promise<void> {
  const row = (rid: string) =>
    page.locator(`[data-pane="sessions"] [data-drag-row-id="${rid}"]`);
  const from = await row(id).boundingBox();
  const top = await page
    .locator('[data-pane="sessions"] [data-drag-row-id]')
    .first()
    .boundingBox();
  if (from === null || top === null) throw new Error('no session rows');
  const x = from.x + 60;
  await page.mouse.move(x, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, from.y + from.height / 2 - 8);
  await page.mouse.move(x, top.y + 4, { steps: 10 });
  await page.mouse.up();
}

test('a sort holds on this device, its button marked and named by it', async ({
  context,
  extensionId,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: SESSIONS,
  });
  // The default: Date edited, unmarked.
  await expect.poll(() => shown(page)).toEqual(['S1', 'S2', 'S3']);
  await expect(sortButton(page)).toHaveAttribute(
    'data-tooltip',
    'Sort: Date edited'
  );
  await expect(dot(page)).toHaveCount(0);

  await pick(page, 'Name');
  await expect.poll(() => shown(page)).toEqual(['S3', 'S2', 'S1']);
  await expect(sortButton(page)).toHaveAttribute('data-tooltip', 'Sort: Name');
  await expect(dot(page)).toHaveCount(1);

  // A fresh open keeps it.
  await page.reload();
  await expect.poll(() => shown(page)).toEqual(['S3', 'S2', 'S1']);
  await expect(sortButton(page)).toHaveAttribute('data-tooltip', 'Sort: Name');
});

test('a drag under Name switches to Your order; Undo puts Name back, Redo the drag', async ({
  context,
  extensionId,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: SESSIONS,
  });
  await pick(page, 'Name');
  await expect.poll(() => shown(page)).toEqual(['S3', 'S2', 'S1']);
  // The rows glide to their places: measure them once there.
  await page.waitForTimeout(600);

  await dragToTop(page, 'S1');
  await expect.poll(() => shown(page)).toEqual(['S1', 'S3', 'S2']);
  await expect(
    page
      .getByRole('status')
      .getByText(
        'Sessions now stay where you drag them. Undo to sort by Name again.'
      )
  ).toBeVisible();
  await expect(sortButton(page)).toHaveAttribute(
    'data-tooltip',
    'Sort: Your order'
  );
  await expect(dot(page)).toHaveCount(0);

  await page.mouse.move(0, 0);
  await page.locator('[role="button"][aria-label="Undo"]').click();
  await expect.poll(() => shown(page)).toEqual(['S3', 'S2', 'S1']);
  await expect(sortButton(page)).toHaveAttribute('data-tooltip', 'Sort: Name');
  await expect(dot(page)).toHaveCount(1);

  await page.locator('[role="button"][aria-label="Redo"]').click();
  await expect.poll(() => shown(page)).toEqual(['S1', 'S3', 'S2']);
  await expect(sortButton(page)).toHaveAttribute(
    'data-tooltip',
    'Sort: Your order'
  );
});

test('a drag inside Your order shows no toast', async ({
  context,
  extensionId,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: SESSIONS,
  });
  await pick(page, 'Your order');
  await dragToTop(page, 'S3');
  await expect.poll(() => shown(page)).toEqual(['S3', 'S1', 'S2']);
  await page.waitForTimeout(400);
  await expect(
    page.getByText('Sessions now stay where you drag them', { exact: false })
  ).toHaveCount(0);
});

// KAN-1102. The button's hover box sits as far from the list frame's right
// edge as from its top.
const insets = (page: Page) =>
  sortButton(page).evaluate((button) => {
    let frame = button.parentElement;
    while (frame && getComputedStyle(frame).borderTopWidth === '0px')
      frame = frame.parentElement;
    if (!frame) throw new Error('no list frame');
    const b = button.getBoundingClientRect();
    const f = frame.getBoundingClientRect();
    return { top: b.top - f.top, right: f.right - b.right };
  });

test('the sort button sits as far from the frame top as from its right', async ({
  context,
  extensionId,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: SESSIONS,
  });
  const gaps = await insets(page);
  expect(Math.abs(gaps.right - gaps.top)).toBeLessThanOrEqual(0.5);
});

// KAN-1103. Beside a scrollbar the rows' end gutter narrows (KAN-721 R6); the
// button keeps its inset. Headless hides scrollbars, so this opts in.
test.describe('with a scrollbar', () => {
  test.use({ showScrollbars: true });
  const MANY = Array.from({ length: 16 }, (_, i) => ({
    ...session(`M${i}`, `Session ${i}`, [savedWindow(`mw${i}`, 'Window', 2)]),
    createdAt: at(i),
  }));
  for (const view of ['popup', 'tab view'] as const)
    test(`${view}: the sort button sits as far from the frame top as from its right`, async ({
      context,
      extensionId,
    }) => {
      const page = await openSaved(context, extensionId, view, {
        sessions: MANY,
        selected: 'M0',
      });
      // CONTROL: the list really shows a bar.
      const bar = await page
        .locator('[data-pane="sessions"]')
        .evaluate((pane) =>
          [pane, ...pane.querySelectorAll('*')].some(
            (e) => e instanceof HTMLElement && e.offsetWidth - e.clientWidth > 2
          )
        );
      expect(bar, 'the saved list must show a scrollbar').toBe(true);
      const gaps = await insets(page);
      expect(Math.abs(gaps.right - gaps.top)).toBeLessThanOrEqual(0.5);
    });
});
