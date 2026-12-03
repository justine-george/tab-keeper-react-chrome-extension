// KAN-1064 on the real artifact: in Currently open, a tab, pair, group or window dragged with Option (Mac) or Ctrl
// held onto an open window opens a copy there; the original stays where it was. Live tabs are data: pages in
// windows the worker opens unfocused; the tab view is side by side (1280x800).

import type { Locator, Page, Worker } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import {
  carryTo,
  dataUrl,
  liveRow,
  openLiveWindow,
  strip,
  topOf,
} from './fixtures/liveWindows';
import { elementLanded } from './fixtures/landed';
import { seedSettings } from './fixtures/seed';
import { boxOf } from './fixtures/sessionDrag';

const COPY_KEY = process.platform === 'darwin' ? 'Alt' : 'Control';
const OPEN_NOW = '[data-pane="open-now"]';
const CARD = '[data-carry-card]';
const BADGE = `${CARD} [data-carry-card-badge]`;
const SETTLE = { timeout: 15_000 };

const toasts = (page: Page): Locator =>
  page.locator('[role="status"] > [data-toast]:not([aria-hidden="true"])');

const urls = async (worker: Worker, windowId: number) =>
  (await strip(worker, windowId)).map((t) => t.url);

async function openTabView(page: Page, extensionId: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await page.getByRole('button', { name: 'Sort sessions' }).waitFor();
}

const PHANTOM = `${OPEN_NOW} [data-carry-phantom]`;
// The New window box below the last window, where the phantom rests.
const LAST_BOX = '[data-new-window-target="open-now-last"]';
const HEADER_BOX = '[data-new-window-target="open-now-first"]';

// Presses on a live row with the key already down, moves past the activation distance, and waits until Currently
// open has taken the copy over as its phantom: rows are read for aiming only after that (the phantom's block adds
// room below the last window).
async function pressWithKey(page: Page, row: Locator) {
  const b = await boxOf(row);
  const x = b.x + Math.min(60, b.width / 2);
  const y = b.y + b.height / 2;
  await page.mouse.move(x, y);
  await page.keyboard.down(COPY_KEY);
  await page.mouse.down();
  await page.mouse.move(x, y + 10, { steps: 3 });
  await expect(page.locator(PHANTOM)).toBeAttached();
  await page.mouse.move(x, y + 12, { steps: 2 });
  await expect(page.locator(PHANTOM)).toHaveAttribute('data-drag-held', '');
  // Rested in its own room, below the last window: a landing in a window gives that window room, which moves
  // every row below it, so rows are read for aiming only from here.
  const own = await boxOf(page.locator(LAST_BOX));
  await page.mouse.move(x, own.y + own.height / 2, { steps: 8 });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.getAnimations().filter((a) => a.playState === 'running')
            .length
      )
    )
    .toBe(0);
  await page.waitForTimeout(250);
}

const allTabs = (worker: Worker) =>
  worker.evaluate(async () => (await chrome.tabs.query({})).length);

const windowIds = (worker: Worker) =>
  worker.evaluate(async () =>
    (await chrome.windows.getAll({ windowTypes: ['normal'] })).map(
      (w) => w.id ?? -1
    )
  );

async function makeGroup(
  worker: Worker,
  windowId: number,
  tabIds: number[],
  title: string
) {
  await worker.evaluate(
    async ({ windowId, tabIds, title }) => {
      const groupId = await chrome.tabs.group({
        tabIds: tabIds as [number, ...number[]],
        createProperties: { windowId },
      });
      await chrome.tabGroups.update(groupId, { title, color: 'green' });
    },
    { windowId, tabIds, title }
  );
}

// A window's groups by title, each with its tabs' addresses in order.
const groupsIn = (worker: Worker, windowId: number) =>
  worker.evaluate(async (windowId) => {
    const tabs = (await chrome.tabs.query({ windowId })).sort(
      (a, b) => a.index - b.index
    );
    const groups = await chrome.tabGroups.query({ windowId });
    return groups.map((g) => ({
      title: g.title ?? '',
      color: g.color,
      urls: tabs
        .filter((t) => t.groupId === g.id)
        .map((t) => t.pendingUrl || t.url || ''),
    }));
  }, windowId);

const windowBlock = (page: Page, windowId: number) =>
  page.locator(`${OPEN_NOW} [data-open-window-id="${windowId}"]`);

