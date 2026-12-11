import { test, expect } from './fixtures/extension';
import { seedSettings } from './fixtures/seed';
import {
  activeUrl,
  defaultViewFull,
  fullViewTabs,
  openWebTab,
  popupContexts,
  popupOf,
  pressCommand,
} from './fixtures/shortcuts';

// KAN-1025. ⌥⇧C and ⌥⇧G pressed on a web tab, on the built artifact; the real openPopup opens a popup headless.

// KAN-1109. Chrome refuses a key it uses itself, and those differ per platform: CI runs this on Linux.
test('Chrome binds both suggested view keys', async ({ serviceWorker }) => {
  const { suggested, bound } = await serviceWorker.evaluate(async () => ({
    suggested: chrome.runtime.getManifest().commands,
    bound: await chrome.commands.getAll(),
  }));
  for (const name of ['open-compact-view', 'open-full-view']) {
    expect(suggested?.[name]?.suggested_key).toBeTruthy();
    expect(
      bound.find((c) => c.name === name)?.shortcut,
      `Chrome's key for ${name}`
    ).not.toBe('');
  }
});

test('the worker listens for commands', async ({ serviceWorker }) => {
  expect(
    await serviceWorker.evaluate(() => chrome.commands.onCommand.hasListeners())
  ).toBe(true);
});

test('Default view Full: ⌥⇧C opens the popup, and the icon stays the full view', async ({
  context,
  serviceWorker,
}) => {
  await defaultViewFull(context, serviceWorker);
  await openWebTab(serviceWorker);
  // PREMISE: no popup, and the icon opens the full view.
  expect(await popupContexts(serviceWorker)).toBe(0);
  expect(await popupOf(serviceWorker)).toBe('');

  await pressCommand(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  expect(await popupOf(serviceWorker)).toBe('');
  expect(await fullViewTabs(serviceWorker)).toEqual([]);
});

test('Default view Compact: ⌥⇧C opens the popup', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  expect(await popupContexts(serviceWorker)).toBe(0);

  await pressCommand(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
  expect(await popupOf(serviceWorker)).toMatch(/\/index\.html$/);
});

test('⌥⇧G from a web tab opens one full view, in front', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  expect(await fullViewTabs(serviceWorker)).toEqual([]);

  await pressCommand(serviceWorker, 'open-full-view');

  await expect
    .poll(async () => (await fullViewTabs(serviceWorker)).map((t) => t.active))
    .toEqual([true]);
  expect(await activeUrl(serviceWorker)).toContain('index.html?view=tab');
});

// Review Focus 2.
test('two ⌥⇧G presses at once open one full view', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);

  await Promise.all([
    pressCommand(serviceWorker, 'open-full-view'),
    pressCommand(serviceWorker, 'open-full-view'),
  ]);

  await expect
    .poll(async () => (await fullViewTabs(serviceWorker)).length)
    .toBe(1);
  // Held: a second open would land after the first.
  await new Promise((resolve) => setTimeout(resolve, 500));
  expect(await fullViewTabs(serviceWorker)).toHaveLength(1);
});

// KAN-1039. ⌥⇧C switches: a second press closes the popup, a third opens it again.
test('Default view Full: ⌥⇧C with the popup open closes it, and the icon stays the full view', async ({
  context,
  serviceWorker,
}) => {
  await defaultViewFull(context, serviceWorker);
  await openWebTab(serviceWorker);
  await pressCommand(serviceWorker, 'open-compact-view');
  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);

  await pressCommand(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(0);
  expect(await popupOf(serviceWorker)).toBe('');
  expect(await fullViewTabs(serviceWorker)).toEqual([]);

  await pressCommand(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);
});

test('Default view Compact: ⌥⇧C with the popup open closes it', async ({
  context,
  serviceWorker,
}) => {
  await seedSettings(context, {});
  await openWebTab(serviceWorker);
  await pressCommand(serviceWorker, 'open-compact-view');
  await expect.poll(() => popupContexts(serviceWorker)).toBe(1);

  await pressCommand(serviceWorker, 'open-compact-view');

  await expect.poll(() => popupContexts(serviceWorker)).toBe(0);
  expect(await popupOf(serviceWorker)).toMatch(/\/index\.html$/);
});
