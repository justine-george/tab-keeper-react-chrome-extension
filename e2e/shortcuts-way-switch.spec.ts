// KAN-1066, Shortcuts & gestures: "Click the Switch button on its row: closes your open windows, then opens the session" (compact view only).
// The confirm's Switch hands off to the worker, which opens the session and closes every window
// that was open; dialog-escape.spec.ts covers only its Esc.

import type { Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { dataUrl, openLiveWindow } from './fixtures/liveWindows';
import { openSaved, savedWindow, session } from './fixtures/savedWindows';
import type { windowGroupData } from '../src/redux/slices/tabContainerDataStateSlice';

const SAVED: windowGroupData = {
  ...savedWindow('w1', '', 2, { width: 800, height: 600 }),
  tabs: ['Alpha', 'Beta'].map((title, i) => ({
    tabId: `w1-t${i}`,
    favicon: '',
    title,
    url: dataUrl(title),
  })),
};

// Every normal window by id, with its tabs' titles (a restored tab may still be its placeholder, titled as saved).
const windows = (worker: Worker) =>
  worker.evaluate(async () =>
    (await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] }))
      .map((w) => ({
        id: w.id ?? -1,
        titles: (w.tabs ?? []).map((t) => t.title ?? ''),
      }))
      .sort((a, b) => a.id - b.id)
  );

test('Switch, confirmed: the session opens and every window open before closes', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const page = await openSaved(context, extensionId, 'popup', {
    sessions: [session('S1', 'Research', [SAVED])],
  });
  // Something unsaved is open, so the switch asks first.
  await openLiveWindow(serviceWorker, ['Unsaved']);
  const before = (await windows(serviceWorker)).map((w) => w.id);
  expect(before.length).toBeGreaterThanOrEqual(2);

  const rowSwitch = page
    .locator('[data-pane="sessions"]')
    .getByRole('button', { name: 'Switch', exact: true });
  await rowSwitch.focus();
  await rowSwitch.press('Enter');
  const confirm = page.locator(
    'dialog[open][aria-labelledby="focus-confirm-title"]'
  );
  await expect(confirm).toBeVisible();

  await confirm.getByRole('button', { name: 'Switch', exact: true }).click();

  await expect
    .poll(async () => {
      const now = await windows(serviceWorker);
      return {
        oldLeft: now.filter((w) => before.includes(w.id)).length,
        opened: now.filter((w) => !before.includes(w.id)).map((w) => w.titles),
      };
    })
    .toEqual({
      oldLeft: 0,
      opened: [['Alpha', 'Beta']],
    });
});