test.describe('Option/Ctrl copies an open tab between windows (KAN-1064)', () => {
  test('a tab onto another window: opened there too, the original stays, Opened in Window N, one undo closes it', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1', 'a2']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();

    await pressWithKey(page, a1);
    await carryTo(page, await topOf(liveRow(page, target.idOf('b1'))));
    // The original is still drawn in its window, and the card wears the +.
    await expect(a1).toBeVisible();
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('a1'), dataUrl('b1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
      dataUrl('a2'),
    ]);
    await expect(toasts(page)).toContainText('Opened in Window 3.');

    await page.locator(OPEN_NOW).click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('ControlOrMeta+z');
    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('b1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
      dataUrl('a2'),
    ]);
  });

  // Skip duplicates when opening names saved tabs: the key asks for a second one, even in its own window.
  test('with Skip duplicates when opening on, a tab copied into its own window opens a second one', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1', 'a2']);
    await seedSettings(context, { skipTabsAlreadyOpen: true });
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();

    await pressWithKey(page, a1);
    await carryTo(page, await topOf(liveRow(page, source.idOf('a2'))));
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, source.windowId), SETTLE)
      .toEqual([dataUrl('a0'), dataUrl('a1'), dataUrl('a1'), dataUrl('a2')]);
    await expect(toasts(page)).toContainText(/Opened in Window \d+\./);
    await expect(toasts(page)).not.toContainText('already has');
  });

  test('a group onto another window: opened there as a group, the original stays', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'g0', 'g1']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    await makeGroup(
      serviceWorker,
      source.windowId,
      [source.idOf('g0'), source.idOf('g1')],
      'Trip'
    );
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const title = windowBlock(page, source.windowId).getByText('Trip', {
      exact: true,
    });
    await expect(title).toBeVisible();

    await pressWithKey(page, title);
    await carryTo(page, await topOf(liveRow(page, target.idOf('b1'))));
    await expect(title).toBeVisible();
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('g0'), dataUrl('g1'), dataUrl('b1')]);
    expect(await groupsIn(serviceWorker, target.windowId)).toEqual([
      { title: 'Trip', color: 'green', urls: [dataUrl('g0'), dataUrl('g1')] },
    ]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('g0'),
      dataUrl('g1'),
    ]);
    expect(await groupsIn(serviceWorker, source.windowId)).toEqual([
      { title: 'Trip', color: 'green', urls: [dataUrl('g0'), dataUrl('g1')] },
    ]);
  });

  test('a tab on the New window box: a new window with a copy, the original stays', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();
    const before = await windowIds(serviceWorker);

    await pressWithKey(page, a1);
    const box = await boxOf(page.locator(HEADER_BOX));
    await carryTo(page, { x: box.x + 60, y: box.y + box.height / 2 });
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(async () => (await windowIds(serviceWorker)).length, SETTLE)
      .toBe(before.length + 1);
    const made = (await windowIds(serviceWorker)).find(
      (id) => !before.includes(id)
    );
    if (made === undefined) throw new Error('no new window');
    await expect
      .poll(() => urls(serviceWorker, made), SETTLE)
      .toContain(dataUrl('a1'));
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
    ]);
  });

  test('a window onto another window: its tabs opened at that window’s end; let go of the key first and nothing opens', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const targetBlock = windowBlock(page, target.windowId);
    await expect(liveRow(page, target.idOf('b1'))).toBeVisible();
    const handle = windowBlock(page, source.windowId).locator(
      '[data-open-window-drag-handle]'
    );
    const count = await allTabs(serviceWorker);

    // Without the key at the release: the card dims over Currently open, and nothing opens.
    const h = await boxOf(handle);
    await page.mouse.move(h.x + 60, h.y + h.height / 2);
    await page.keyboard.down(COPY_KEY);
    await page.mouse.down();
    await page.mouse.move(h.x + 60, h.y + h.height / 2 + 12, { steps: 3 });
    await expect(page.locator(CARD)).toBeVisible();
    const aim = await topOf(liveRow(page, target.idOf('b1')));
    await carryTo(page, aim);
    await expect(targetBlock).toHaveAttribute('data-landing', '');
    await expect(page.locator(BADGE)).toBeVisible();
    // The source window is still drawn.
    await expect(liveRow(page, source.idOf('a1'))).toBeVisible();
    await page.keyboard.up(COPY_KEY);
    await expect(targetBlock).not.toHaveAttribute('data-landing', '');
    await expect(page.locator(BADGE)).toHaveCount(0);
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(await allTabs(serviceWorker)).toBe(count);

    // With it: copied at the end of the window it is over.
    await page.mouse.move(h.x + 60, h.y + h.height / 2);
    await page.keyboard.down(COPY_KEY);
    await page.mouse.down();
    await page.mouse.move(h.x + 60, h.y + h.height / 2 + 12, { steps: 3 });
    await carryTo(page, aim);
    await expect(targetBlock).toHaveAttribute('data-landing', '');
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('b1'), dataUrl('a0'), dataUrl('a1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
    ]);
    await expect(toasts(page)).toContainText('Opened in Window 3.');
  });

  test('a copy onto a window that closed mid-drag opens nothing anywhere, and the original stays', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();

    await pressWithKey(page, a1);
    await carryTo(page, await topOf(liveRow(page, target.idOf('b1'))));
    await serviceWorker.evaluate(
      (id) => chrome.windows.remove(id),
      target.windowId
    );
    const count = await allTabs(serviceWorker);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect(page.locator(CARD)).toHaveCount(0);
    await page.waitForTimeout(1000);
    expect(await allTabs(serviceWorker)).toBe(count);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
    ]);
  });
});

