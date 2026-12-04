import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions } from './fixtures/seed';
import { FULL, FULL_VIEW_PATH, POPUP, openPage } from './fixtures/onboarding';

// KAN-1065. Scrolled to its end, a settings page leaves the same room under
// its last item as above its first. It used to leave 8px against 28.

// The gap from the pane's inner top to the first drawn thing at the start, and
// from the last drawn thing to the inner bottom at the end. The pane is cut
// short so every page scrolls, however little it holds.
const gaps = (page: Page) =>
  page.evaluate(async () => {
    const pane = document.querySelector<HTMLElement>(
      '[data-panel="settings-details"]'
    )!;
    pane.style.flexGrow = '0';
    pane.style.height = '100px';
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    const inner = () => {
      const top =
        pane.getBoundingClientRect().top +
        parseFloat(getComputedStyle(pane).borderTopWidth);
      return { top, bottom: top + pane.clientHeight };
    };
    // A leaf, a control, or anything with a border or a fill: what the eye sees.
    const drawn = () => {
      let top = Infinity;
      let bottom = -Infinity;
      for (const el of pane.querySelectorAll('*')) {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) continue;
        const cs = getComputedStyle(el);
        const seen =
          !el.children.length ||
          ['BUTTON', 'INPUT', 'svg'].includes(el.tagName) ||
          parseFloat(cs.borderTopWidth) > 0 ||
          parseFloat(cs.borderBottomWidth) > 0 ||
          cs.backgroundColor !== 'rgba(0, 0, 0, 0)';
        if (!seen || cs.visibility === 'hidden') continue;
        top = Math.min(top, r.top);
        bottom = Math.max(bottom, r.bottom);
      }
      return { top, bottom };
    };
    pane.scrollTop = 0;
    await frame();
    const start = drawn().top - inner().top;
    pane.scrollTop = pane.scrollHeight;
    await frame();
    return {
      start,
      end: inner().bottom - drawn().bottom,
      scrolls: pane.scrollHeight > pane.clientHeight,
    };
  });

for (const view of [
  { name: 'popup', path: 'index.html', ...POPUP },
  { name: 'full view', path: FULL_VIEW_PATH, ...FULL },
]) {
  test(`${view.name}: every settings page ends as far from the bottom as it starts from the top`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    const page = await openPage(context, extensionId, view.path, view);
    await page.locator('[aria-label="Settings"]').click();
    const rows = page.locator('[data-panel=settings-nav] button');
    // CONTROL: all ten rows are there, and every page is visited.
    await expect(rows).toHaveCount(10);
    const seen: Record<string, { start: number; end: number }> = {};
    for (let i = 0; i < 10; i++) {
      const name = (await rows.nth(i).getAttribute('aria-label'))!;
      await rows.nth(i).click();
      await page.waitForTimeout(300);
      const g = await gaps(page);
      // PREMISE: the cut-short pane scrolls, so it has an end to reach.
      expect(g.scrolls, name).toBe(true);
      seen[name] = { start: g.start, end: g.end };
    }
    for (const [name, g] of Object.entries(seen)) {
      // Shortcuts & gestures starts higher by design: its search field is pinned to the top.
      if (name !== 'Shortcuts & gestures')
        expect(g.start, `${name} start`).toBeCloseTo(28, 0);
      expect(g.end, `${name} end`).toBeCloseTo(28, 0);
      // Within 3px: a control's focus ring or a text line's leading.
      if (name !== 'Shortcuts & gestures')
        expect(
          Math.abs(g.end - g.start),
          `${name}: ${JSON.stringify(seen)}`
        ).toBeLessThanOrEqual(3);
    }
  });
}

// The end room joins only a page that already scrolls: the popup's Language
// page fits with less than 20px to spare, and must not start to scroll.
test('popup: a page that fits with little room to spare does not scroll', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await page.locator('[aria-label="Settings"]').click();
  await page.locator('button[aria-label="Language"]').click();
  await page.waitForTimeout(300);
  const fit = await page.evaluate(() => {
    const pane = document.querySelector<HTMLElement>(
      '[data-panel="settings-details"]'
    )!;
    const page = pane.firstElementChild!.getBoundingClientRect().height;
    return {
      spare: pane.clientHeight - 16 - page,
      scrolls: pane.scrollHeight > pane.clientHeight,
    };
  });
  // PREMISE: it fits, with less than the 20px end room to spare.
  expect(fit.spare).toBeGreaterThanOrEqual(0);
  expect(fit.spare).toBeLessThan(20);
  expect(fit.scrolls).toBe(false);
});
