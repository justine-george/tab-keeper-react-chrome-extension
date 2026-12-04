import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { FULL, POPUP, openPage } from './fixtures/onboarding';

// KAN-1066. The Import page's second section points to Sync & backup, where a backup file loads from.

for (const [name, path, size, root] of [
  ['popup', 'index.html', POPUP, 16],
  ['popup at 24px', 'index.html', POPUP, 24],
  ['full view', 'index.html?view=tab', FULL, 16],
] as const) {
  test(`${name}: the backup line's link opens Sync & backup, its rail row selected and in view`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await page.evaluate((px) => {
      document.documentElement.style.fontSize = `${px}px`;
    }, root);
    await page.locator('[aria-label="Settings"]').click();
    await page.locator('button[aria-label="Import"]').click();

    await expect(
      page.getByText('Tab Keeper backup', { exact: true })
    ).toBeVisible();
    const link = page.getByRole('button', {
      name: 'Sync & backup',
      exact: true,
    });
    // The line sits after Bookmarks and reads whole around the link.
    await expect(
      page.getByText('To load a backup file, go to Sync & backup.')
    ).toBeVisible();
    await link.last().click();

    // The Sync & backup page shows: its Backup section.
    await expect(page.getByText('Cloud data', { exact: true })).toBeVisible();
    const row = page
      .locator('[data-panel=settings-nav]')
      .locator('button[aria-label="Sync & backup"]');
    await expect
      .poll(() =>
        page.evaluate(() => {
          const nav = document.querySelector('[data-panel=settings-nav]')!;
          const btn = nav.querySelector('button[aria-label="Sync & backup"]')!;
          const n = nav.getBoundingClientRect();
          const b = btn.getBoundingClientRect();
          return b.top >= n.top - 0.5 && b.bottom <= n.bottom + 0.5;
        })
      )
      .toBe(true);
    // The selected row is the one drawn with the selection fill.
    const fills = await page
      .locator('[data-panel=settings-nav] button')
      .evaluateAll((bs) =>
        bs.map((b) => [
          b.getAttribute('aria-label'),
          getComputedStyle(b).backgroundColor,
        ])
      );
    const others = new Set(
      fills.filter(([n]) => n !== 'Sync & backup').map(([, c]) => c)
    );
    expect(others.size).toBe(1);
    expect(fills.find(([n]) => n === 'Sync & backup')![1]).not.toBe(
      [...others][0]
    );
    await expect(row).toBeVisible();
  });
}
