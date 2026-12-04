import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1068. With a session open the middle column is framed (the card on top,
// the windows panel below). A search that matches nothing keeps a frame: one
// panel from the card's top edge to the windows panel's bottom edge.
test('a saved search with no match keeps the middle column framed', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);

  await page.getByRole('button', { name: 'Research' }).first().click();
  const card = page.locator('[data-panel="session-card"]');
  const windows = page.locator('[data-panel="windows"]');
  await expect(card).toBeVisible();
  await expect(windows).toBeVisible();
  const c = (await card.boundingBox())!;
  const w = (await windows.boundingBox())!;

  await page.getByPlaceholder('Search saved tabs').fill('zzz');
  const block = page.locator('[data-no-match]');
  await expect(block).toBeVisible();
  const frame = await block.evaluate((el) => {
    const p = el.parentElement!;
    const r = p.getBoundingClientRect();
    const cs = getComputedStyle(p);
    return {
      left: r.left,
      top: r.top,
      right: r.right,
      bottom: r.bottom,
      border: cs.borderTopWidth,
      radius: cs.borderTopLeftRadius,
    };
  });

  expect(frame.border).toBe('1px');
  expect(frame.radius).toBe('12px');
  expect(Math.abs(frame.left - c.x)).toBeLessThanOrEqual(1);
  expect(Math.abs(frame.right - (c.x + c.width))).toBeLessThanOrEqual(1);
  expect(Math.abs(frame.top - c.y)).toBeLessThanOrEqual(1);
  expect(Math.abs(frame.bottom - (w.y + w.height))).toBeLessThanOrEqual(1);
});
