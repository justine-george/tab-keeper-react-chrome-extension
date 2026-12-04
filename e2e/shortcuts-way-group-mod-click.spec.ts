// KAN-1066, Shortcuts & gestures: "⌘-click or middle-click Open: in the background" on a saved
// group, with the platform's key (⌘ on a Mac, Ctrl elsewhere). Even with the group open, where a
// plain click would go to it. Middle-click is saved-group-open.spec.ts's.

import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { grantedTest as test } from './fixtures/grantedExtension';
import { expect } from './fixtures/extension';
import { platformSays } from './fixtures/platform';
import { dataUrl, openLiveWindow } from './fixtures/liveWindows';
import { VIEWS, bandHandle, openSaved, session } from './fixtures/savedWindows';
import type { View } from './fixtures/savedWindows';
import type { windowGroupData } from '../src/redux/slices/tabContainerDataStateSlice';

// Research holds Alpha and Beta.
const SAVED: windowGroupData = {
  windowId: 'w1',
  windowHeight: 600,
  windowWidth: 800,
  windowOffsetTop: 0,
  windowOffsetLeft: 0,
  tabCount: 2,
  title: '',
  tabs: ['Alpha', 'Beta'].map((title, i) => ({
    tabId: `w1-t${i}`,
    favicon: '',
    title,
    url: dataUrl(title),
    chromeGroupId: 'gr',
  })),
  chromeTabGroups: [{ groupId: 'gr', title: 'Research', color: 'blue' }],
};

const lastFocused = (worker: Worker) =>
  worker.evaluate(async () => (await chrome.windows.getLastFocused()).id);

const activeIn = (worker: Worker, windowId: number) =>
  worker.evaluate(
    async (id) =>
      (await chrome.tabs.query({ active: true, windowId: id }))[0]?.id,
    windowId
  );

const researchGroupWindows = (worker: Worker) =>
  worker.evaluate(async () =>
    (await chrome.tabGroups.query({ title: 'Research' })).map((g) => g.windowId)
  );

// Research is open as saved in a second window behind Front, so its Open reads Go to group.
async function stage(
  context: BrowserContext,
  extensionId: string,
  worker: Worker,
  view: View,
  os: 'mac' | 'win'
): Promise<{
  page: Page;
  ownWindow: number;
  otherWindow: number;
  front: number;
}> {
  await platformSays(context, os);
  const page = await openSaved(context, extensionId, view, {
    sessions: [session('S1', 'Source', [SAVED])],
  });
  const other = await openLiveWindow(worker, ['Front', 'Alpha', 'Beta']);
  await worker.evaluate(
    async ({ windowId, alpha, beta, front }) => {
      const groupId = await chrome.tabs.group({
        tabIds: [alpha, beta],
        createProperties: { windowId },
      });
      await chrome.tabGroups.update(groupId, { title: 'Research' });
      await chrome.tabs.update(front, { active: true });
    },
    {
      windowId: other.windowId,
      alpha: other.idOf('Alpha'),
      beta: other.idOf('Beta'),
      front: other.idOf('Front'),
    }
  );
  const ownWindow = await page.evaluate(
    async () => (await chrome.windows.getCurrent()).id ?? -1
  );
  await page.evaluate(async (id) => {
    await chrome.windows.update(id, { focused: true });
  }, ownWindow);
  await expect.poll(() => lastFocused(worker)).toBe(ownWindow);
  return {
    page,
    ownWindow,
    otherWindow: other.windowId,
    front: other.idOf('Front'),
  };
}

const KEY = { mac: 'Meta', win: 'Control' } as const;

// A real ⌘-click; Ctrl's click is dispatched, as Chrome on a Mac host makes a Ctrl press a right-click first.
const press = (open: Locator, os: 'mac' | 'win') =>
  os === 'mac'
    ? open.click({ modifiers: ['Meta'] })
    : open.dispatchEvent('click', { button: 0, ctrlKey: true });

for (const view of VIEWS) {
  for (const os of ['mac', 'win'] as const) {
    test(`${view}, ${os}: ${KEY[os]}-click on a saved group's Open opens a copy behind, even with it open`, async ({
      context,
      extensionId,
      serviceWorker,
    }) => {
      const { page, ownWindow, otherWindow, front } = await stage(
        context,
        extensionId,
        serviceWorker,
        view,
        os
      );
      const tabKeeperTab = await page.evaluate(
        async () => (await chrome.tabs.getCurrent())?.id
      );
      await bandHandle(page, 'gr').hover();
      const open = bandHandle(page, 'gr')
        .locator('[data-row-actions]')
        .getByRole('button', { name: 'Go to group: Research', exact: true });
      // PREMISE: a plain click here would go to the open group, not open one.
      await expect(open).toBeVisible();

      await press(open, os);

      await expect
        .poll(async () => (await researchGroupWindows(serviceWorker)).sort())
        .toEqual([ownWindow, otherWindow].sort());
      // Behind: Tab Keeper stays in front, and the open group was not gone to.
      expect(await activeIn(serviceWorker, ownWindow)).toBe(tabKeeperTab);
      expect(await activeIn(serviceWorker, otherWindow)).toBe(front);
      expect(await lastFocused(serviceWorker)).toBe(ownWindow);
    });
  }
}
