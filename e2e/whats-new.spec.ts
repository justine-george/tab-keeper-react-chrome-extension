import type { BrowserContext, Page, Worker } from '@playwright/test';

import { expect, test } from './fixtures/extension';
import { localeStrings } from './fixtures/locales';
import { POPUP, openFullView, openPopup } from './fixtures/onboarding';
import { seedSettings } from './fixtures/seed';

// KAN-861. What's new on the first open after an update.
// Playwright cannot make Chrome report an update (a folder swap reads as an
// install), so the key the worker records is seeded in the worker; the
// worker's own record is unit-tested. Updated from SINCE, the build shows SHOWN;
// bump them when a release gets entries everyone sees. 2.7.1's one entry shows only
// to those updating from 2.7.0 who are on its new key (the last test here).

const SINCE = '2.6.0';
const SHOWN = '2.7.0';
const NEWEST = '2.7.1';
const TITLE = `What's new in Tab Keeper ${SHOWN}`;

const sinceIn = (worker: Worker) =>
  worker.evaluate(async () => {
    const items = await chrome.storage.local.get('whatsNewSince');
    return items.whatsNewSince ?? null;
  });

// Before the first page opens: what an update leaves behind.
const updatedFrom = (worker: Worker, version: string) =>
  worker.evaluate(
    (v) => chrome.storage.local.set({ whatsNewSince: v }),
    version
  );

const whatsNew = (page: Page) =>
  page.getByRole('dialog', { name: TITLE, exact: true });
// Settings › Quick access's own button: Open Settings landed there.
const quickAccessButton = (page: Page) =>
  page.getByRole('button', { name: 'Change or remove shortcuts', exact: true });

test.describe("What's new (KAN-861)", () => {
  test('a fresh install shows nothing', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPopup(context, extensionId);
    await expect(page.locator('html[data-first-open]')).toHaveCount(1);

    expect(await page.locator('html').getAttribute('data-first-open')).not.toBe(
      'whatsNew'
    );
    await expect(page.locator('dialog[data-whats-new]')).toHaveCount(0);
    expect(await sinceIn(serviceWorker)).toBeNull();
  });

  // Updated from the newest release: nothing to show, and its key is cleared.
  test('an update from the newest release shows nothing', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, NEWEST);
    const page = await openPopup(context, extensionId);
    await expect(page.locator('html[data-first-open]')).toHaveCount(1);

    await expect(page.locator('dialog[data-whats-new]')).toHaveCount(0);
    await expect.poll(() => sinceIn(serviceWorker)).toBeNull();
  });

  test('closed unanswered, the next open shows it again', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, SINCE);
    const first = await openPopup(context, extensionId);
    await expect(whatsNew(first)).toBeVisible();
    await first.close();

    const next = await openPopup(context, extensionId);
    await expect(whatsNew(next)).toBeVisible();
    expect(await sinceIn(serviceWorker)).toBe(SINCE);
  });

  test('Got it clears it; the next open shows nothing', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, SINCE);
    const page = await openPopup(context, extensionId);
    await whatsNew(page).getByRole('button', { name: 'Got it' }).click();
    await expect(whatsNew(page)).toBeHidden();
    await expect.poll(() => sinceIn(serviceWorker)).toBeNull();
    await page.close();

    const next = await openPopup(context, extensionId);
    await expect(next.locator('html[data-first-open]')).toHaveCount(1);
    await expect(next.locator('dialog[data-whats-new]')).toHaveCount(0);
  });

  test('Open Settings lands on Settings › Quick access', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, SINCE);
    const page = await openPopup(context, extensionId);
    await whatsNew(page).getByRole('button', { name: 'Open Settings' }).click();

    await expect(quickAccessButton(page)).toBeVisible();
    await expect(whatsNew(page)).toBeHidden();
    await expect.poll(() => sinceIn(serviceWorker)).toBeNull();
  });

  // Got it brings the rating card, Open Settings doesn't.
  // A release whose entry holds the ask: review-card-returns.spec.ts and modalCoordination.test.tsx.
  test('after 2.7.0, Got it brings the rating card and Open Settings does not', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const askable = { reviewAskPausedAt: '', isAutoSync: false };
    const ratingCard = (page: Page) => page.getByTestId('review-card');

    await seedSettings(context, askable);
    await updatedFrom(serviceWorker, SINCE);
    const settings = await openPopup(context, extensionId);
    await whatsNew(settings)
      .getByRole('button', { name: 'Open Settings' })
      .click();
    await expect(quickAccessButton(settings)).toBeVisible();
    await expect(ratingCard(settings)).toHaveCount(0);
    await settings.close();

    await updatedFrom(serviceWorker, SINCE);
    const page = await openPopup(context, extensionId);
    await whatsNew(page).getByRole('button', { name: 'Got it' }).click();
    await expect(whatsNew(page)).toHaveCount(0);
    await expect(ratingCard(page)).toBeVisible();
  });

  test('the full view shows it too', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, SINCE);
    const page = await openFullView(context, extensionId);
    await expect(whatsNew(page)).toBeVisible();
  });

  test('answering in the full view closes it in the popup', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, SINCE);
    const popup = await openPopup(context, extensionId);
    const full = await openFullView(context, extensionId);
    await expect(whatsNew(popup)).toBeVisible();
    await expect(whatsNew(full)).toBeVisible();

    await whatsNew(full).getByRole('button', { name: 'Got it' }).click();

    await expect(whatsNew(popup)).toBeHidden();
  });

  // KAN-1108. Chrome bound the new key, so the entry names it and offers the way back.
  test("from 2.7.0, 2.7.1 names the full view's key and offers Change shortcuts", async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await updatedFrom(serviceWorker, '2.7.0');
    const page = await openPopup(context, extensionId);
    const dialog = page.getByRole('dialog', {
      name: `What's new in Tab Keeper ${NEWEST}`,
      exact: true,
    });
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      /New key for the full view: (⌥⇧G|Alt\+Shift\+G)/
    );
    await expect(
      dialog.getByRole('button', { name: 'Change shortcuts', exact: true })
    ).toBeVisible();
  });
});

