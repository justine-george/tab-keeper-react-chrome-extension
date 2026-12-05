import type { Locator, Page, Worker } from '@playwright/test';

import { grantedTest as test, expect } from './fixtures/grantedExtension';
import { openPage } from './fixtures/onboarding';
import { rgb } from './fixtures/pixels';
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
import type { ThemeColors } from '../src/hooks/useThemeColors';

// KAN-1073. Keyboard focus on a window, tab or group row draws as a session
// row's does: the hover fill and the 2px ring round the row's fill. Before, a
// tab row drew the ring with no fill, and a window or group row drew a ring
// round its title only.

const SESSIONS = [
  session('S1', 'Trip', [
    groupedWindow('w1', 'Flights', [
      { groupId: 'g1', title: 'Booked', color: 'green' },
    ]),
    savedWindow('w2', 'Food', 3),
  ]),
];

interface Look {
  fill: string;
  ring: string;
  ownRing: string;
}

// The row's fill and its ::after ring, and the focused stop's own outline.
const lookOf = async (row: Locator, stop: Locator): Promise<Look> =>
  row.evaluate(
    (r, s) => {
      const a = getComputedStyle(r, '::after');
      const o = getComputedStyle(s as Element);
      return {
        fill: getComputedStyle(r).backgroundColor,
        ring:
          a.content === 'none' || a.borderStyle === 'none'
            ? 'none'
            : `${a.borderStyle} ${a.borderWidth} ${a.borderColor}`,
        ownRing: o.outlineStyle === 'none' ? 'none' : o.outlineStyle,
      };
    },
    await stop.elementHandle()
  );

// Reach the stop by keyboard, so it is :focus-visible under key nav (KAN-689).
async function tabTo(page: Page, stop: Locator) {
  await stop.focus();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Tab');
  await expect(stop).toBeFocused();
}

const expected = (theme: ThemeColors): Look => ({
  fill: rgb(theme.HOVER_COLOR),
  ring: `solid 2px ${rgb(theme.TEXT_COLOR)}`,
  ownRing: 'none',
});

for (const [name, theme] of THEMES) {
  test(`${name}: a focused saved window, tab or group row draws the ring and the hover fill`, async ({
    context,
    extensionId,
  }) => {
    const page = await openSaved(context, extensionId, 'tab view', {
      sessions: SESSIONS,
      selected: 'S1',
      settings: { theme: name },
    });
    await page.mouse.move(2, 2);
    const detail = page.locator('[data-pane="detail"]');

    const win = header(page, 'w2');
    const title = win.getByRole('button', { name: 'Rename window: Food' });
    const tabStop = detail.getByRole('button', {
      name: 'Open in new tab: Page w2.0',
    });
    const band = bandHandle(page, 'g1');
    const groupTitle = band.getByRole('button', {
      name: 'Rename group: Booked',
    });

    for (const [row, stop] of [
      [win, title],
      [tabStop.locator('..'), tabStop],
      [band, groupTitle],
    ] as const) {
      await tabTo(page, stop);
      await expect.poll(() => lookOf(row, stop)).toEqual(expected(theme));
    }

    // CONTROL: a focused tab rings its own row, not its window's.
    await tabTo(page, tabStop);
    expect((await lookOf(win, title)).ring).toBe('none');

    // CONTROL: a strip control draws its own ring; the row draws none.
    const stripOpen = win.getByRole('button', {
      name: 'Open in new window: Food',
    });
    await tabTo(page, stripOpen);
    await expect
      .poll(async () => (await lookOf(win, stripOpen)).ownRing)
      .toBe('solid');
    expect((await lookOf(win, stripOpen)).ring).toBe('none');

    // CONTROL: out of key nav (a click ends it, KAN-689) the same focus draws nothing.
    await tabTo(page, title);
    await page.evaluate(() =>
      document.documentElement.removeAttribute('data-key-nav')
    );
    await expect
      .poll(() => lookOf(win, title))
      .toEqual({
        fill: 'rgba(0, 0, 0, 0)',
        ring: 'none',
        ownRing: 'none',
      });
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

test('Open now: a focused window, tab or group row draws the ring and the hover fill', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const page = await openPage(context, extensionId, 'index.html?view=tab', {
    width: 1280,
    height: 800,
  });
  const windowId = await openKyoto(serviceWorker);
  await page.mouse.move(2, 2);
  const block = page.locator(`${OPEN_NOW} [data-open-window-id="${windowId}"]`);
  const row = block.locator('[data-window-row]');
  const goTo = row.locator(':scope > :first-child > button');
  const tabStop = block.getByRole('button', { name: /Loose/ }).first();
  const band = block.locator('[data-group-drag-handle]');
  const groupTitle = band.getByRole('button', { name: 'Rename group: Kyoto' });
  await expect(band).toBeVisible();

  for (const [r, stop] of [
    [row, goTo],
    [tabStop.locator('..'), tabStop],
    [band, groupTitle],
  ] as const) {
    await tabTo(page, stop);
    await expect.poll(() => lookOf(r, stop)).toEqual(expected(CHALK_THEME));
  }
});
