import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, buildSession, seedSessions } from './fixtures/seed';

// KAN-917. While a session is renamed in the header, its row in the list shows
// the name as it would be saved. The save itself still happens once, on
// commit: one undo step takes the whole rename back.

const tab = (title: string) => ({
  tabId: title,
  favicon: '',
  title,
  url: `https://${title.toLowerCase().replace(/\W+/g, '-')}.test/`,
});

async function open(context: BrowserContext, extensionId: string) {
  await seedSessions(
    context,
    buildContainer([
      buildSession({
        tabGroupId: 'live',
        title: 'Live notes',
        isSelected: true,
        tabCount: 2,
        windowCount: 1,
        windows: [
          {
            windowId: 'w1',
            windowHeight: 900,
            windowWidth: 1400,
            windowOffsetTop: 0,
            windowOffsetLeft: 0,
            tabCount: 2,
            title: 'Window 1',
            tabs: [tab('Kyoto map'), tab('Train times')],
          },
        ],
      }),
      buildSession({
        tabGroupId: 'groc',
        title: 'Groceries',
        tabCount: 1,
        windowCount: 1,
        windows: [
          {
            windowId: 'w2',
            windowHeight: 900,
            windowWidth: 1400,
            windowOffsetTop: 0,
            windowOffsetLeft: 0,
            tabCount: 1,
            title: 'Window 1',
            tabs: [tab('Market')],
          },
        ],
      }),
    ])
  );
  const page = await context.newPage();
  await page.setViewportSize({ width: 790, height: 550 });
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await page
    .getByRole('button', { name: 'Rename session: Live notes' })
    .click();
  return page;
}

const field = (page: Page) => page.locator('[data-panel="session-card"] input');
const row = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true });

test('the row follows the typing, and Enter saves it as one undo step', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  await field(page).press('End');
  await field(page).pressSequentially(' for Friday');
  await expect(row(page, 'Live notes for Friday')).toBeVisible();
  await expect(row(page, 'Groceries')).toBeVisible();

  await field(page).press('Enter');
  await expect(row(page, 'Live notes for Friday')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(row(page, 'Live notes')).toBeVisible();
  await expect(row(page, 'Live notes for Friday')).toHaveCount(0);
});

test('Esc puts the row back to the saved name', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  await field(page).press('End');
  await field(page).pressSequentially(' for Friday');
  await expect(row(page, 'Live notes for Friday')).toBeVisible();
  await field(page).press('Escape');
  await expect(row(page, 'Live notes')).toBeVisible();
  await expect(row(page, 'Live notes for Friday')).toHaveCount(0);
});

test('with the field cleared, the row keeps the saved name', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  await field(page).fill('');
  await expect(row(page, 'Live notes')).toBeVisible();
});

// KAN-1098. The row being renamed shows a pencil right after its name until the rename ends.
const pencil = (page: Page, name: string) =>
  row(page, name).locator('[data-renaming-pencil]');

async function titleAndPencil(page: Page, name: string) {
  return row(page, name).evaluate((button) => {
    const mark = button.querySelector<HTMLElement>('[data-renaming-pencil]')!;
    const line = mark.parentElement!;
    const label = line.firstElementChild!;
    const text = [label, ...label.querySelectorAll<HTMLElement>('*')].find(
      (el) => el.children.length === 0
    ) as HTMLElement;
    const range = document.createRange();
    range.selectNodeContents(text);
    const ink = range.getBoundingClientRect();
    const box = text.getBoundingClientRect();
    const m = mark.getBoundingClientRect();
    const b = button.getBoundingClientRect();
    return {
      inkRight: Math.min(ink.right, box.right),
      textMid: box.top + box.height / 2,
      cut: text.scrollWidth > text.clientWidth,
      mark: { left: m.left, right: m.right, mid: m.top + m.height / 2 },
      buttonRight: b.right,
    };
  });
}

test('the renamed row shows a pencil after its name, and only that row (KAN-1098)', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  await expect(pencil(page, 'Live notes')).toHaveCSS('opacity', '1');
  await expect(
    row(page, 'Groceries').locator('[data-renaming-pencil]')
  ).toHaveCount(0);
  const at = await titleAndPencil(page, 'Live notes');
  expect(at.mark.left).toBeGreaterThan(at.inkRight);
  expect(at.mark.left - at.inkRight).toBeLessThanOrEqual(8);
  expect(Math.abs(at.mark.mid - at.textMid)).toBeLessThanOrEqual(1);

  // It follows the typing, and leaves when the rename is saved.
  await field(page).press('End');
  await field(page).pressSequentially(' for Friday');
  await expect(pencil(page, 'Live notes for Friday')).toHaveCount(1);
  await field(page).press('Enter');
  await expect(pencil(page, 'Live notes for Friday')).toHaveCount(0);
});

test('a long name ends in an ellipsis and the pencil stays whole inside the row (KAN-1098)', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  const long =
    'Notes for the whole Kyoto trip, every train and temple and dinner';
  await field(page).fill(long);
  await expect(pencil(page, long)).toHaveCSS('opacity', '1');
  const at = await titleAndPencil(page, long);
  // PREMISE: the name is long enough to be cut.
  expect(at.cut).toBe(true);
  expect(at.mark.right).toBeLessThanOrEqual(at.buttonRight);
  expect(at.mark.left).toBeGreaterThanOrEqual(at.inkRight);
});

test('a click away ends the rename and the pencil fades out (KAN-1098)', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId);
  await expect(pencil(page, 'Live notes')).toHaveCSS('opacity', '1');
  await row(page, 'Groceries').click();
  await expect(
    row(page, 'Live notes').locator('[data-renaming-pencil="out"]')
  ).toHaveCount(1);
  await expect(pencil(page, 'Live notes')).toHaveCount(0);
});
