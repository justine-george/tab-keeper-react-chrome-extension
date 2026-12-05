import type { Locator, Page, Worker } from '@playwright/test';

import { grantedTest as test, expect } from './fixtures/grantedExtension';
import { openPage } from './fixtures/onboarding';
import { pixelsAt, rgb } from './fixtures/pixels';
import {
  THEMES,
  bandHandle,
  groupedWindow,
  header,
  openSaved,
  savedWindow,
  session,
} from './fixtures/savedWindows';
import { standIn } from './fixtures/standInPages';
import { CHALK_THEME } from '../src/hooks/useThemeColors';

// KAN-1072. A held row fills ROW_PRESS_COLOR, one step past the selected fill.
// Before, a held session or rail row took ACTIVE_COLOR, ΔE 1.4-2.0 from the
// selected fill in Chalk, Paper and Petal, and saved window, tab and group rows
// had no press at all. Real pixels and computed fills under a held pointer.

const SESSIONS = [
  session('S1', 'Trip', [
    groupedWindow('w1', 'Flights', [
      { groupId: 'g1', title: 'Booked', color: 'green' },
    ]),
    savedWindow('w2', 'Food', 3),
  ]),
  session('S2', 'Reading', [savedWindow('r1', 'Articles', 2)]),
];

const fillOf = (el: Locator) =>
  el.evaluate((e) => getComputedStyle(e).backgroundColor);

// Hold the pointer down at a point of the row; the caller reads, then lets go.
async function holdAt(page: Page, row: Locator, xFraction: number) {
  const b = (await row.boundingBox())!;
  await page.mouse.move(b.x + b.width * xFraction, b.y + b.height / 2);
  await page.mouse.down();
}

// Let go off the row, so nothing is clicked, and wait out the drag that starts.
async function letGo(page: Page) {
  await page.mouse.move(2, 2);
  await page.mouse.up();
  await expect
    .poll(() =>
      page.evaluate(() =>
        ['data-dragging', 'data-carrying'].some((a) =>
          document.documentElement.hasAttribute(a)
        )
      )
    )
    .toBe(false);
  // The dropped row then slides home; a hold during the slide misses its row.
  await expect
    .poll(() => page.evaluate(() => document.getAnimations().length), {
      intervals: [200],
    })
    .toBe(0);
}

for (const [name, theme] of THEMES) {
  test(`${name}: every saved row presses to the row press fill, never the selected one`, async ({
    context,
    extensionId,
  }) => {
    const PRESS = rgb(theme.ROW_PRESS_COLOR);
    // PREMISE: the press is neither fill it could be mistaken for.
    expect(theme.ROW_PRESS_COLOR).not.toBe(theme.SELECTION_COLOR);
    expect(theme.ROW_PRESS_COLOR).not.toBe(theme.HOVER_COLOR);

    const page = await openSaved(context, extensionId, 'tab view', {
      sessions: SESSIONS,
      selected: 'S1',
      settings: { theme: name },
    });

    // A session row under the selected one. Its fill is a shadow: read pixels.
    const reading = page
      .locator('[data-pane="sessions"] [data-drag-row-id="S2"]')
      .first();
    const r = (await reading.boundingBox())!;
    await holdAt(page, reading, 0.3);
    await expect
      .poll(() => pixelsAt(page, [[r.x + r.width * 0.5, r.y + 5]]))
      .toEqual([theme.ROW_PRESS_COLOR]);
    await letGo(page);

    // The saved window's header, held on its body; its strip goes with it.
    const win = header(page, 'w2');
    await holdAt(page, win, 0.45);
    await expect.poll(() => fillOf(win)).toBe(PRESS);
    expect(await fillOf(win.locator('[data-row-actions]'))).toBe(PRESS);
    await letGo(page);

    // CONTROL: a press on a button in its strip is the button's, not the row's.
    await win.hover();
    const open = win.getByRole('button', { name: 'Open in new window: Food' });
    const o = (await open.boundingBox())!;
    await page.mouse.move(o.x + o.width / 2, o.y + o.height / 2);
    await page.mouse.down();
    // PREMISE: the row is held too, as an ancestor of the pressed button.
    await expect
      .poll(() => win.evaluate((e) => e.matches(':active')))
      .toBe(true);
    expect(await fillOf(win)).not.toBe(PRESS);
    await letGo(page);

    // A tab row.
    const tab = page
      .locator('[data-pane="detail"]')
      .getByRole('button', { name: 'Open in new tab: Page w2.0' })
      .locator('..');
    await holdAt(page, tab, 0.3);
    await expect.poll(() => fillOf(tab)).toBe(PRESS);
    await letGo(page);

    // A group's header, held on its body.
    const band = bandHandle(page, 'g1');
    await holdAt(page, band, 0.45);
    await expect.poll(() => fillOf(band)).toBe(PRESS);
    await letGo(page);
  });
}

const OPEN_NOW = '[data-pane="open-now"]';

async function openKyoto(worker: Worker) {
  return worker.evaluate(async (urls) => {
    const win = await chrome.windows.create({ url: urls, focused: false });
    const [first, second] = (win?.tabs ?? []).map((tab) => tab.id ?? -1);
    await chrome.tabs.group({
      tabIds: [first, second],
      createProperties: { windowId: win?.id },
    });
    const [group] = await chrome.tabGroups.query({ windowId: win?.id });
    await chrome.tabGroups.update(group.id, { title: 'Kyoto', color: 'blue' });
    return win?.id ?? -1;
  }, ['Temples', 'Gardens', 'Loose'].map(standIn));
}

test('Open now: a window, a tab and a group press to the row press fill', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const PRESS = rgb(CHALK_THEME.ROW_PRESS_COLOR);
  const page = await openPage(context, extensionId, 'index.html?view=tab', {
    width: 1280,
    height: 800,
  });
  const windowId = await openKyoto(serviceWorker);
  const block = page.locator(`${OPEN_NOW} [data-open-window-id="${windowId}"]`);
  const row = block.locator('[data-window-row]');
  const band = block.locator('[data-group-drag-handle]');
  await expect(band).toBeVisible();

  // The window row, held on Go to window, which covers it.
  await holdAt(page, row, 0.3);
  await expect.poll(() => fillOf(row)).toBe(PRESS);
  await letGo(page);

  const tab = block
    .getByRole('button', { name: /Loose/ })
    .first()
    .locator('..');
  await holdAt(page, tab, 0.3);
  await expect.poll(() => fillOf(tab)).toBe(PRESS);
  await letGo(page);

  await holdAt(page, band, 0.45);
  await expect.poll(() => fillOf(band)).toBe(PRESS);
  await letGo(page);
});