test.describe('in Currently open the key is read as the drag starts (KAN-1064, as 12-03)', () => {
  test('pressed mid-drag: still a move', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1', 'a2']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();
    const b = await boxOf(a1);
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + b.height / 2 + 10, { steps: 3 });
    await expect(page.locator('[data-drag-held]')).toBeAttached();
    // Read once the held row's room has closed in the preview.
    await page.waitForTimeout(400);
    const aim = await topOf(liveRow(page, target.idOf('b1')));
    await page.keyboard.down(COPY_KEY);
    await carryTo(page, aim);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await expect(page.locator(PHANTOM)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('a1'), dataUrl('b1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a2'),
    ]);
  });

  test('let go of mid-drag: still a copy', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1', 'a2']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();

    await pressWithKey(page, a1);
    await page.keyboard.up(COPY_KEY);
    await carryTo(page, await topOf(liveRow(page, target.idOf('b1'))));
    await expect(a1).toBeVisible();
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('a1'), dataUrl('b1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
      dataUrl('a2'),
    ]);
  });
});

test.describe('where Currently open is a drawer, or searched (KAN-1064)', () => {
  test('in the drawer: a tab onto another window is copied, the original stays', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1']);
    const target = await openLiveWindow(serviceWorker, ['b0', 'b1']);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
    await page.getByRole('button', { name: /^Currently open/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Currently open' });
    const a1 = drawer.locator(`[data-open-tab-id="${source.idOf('a1')}"]`);
    await expect(a1).toBeVisible();
    await elementLanded(drawer, 'subtree');

    await pressWithKey(page, a1);
    await carryTo(page, await topOf(liveRow(page, target.idOf('b1'))));
    await expect(a1).toBeVisible();
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(() => urls(serviceWorker, target.windowId), SETTLE)
      .toEqual([dataUrl('b0'), dataUrl('a1'), dataUrl('b1')]);
    expect(await urls(serviceWorker, source.windowId)).toEqual([
      dataUrl('a0'),
      dataUrl('a1'),
    ]);
    await expect(drawer).toBeVisible();
  });

  test('under its search a held key copies nothing: the card dims without the +, and nothing opens', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const source = await openLiveWindow(serviceWorker, ['a0', 'a1']);
    await openLiveWindow(serviceWorker, ['b0', 'b1']);
    const page = await context.newPage();
    await openTabView(page, extensionId);
    await page
      .getByRole('textbox', { name: 'Search open tabs', exact: true })
      .fill('a1');
    const a1 = liveRow(page, source.idOf('a1'));
    await expect(a1).toBeVisible();
    const count = await allTabs(serviceWorker);

    const b = await boxOf(a1);
    await page.mouse.move(b.x + 60, b.y + b.height / 2);
    await page.keyboard.down(COPY_KEY);
    await page.mouse.down();
    await page.mouse.move(b.x + 60, b.y + b.height / 2 + 12, { steps: 3 });
    await expect(page.locator(CARD)).toBeVisible();
    await page.mouse.move(b.x + 80, b.y + 80, { steps: 6 });
    await expect
      .poll(() =>
        page.evaluate(() =>
          document.documentElement.hasAttribute('data-carry-over-open-now')
        )
      )
      .toBe(true);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect(page.locator(CARD)).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(await allTabs(serviceWorker)).toBe(count);
  });
});