// Before the app's first render, as Chrome's font-size setting would be.
async function rootAt(context: BrowserContext, px: number) {
  await context.addInitScript((size: number) => {
    if (window.top !== window) return;
    const apply = () => {
      const root = document.documentElement;
      if (root === null) return false;
      root.style.fontSize = `${size}px`;
      return true;
    };
    if (!apply()) {
      new MutationObserver((_, observer) => {
        if (apply()) observer.disconnect();
      }).observe(document, { childList: true });
    }
  }, px);
}

// The popup in whatever language is on screen: not openPopup's English label.
async function popupIn(
  context: BrowserContext,
  extensionId: string,
  viewport = POPUP
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await page.locator('[data-pane="sessions"]').waitFor();
  return page;
}

const box = (page: Page) =>
  page.locator('dialog[data-whats-new]').evaluate((dialog) => {
    const rect = dialog.getBoundingClientRect();
    const scroll = dialog.querySelector('[data-whats-new-scroll]');
    return {
      top: rect.top,
      bottom: rect.bottom,
      height: rect.height,
      cap: window.innerHeight - 48,
      scrolls: scroll === null || scroll.scrollHeight > scroll.clientHeight,
    };
  });

// KAN-1101. 2.7.0's four entries run past the popup in longer languages and
// Large font; the list scrolls, with the title and Got it held in view.
test.describe("What's new in the popup (KAN-861)", () => {
  test.describe.configure({ mode: 'parallel' });

  for (const [name, language, rootPx] of [
    ['de', 'de', null],
    ['ru', 'ru', null],
    ['Large font', 'en', 20],
  ] as const) {
    test(`${name} at 790 × 550`, async ({
      context,
      extensionId,
      serviceWorker,
    }, testInfo) => {
      if (rootPx !== null) await rootAt(context, rootPx);
      await seedSettings(context, { language });
      await updatedFrom(serviceWorker, SINCE);
      const page = await popupIn(context, extensionId);
      await expect(page.locator('dialog[data-whats-new]')).toBeVisible();
      // The language took: the title is this locale's own.
      await expect(page.locator('#whats-new-title')).toHaveText(
        localeStrings(language)["What's new in Tab Keeper {{version}}"].replace(
          '{{version}}',
          SHOWN
        )
      );

      const fit = await box(page);
      testInfo.annotations.push({
        type: 'fit',
        description: `${name}: dialog ${Math.round(fit.height)}px, ${Math.round(
          fit.cap - fit.height
        )}px under the 100vh - 48px cap`,
      });
      expect(fit.top).toBeGreaterThanOrEqual(0);
      expect(fit.bottom).toBeLessThanOrEqual(POPUP.height);
      const dialog = page.locator('dialog[data-whats-new]');
      await expect(dialog.locator('#whats-new-title')).toBeInViewport({
        ratio: 1,
      });
      await expect(dialog.locator('button').last()).toBeInViewport({
        ratio: 1,
      });
      // Scrolled to its end, the list shows its last entry whole.
      const gap = await dialog.evaluate((d) => {
        const scroll = d.querySelector('[data-whats-new-scroll]')!;
        scroll.scrollTop = scroll.scrollHeight;
        const entries = d.querySelectorAll('li');
        const last = entries[entries.length - 1];
        return (
          scroll.getBoundingClientRect().bottom -
          last.getBoundingClientRect().bottom
        );
      });
      expect(gap).toBeGreaterThanOrEqual(-1);
      await expect(dialog.locator('#whats-new-title')).toBeInViewport({
        ratio: 1,
      });
    });
  }
});

