import type { BrowserContext, Worker } from '@playwright/test';

import { seedSettings } from './seed';

// KAN-1025. Playwright cannot press an extension command; the worker exposes tabKeeperCommand.
export type ShortcutCommandName = 'open-compact-view' | 'open-full-view';

// Presses `name` with the last-focused window's active tab in front, as Chrome passes it to onCommand.
export const pressCommand = (worker: Worker, name: ShortcutCommandName) =>
  worker.evaluate(async (command) => {
    const handler: unknown = Reflect.get(globalThis, 'tabKeeperCommand');
    if (typeof handler !== 'function') throw new Error('no tabKeeperCommand');
    const [tab] = await chrome.tabs.query({
      active: true,
      lastFocusedWindow: true,
    });
    await handler(command, tab);
  }, name);

// A focused window holding one web page, active.
export const openWebTab = (worker: Worker) =>
  worker.evaluate(async () => {
    const win = await chrome.windows.create({
      url: 'data:text/html,<title>Web page</title>',
      focused: true,
    });
    const tab = win?.tabs?.[0];
    if (tab?.id === undefined || win?.id === undefined)
      throw new Error('no web tab');
    return { tabId: tab.id, windowId: win.id };
  });

export const popupContexts = (worker: Worker) =>
  worker.evaluate(
    async () =>
      (await chrome.runtime.getContexts({ contextTypes: ['POPUP'] })).length
  );

export const popupOf = (worker: Worker) =>
  worker.evaluate(() => chrome.action.getPopup({}));

export const fullViewTabs = (worker: Worker) =>
  worker.evaluate(async () =>
    (
      await chrome.tabs.query({
        url: `${chrome.runtime.getURL('index.html?view=tab')}*`,
      })
    ).map((t) => ({ id: t.id ?? -1, active: t.active, pinned: t.pinned }))
  );

export const activeUrl = (worker: Worker) =>
  worker.evaluate(
    async () =>
      (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]
        ?.url ?? ''
  );

// KAN-509. Default view Full, as the page's setting and the worker's store both hold it; after the start-up reapply (KAN-518).
export async function defaultViewFull(
  context: BrowserContext,
  worker: Worker,
  settings: Record<string, unknown> = {}
): Promise<void> {
  await seedSettings(context, { ...settings, defaultView: 'full' });
  await worker.evaluate(async () => {
    await chrome.storage.local.set({ defaultView: 'full' });
    const applied: unknown = Reflect.get(
      globalThis,
      'tabKeeperDefaultViewApplied'
    );
    if (typeof applied !== 'function')
      throw new Error('no tabKeeperDefaultViewApplied');
    await applied();
    await chrome.action.setPopup({ popup: '' });
  });
}
