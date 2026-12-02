import type { Locator, Page } from '@playwright/test';

import { documentLanded } from './fixtures/landed';
import { test, expect } from './fixtures/extension';
import { openFullView, openPopup } from './fixtures/onboarding';
import {
  hello,
  seedRawSettingsIfAbsent,
  seedSessionsIfAbsent,
} from './fixtures/run';
import { buildContainer, buildSession, seedSettings } from './fixtures/seed';
import { stubToolbarPin } from './fixtures/toolbarPin';

// KAN-1036. A footer link's words start on its dialog's content edge, as KAN-654's flushLinkCss draws them.

// The link's first letter and the dialog's content box, both in page px.
async function inkAndEdge(link: Locator) {
  return link.evaluate((button) => {
    const range = document.createRange();
    range.selectNodeContents(button);
    const ink = range.getBoundingClientRect().left;
    const dialog = button.closest('dialog');
    if (dialog === null) throw new Error('link is not in a dialog');
    const style = getComputedStyle(dialog);
    const edge =
      dialog.getBoundingClientRect().left +
      parseFloat(style.borderLeftWidth) +
      parseFloat(style.paddingLeft);
    return { ink, edge };
  });
}

async function expectFlush(page: Page, link: Locator) {
  await expect(link).toBeVisible();
  await documentLanded(page);
  const { ink, edge } = await inkAndEdge(link);
  expect(Math.abs(ink - edge)).toBeLessThanOrEqual(1);
}

test.describe('new install', () => {
  test.use({ freshProfile: true });

  test("the welcome's Show me here", async ({ context, extensionId }) => {
    const page = await openPopup(context, extensionId);
    const dialog = page.getByRole('dialog', {
      name: 'Tab Keeper Manage tabs now. Keep them for later.',
      exact: true,
    });
    await expectFlush(
      page,
      dialog.getByRole('button', { name: 'Show me here', exact: true })
    );
  });
});

// KAN-1059. Only the popup's What's new keeps Skip tutorial: its Start opens a new tab. An upgrader needs a profile
// with no setup or run of its own.
test.describe('upgrader', () => {
  test.use({ freshProfile: true });
  test("the popup What's new's Skip tutorial", async ({
    context,
    extensionId,
  }) => {
    await seedRawSettingsIfAbsent(context, {
      cloudConsent: 'granted',
      isAutoSync: false,
      isPinGuideDismissed: true,
      isFullViewCalloutSeen: true,
    });
    await seedSessionsIfAbsent(
      context,
      buildContainer([buildSession({ tabGroupId: 'kept', title: 'Kept' })])
    );
    const page = await openPopup(context, extensionId);
    await expectFlush(
      page,
      hello(page).getByRole('button', { name: 'Skip tutorial', exact: true })
    );
  });
});

test("What's new's Open Settings", async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  // Updated from 2.4.0: 2.5.0's entries include a Settings one.
  await serviceWorker.evaluate(() =>
    chrome.storage.local.set({ whatsNewSince: '2.4.0' })
  );
  const page = await openPopup(context, extensionId);
  await expectFlush(
    page,
    page
      .locator('dialog[data-whats-new]')
      .getByRole('button', { name: 'Open Settings', exact: true })
  );
});

test("the pin guide's Skip", async ({ context, extensionId }) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expectFlush(
    page,
    page
      .getByRole('dialog', {
        name: 'Pin Tab Keeper to your toolbar',
        exact: true,
      })
      .getByRole('button', { name: 'Skip', exact: true })
  );
});