test.describe("What's new in a short window (KAN-861)", () => {
  test.use({ showScrollbars: true });

  test('the list scrolls, and the title and Got it stay in view', async ({
    context,
    extensionId,
    serviceWorker,
  }, testInfo) => {
    await updatedFrom(serviceWorker, SINCE);
    const page = await popupIn(context, extensionId, {
      width: 790,
      height: 200,
    });
    const dialog = whatsNew(page);
    await expect(dialog).toBeVisible();

    expect((await box(page)).scrolls).toBe(true);
    await expect(dialog.getByRole('heading', { name: TITLE })).toBeInViewport({
      ratio: 1,
    });
    await expect(dialog.getByRole('button', { name: 'Got it' })).toBeInViewport(
      {
        ratio: 1,
      }
    );
    await testInfo.attach('whats-new-short-window', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });
});

// KAN-1101. The built dialog names the keys Chrome bound and this platform's copy key.
test("2.7.0's keys are Chrome's own bindings", async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const { compact, full, isMac } = await serviceWorker.evaluate(async () => {
    const commands = await chrome.commands.getAll();
    const key = (name: string) =>
      commands.find((c) => c.name === name)?.shortcut ?? '';
    const { os } = await chrome.runtime.getPlatformInfo();
    return {
      compact: key('open-compact-view'),
      full: key('open-full-view'),
      isMac: os === 'mac',
    };
  });
  await updatedFrom(serviceWorker, SINCE);
  const page = await popupIn(context, extensionId);
  const dialog = whatsNew(page);
  await expect(dialog).toBeVisible();

  const copyKey = isMac ? '⌥' : 'Ctrl';
  await expect(
    dialog.getByText(`Hold ${copyKey} to copy instead of move`, { exact: true })
  ).toBeVisible();
  if (compact && full) {
    await expect(
      dialog.getByText(`New keys: ${compact} and ${full}`, { exact: true })
    ).toBeVisible();
  } else {
    await expect(
      dialog.getByText('New shortcuts for each view', { exact: true })
    ).toBeVisible();
  }
  await expect(dialog).not.toContainText('{{');
});
