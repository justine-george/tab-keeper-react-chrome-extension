import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { openPage, POPUP, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1079 (his pick A). A pill, the Ways for switch or "+N more ways" moves
// the list: what stayed glides, what left fades out where it stood, what
// arrived fades in. From the keyboard or under Reduce motion, nothing moves.

interface Call {
  key: string | null;
  // A leaving copy, drawn in the motion layer.
  copy: boolean;
  props: string[];
  // The pane's scroll range when the call was made.
  scrollHeight: number;
}

async function open(
  context: BrowserContext,
  extensionId: string,
  path: string,
  size: { width: number; height: number }
): Promise<Page> {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { theme: 'Chalk' });
  const page = await openPage(context, extensionId, path, size);
  await page.locator('[aria-label="Settings"]').first().click();
  await page.locator('button[aria-label="Shortcuts & gestures"]').click();
  await expect(page.locator('li[data-item]').first()).toBeVisible();
  // Every animate() call from here on, with what it animated.
  await page.evaluate(() => {
    const calls: Call[] = [];
    (window as unknown as { calls: Call[] }).calls = calls;
    const pane = document.querySelector('[data-panel="settings-details"]')!;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const frames = Array.isArray(keyframes) ? keyframes : [];
      calls.push({
        key: this.getAttribute('data-motion-key'),
        copy:
          this.parentElement?.hasAttribute('data-task-motion-layer') ?? false,
        props: Object.keys(frames[0] ?? {}),
        scrollHeight: pane.scrollHeight,
      });
      return animate.call(this, keyframes, options);
    };
  });
  return page;
}

const calls = (page: Page) =>
  page.evaluate(() => (window as unknown as { calls: Call[] }).calls);

const pill = (page: Page, name: string) =>
  page.locator('[data-shortcuts-pills] button', {
    hasText: new RegExp(`^${name}$`),
  });

test('full view, a pill by pointer: the kept task glides up, the rest fade out as copies, and the scroll range never stretches', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, FULL_VIEW_PATH, {
    width: 1300,
    height: 860,
  });
  await pill(page, 'Save').click();
  const log = await calls(page);
  const glides = log.filter((c) => c.props.includes('transform'));
  expect(glides.map((c) => c.key)).toContain('h:Save');
  expect(glides.every((c) => c.key?.includes('Save'))).toBe(true);
  const copies = log.filter((c) => c.copy);
  // PREMISE: Open's heading and items left.
  expect(copies.length).toBeGreaterThan(5);
  expect(copies.every((c) => c.props.join() === 'opacity')).toBe(true);
  const landed = await page
    .locator('[data-panel="settings-details"]')
    .evaluate((p) => p.scrollHeight);
  expect(Math.max(...copies.map((c) => c.scrollHeight))).toBe(landed);
  // The copies go when their fade ends, and the list lets go of its clip.
  await expect(page.locator('[data-task-motion-layer]')).toHaveCount(0);
  await expect
    .poll(() =>
      page.locator('[data-task-list]').evaluate((l) => l.style.overflow)
    )
    .toBe('');

  // Back to All: Save glides down, the other tasks fade in.
  await page.evaluate(() => {
    (window as unknown as { calls: Call[] }).calls.length = 0;
  });
  await pill(page, 'All').click();
  const back = await calls(page);
  expect(
    back.filter((c) => c.props.includes('transform')).map((c) => c.key)
  ).toContain('h:Save');
  expect(
    back.filter((c) => c.props.includes('opacity') && !c.copy).map((c) => c.key)
  ).toContain('h:Open');
});

test('a pill from the keyboard changes the list at once', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, FULL_VIEW_PATH, {
    width: 1300,
    height: 860,
  });
  await pill(page, 'Save').focus();
  await page.keyboard.press('Enter');
  await expect(pill(page, 'Save')).toHaveAttribute('aria-pressed', 'true');
  expect(await calls(page)).toEqual([]);
});

test('under Reduce motion, a pill changes the list at once', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, FULL_VIEW_PATH, {
    width: 1300,
    height: 860,
  });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await pill(page, 'Save').click();
  await expect(pill(page, 'Save')).toHaveAttribute('aria-pressed', 'true');
  expect((await calls(page)).filter((c) => c.key !== null || c.copy)).toEqual(
    []
  );
});

test('pressing the pill already on, then searching, moves nothing', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await pill(page, 'All').click();
  await page
    .getByRole('textbox', { name: 'Search shortcuts and gestures' })
    .fill('tab');
  await expect(page.locator('h2', { hasText: 'Save' })).toBeVisible();
  expect((await calls(page)).filter((c) => c.key !== null || c.copy)).toEqual(
    []
  );
});

test('popup, the Ways for switch: what full view adds fades in, the rest glides, and the item you read stays still', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  // Read from "Start a new session", above the item full view adds.
  await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(
      '[data-panel="settings-details"]'
    )!;
    const li = document.querySelector(
      'li[data-item="Move and copy/Start a new session"]'
    )!;
    const bar = document.querySelector('[data-shortcuts-bar]')!;
    const h2 = document.querySelector('[data-settings-section] h2')!;
    pane.scrollTop +=
      li.getBoundingClientRect().top -
      bar.getBoundingClientRect().bottom -
      h2.getBoundingClientRect().height;
  });
  await page
    .getByRole('group', { name: 'Ways for' })
    .getByRole('button', { name: 'Full view', exact: true })
    .click();
  const log = await calls(page);
  expect(
    log.filter((c) => c.props.join() === 'opacity' && !c.copy).map((c) => c.key)
  ).toContain('i:Move and copy/Move open tabs between windows');
  const glides = log
    .filter((c) => c.props.includes('transform'))
    .map((c) => c.key);
  expect(glides).toContain('i:Move and copy/Cancel a drag');
  expect(glides).not.toContain('i:Move and copy/Start a new session');
});

test('popup, +N more ways: the ways fade in and the items below glide; Show fewer fades them out', async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await page
    .getByRole('button', { name: /more ways/ })
    .first()
    .click();
  const opened = await calls(page);
  expect(
    opened
      .filter((c) => c.props.join() === 'opacity' && !c.copy)
      .every((c) => c.key?.startsWith('w:Open/A saved tab/'))
  ).toBe(true);
  expect(opened.filter((c) => c.props.join() === 'opacity').length).toBe(2);
  expect(
    opened.filter((c) => c.props.includes('transform')).map((c) => c.key)
  ).toContain('i:Open/A saved group');

  await page.evaluate(() => {
    (window as unknown as { calls: Call[] }).calls.length = 0;
  });
  await page.getByRole('button', { name: 'Show fewer' }).click();
  expect((await calls(page)).filter((c) => c.copy)).toHaveLength(2);
});

test("a task's pill pressed again goes back to All, and the list moves as All does", async ({
  context,
  extensionId,
}) => {
  const page = await open(context, extensionId, 'index.html', POPUP);
  await pill(page, 'Save').click();
  await expect(page.locator('h2', { hasText: 'Open' })).toHaveCount(0);
  await page.evaluate(() => {
    (window as unknown as { calls: Call[] }).calls.length = 0;
  });
  await pill(page, 'Save').click();
  await expect(pill(page, 'All')).toHaveAttribute('aria-pressed', 'true');
  await expect(pill(page, 'Save')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('h2', { hasText: 'Open' })).toHaveCount(1);
  const log = await calls(page);
  expect(
    log.filter((c) => c.props.join() === 'opacity' && !c.copy).map((c) => c.key)
  ).toContain('h:Open');
});
