import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions } from './fixtures/seed';

// KAN-249 / KAN-250 / KAN-253. The pane was "Data Management", with two
// Buttons whose whole text was their value ("On"), the shape KAN-248 replaced
// on the Sync pane, and the backup buttons under them. One toggle --
// "Optimize Memory Usage On Session Restore" -- is gone: restores always open
// later tabs as placeholders now, so there was nothing to choose. The other,
// Save Tab Groups, is a pair. Backup moved to Sync & Backup, and what is left
// is what a save captures, so the pane is "Sessions".
//
// The pair is not pressed here. On asks Chrome for an optional permission,
// which no e2e profile can pre-grant and which may close the popup before
// it settles (KAN-226); what Chrome is asked is covered in jsdom against the
// fake. This pins the pane's shape in a real browser: five pairs, each named
// for its setting, the first with Off pressed in a fresh profile, on the popup
// scale, and no memory row.

async function openPane(
  context: Parameters<typeof seedSessions>[0],
  extensionId: string,
  pane: 'Sessions' | 'Quick access',
  firstPair: string
): Promise<Page> {
  await seedSessions(context, buildContainer());
  const page = await context.newPage();
  await page.setViewportSize({ width: 790, height: 550 });
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await page.locator('[aria-label="Settings"]').click();
  await page.locator(`button[aria-label="${pane}"]`).click();
  await expect(page.getByRole('group', { name: firstPair })).toBeVisible();
  return page;
}

const openSessions = (
  context: Parameters<typeof seedSessions>[0],
  extensionId: string
) => openPane(context, extensionId, 'Sessions', 'Save tab groups');

// KAN-652. Default view, the pin and the shortcut moved here from Sessions.
const openQuickAccess = (
  context: Parameters<typeof seedSessions>[0],
  extensionId: string
) => openPane(context, extensionId, 'Quick access', 'Default view');

test.describe('the Sessions pane (KAN-249, KAN-250, KAN-253)', () => {
  test('five pairs, Save tab groups with Off pressed on the popup scale, Skip duplicates when saving (KAN-906), Open saved windows (KAN-892), Skip duplicates when opening (KAN-910), then Copy links; no memory setting, no history setting, no backup', async ({
    context,
    extensionId,
  }) => {
    const page = await openSessions(context, extensionId);

    // Default view and Pin Tab Keeper moved to Quick access (KAN-652); tab
    // history is always on, with no setting (KAN-663). Copy links is KAN-859, Skip duplicates when saving KAN-906, Skip duplicates when opening KAN-910.
    // The rail's three named groups (KAN-1066) are not setting pairs: count inside the page.
    const groups = page.locator(
      '[data-panel="settings-details"] [role="group"]'
    );
    await expect(groups).toHaveCount(5);
    expect(
      await groups.evaluateAll((pairs) =>
        pairs.map((pair) => pair.getAttribute('aria-label'))
      )
    ).toEqual([
      'Save tab groups',
      'Skip duplicates when saving',
      'Open saved windows',
      'Skip duplicates when opening',
      'Copy links',
    ]);
    await expect(
      page.getByText('Bring back tab history when reopening')
    ).toHaveCount(0);
    const pair = page.getByRole('group', { name: 'Save tab groups' });
    await expect(pair.getByRole('button', { name: 'Off' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    await expect(pair.getByRole('button', { name: 'On' })).toHaveAttribute(
      'aria-pressed',
      'false'
    );
    expect((await pair.boundingBox())!.height).toBe(32);

    await expect(
      page.getByText('Optimize Memory Usage On Session Restore')
    ).toHaveCount(0);
    // Backup lives under Sync & Backup now (KAN-253).
    await expect(page.getByText('Backup', { exact: true })).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Save a backup' })
    ).toHaveCount(0);
  });
});

test.describe('the Quick access pane (KAN-652)', () => {
  test('Default view, Pin Tab Keeper and the shortcut; none of Sessions', async ({
    context,
    extensionId,
  }) => {
    const page = await openQuickAccess(context, extensionId);
    // The rail's three named groups (KAN-1066) are not setting pairs: count inside the page.
    const groups = page.locator(
      '[data-panel="settings-details"] [role="group"]'
    );
    await expect(groups).toHaveCount(2);
    expect(
      await groups.evaluateAll((pairs) =>
        pairs.map((pair) => pair.getAttribute('aria-label'))
      )
    ).toEqual(['Default view', 'Pin Tab Keeper in new windows']);
    await expect(
      page.getByRole('button', { name: 'Change or remove shortcuts' })
    ).toBeVisible();
    await expect(page.getByText('Default save', { exact: true })).toHaveCount(
      0
    );
  });
});

// KAN-256, KAN-1025. The list shows whatever Chrome bound to each view's
// command in THIS profile -- the manifest suggests ⌥⇧C and ⌥⇧F, and Chrome
// takes each only if free -- so the assertion is agreement with
// chrome.commands.getAll(), not a literal key. Both answers are honest: the
// key, or "Not set". The toolbar action suggests none, so a fresh profile
// lists no row for it.
test.describe('the shortcut list (KAN-256, KAN-1025)', () => {
  test('shows the bindings Chrome reports, and Change opens the shortcuts page', async ({
    context,
    extensionId,
  }) => {
    const page = await openQuickAccess(context, extensionId);
    const rows = page
      .getByTestId('shortcut-list')
      .locator('[data-shortcut-row]');
    await expect(rows).toHaveCount(2);

    const bound = await page.evaluate(async () => {
      const commands = await chrome.commands.getAll();
      const keyOf = (name: string) =>
        commands.find((c) => c.name === name)?.shortcut ?? '';
      // PREMISE: a fresh profile has no key for the toolbar action.
      if (keyOf('_execute_action') !== '') throw new Error('action key bound');
      return [keyOf('open-compact-view'), keyOf('open-full-view')];
    });
    const labels = [
      'Open or close the compact view',
      'Switch between your tab and the full view',
    ];
    for (const [i, key] of bound.entries()) {
      const row = rows.nth(i);
      await expect(row).toContainText(labels[i] ?? '');
      // One keycap per key, in Chrome's order.
      const caps = await row.locator('kbd').allTextContents();
      if (key) expect(caps.join('')).toBe(key.replace(/\+/g, ''));
      else await expect(row).toHaveText(`Not set${labels[i]}`);
    }
    // The manifest did declare them; whether Chrome honoured each is Chrome's.
    expect(
      Object.keys(
        (await page.evaluate(() => chrome.runtime.getManifest().commands)) ?? {}
      ).sort()
    ).toEqual(['_execute_action', 'open-compact-view', 'open-full-view']);

    const before = context.pages().length;
    await page
      .getByRole('button', { name: 'Change or remove shortcuts' })
      .click();
    await expect.poll(() => context.pages().length).toBe(before + 1);
    const opened = context.pages()[context.pages().length - 1];
    expect(opened.url()).toBe('chrome://extensions/shortcuts');
  });
});
