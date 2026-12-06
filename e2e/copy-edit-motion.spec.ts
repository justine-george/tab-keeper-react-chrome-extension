import type { Page } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import {
  between,
  samples,
  startSampling,
  topOf,
} from './fixtures/glideSamples';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-1057 (his pick A). In Edit copied links a removed row leaves as the main
// list's delete draws it: it fades where it stood while the rows below glide
// up over it. Undo and Redo play it back and forth, from the keyboard too; a
// press from the keyboard is instant.

const tab = (tabId: string, title: string, url: string, group?: string) => ({
  tabId,
  favicon: '',
  title,
  url,
  ...(group ? { chromeGroupId: group } : {}),
});
const win = (
  windowId: string,
  title: string,
  tabs: ReturnType<typeof tab>[],
  groups: { groupId: string; title: string; color: 'orange' }[] = []
) => ({
  windowId,
  windowHeight: 1080,
  windowWidth: 1920,
  windowOffsetTop: 0,
  windowOffsetLeft: 0,
  tabCount: tabs.length,
  title,
  tabs,
  chromeTabGroups: groups,
});

const SAVED = buildSession({
  tabGroupId: 'S1',
  title: 'Kyoto trip',
  windowCount: 2,
  tabCount: 5,
  isSelected: true,
  windows: [
    win(
      'w1',
      'Hotels',
      [
        tab('t1', 'Ryokan near Gion', 'https://ryokan.example/gion'),
        tab('t2', 'Kyoto bus pass', 'https://bus.example/pass'),
        tab('t3', 'Best ramen in Kyoto', 'https://ramen.example/kyoto', 'g1'),
      ],
      [{ groupId: 'g1', title: 'Food', color: 'orange' }]
    ),
    win('w2', 'Day trips', [
      tab('t4', 'Nara deer park', 'https://nara.example/'),
      tab('t5', 'Arashiyama bamboo grove', 'https://arashiyama.example/'),
    ]),
  ],
});

const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Edit copied links' });
// A link's line in the list, by its title, as a selector the samples read each frame.
const row = (title: string) =>
  `[data-copy-edit-row]:has(input[value="${title}"])`;
const remove = (page: Page, title: string) =>
  dialog(page).getByRole('button', { name: `Remove ${title}` });

async function openEditor(page: Page, extensionId: string) {
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(page.getByText('Ryokan near Gion').first()).toBeVisible();
  await sessionHeaderMenu(page).click();
  await page.getByRole('menuitem', { name: 'Copy all links' }).click();
  await page
    .locator('[data-toast]:not([aria-hidden])')
    .getByRole('button', { name: 'Edit' })
    .click();
  await expect(dialog(page)).toBeVisible();
  // The dialog takes no pointer while it rises.
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running')
  );
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await seedSessions(context, {
    ...buildContainer([SAVED]),
    selectedTabGroupId: 'S1',
  });
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
});

test('× fades the link where it stood as the rows below glide up; Undo glides them down and fades it back', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  const below = dialog(page).locator(row('Best ramen in Kyoto'));
  const from = await topOf(below);

  await startSampling(page, { next: row('Best ramen in Kyoto') });
  await remove(page, 'Kyoto bus pass').click();
  const out = await samples(page);
  const to = await topOf(below);
  expect(from - to).toBeGreaterThan(20);
  expect(between(out.next, from, to).length).toBeGreaterThanOrEqual(3);
  expect(Math.max(...out.copies)).toBe(1);
  await expect(page.locator('[data-leaving-row]')).toHaveCount(0);

  await startSampling(page, {
    next: row('Best ramen in Kyoto'),
    'back:op': row('Kyoto bus pass'),
  });
  await dialog(page).getByRole('button', { name: 'Undo' }).click();
  const back = await samples(page);
  expect(await topOf(below)).toBeCloseTo(from, 0);
  expect(between(back.next, to, from).length).toBeGreaterThanOrEqual(3);
  expect(
    back['back:op'].filter((op) => op > 0.05 && op < 0.95).length
  ).toBeGreaterThanOrEqual(2);
});

test("a group's only link takes its heading with it, and the window below glides rather than being drawn anew", async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  // A mark only this element carries: a heading drawn anew would lose it.
  await dialog(page)
    .locator('[data-copy-edit-row]', { hasText: 'Day trips' })
    .evaluate((el) => el.setAttribute('data-probe', 'w2'));
  const heading = dialog(page).locator('[data-probe="w2"]');
  const from = await topOf(heading);

  await startSampling(page, {
    w2: '[data-probe="w2"]',
    'w2:op': '[data-probe="w2"]',
  });
  await remove(page, 'Best ramen in Kyoto').click();
  const s = await samples(page);
  const to = await topOf(heading);

  await expect(dialog(page).getByText('Food')).toHaveCount(0);
  expect(from - to).toBeGreaterThan(40);
  expect(between(s.w2, from, to).length).toBeGreaterThanOrEqual(3);
  expect(s.w2.some(Number.isNaN)).toBe(false);
  expect(Math.min(...s['w2:op'])).toBe(1);
  // The group's heading and its link each leave a fading copy.
  expect(Math.max(...s.copies)).toBe(2);
});

test('× from the keyboard is instant; ⌘Z still glides the link back', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  const below = dialog(page).locator(row('Best ramen in Kyoto'));
  const from = await topOf(below);

  await remove(page, 'Kyoto bus pass').focus();
  await startSampling(page, { next: row('Best ramen in Kyoto') });
  await page.keyboard.press('Enter');
  const out = await samples(page);
  const to = await topOf(below);
  expect(from - to).toBeGreaterThan(20);
  expect(between(out.next, from, to)).toEqual([]);
  expect(Math.max(...out.copies)).toBe(0);

  await startSampling(page, { next: row('Best ramen in Kyoto') });
  await page.keyboard.press('ControlOrMeta+z');
  const back = await samples(page);
  expect(await topOf(below)).toBeCloseTo(from, 0);
  expect(between(back.next, to, from).length).toBeGreaterThanOrEqual(3);
});

test('Add a note glides the list down for the note', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  const first = dialog(page).locator(row('Ryokan near Gion'));
  const from = await topOf(first);

  await startSampling(page, { first: row('Ryokan near Gion') });
  await dialog(page).getByRole('button', { name: 'Add a note' }).click();
  const s = await samples(page);
  const to = await topOf(first);
  expect(to - from).toBeGreaterThan(20);
  expect(between(s.first, from, to).length).toBeGreaterThanOrEqual(3);
});

// KAN-1084. The layout is a view, not an edit: a switch redraws the list at once and leaves Undo as it was.
test('a layout switch redraws the list at once and is no Undo step', async ({
  context,
  extensionId,
}) => {
  const page = await context.newPage();
  await openEditor(page, extensionId);
  const first = dialog(page).locator(row('Ryokan near Gion'));
  const undoButton = dialog(page).getByRole('button', { name: 'Undo' });
  const withHeadings = await topOf(first);

  await startSampling(page, { first: row('Ryokan near Gion') });
  await dialog(page)
    .getByRole('button', { name: 'Links only', exact: true })
    .click();
  const s = await samples(page);
  const linksOnly = await topOf(first);
  expect(withHeadings - linksOnly).toBeGreaterThan(40);
  expect(between(s.first, linksOnly, withHeadings)).toEqual([]);
  expect(Math.max(...s.copies)).toBe(0);
  await expect(undoButton).toHaveAttribute('aria-disabled', 'true');
});
