import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { FULL, POPUP, openPage } from './fixtures/onboarding';

// KAN-1066. The Settings rail is three headed boxes: Tab Keeper, Your data,
// Help. A heading is plain text just before its own bordered box.

const GROUPS = [
  { heading: 'Tab Keeper', rows: ['Display', 'Language', 'Quick access'] },
  {
    heading: 'Your data',
    rows: ['Sessions', 'Sync & backup', 'Import', 'Recently deleted'],
  },
  { heading: 'Help', rows: ['Shortcuts & gestures', 'Tour & setup', 'About'] },
];

const VIEWS = [
  ['popup', 'index.html', POPUP],
  ['full view', 'index.html?view=tab', FULL],
] as const;

async function openSettings(page: Page) {
  await page.locator('[aria-label="Settings"]').click();
  await expect(page.getByRole('button', { name: 'Go back' })).toBeVisible();
}

// Each direct child of the rail: a heading's text, or a box's row names and border.
const railChildren = (page: Page) =>
  page.locator('[data-panel=settings-nav]').evaluate((nav) =>
    [...nav.children].map((el) => ({
      text: el.querySelector('button') ? '' : (el.textContent ?? ''),
      rows: [...el.querySelectorAll(':scope > button')].map((b) =>
        b.getAttribute('aria-label')
      ),
      border: parseFloat(getComputedStyle(el).borderTopWidth),
      left: el.getBoundingClientRect().left,
      textLeft: (() => {
        if (el.querySelector('button') || !el.firstChild) return null;
        const r = document.createRange();
        r.selectNodeContents(el);
        return r.getBoundingClientRect().left;
      })(),
    }))
  );

for (const [name, path, size] of VIEWS) {
  test(`${name}: three headings, each just before its own bordered box of rows`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);

    const kids = await railChildren(page);
    expect(kids).toHaveLength(GROUPS.length * 2);
    GROUPS.forEach((g, i) => {
      const heading = kids[i * 2];
      const box = kids[i * 2 + 1];
      expect(heading.text, `heading ${i}`).toBe(g.heading);
      expect(heading.border, `heading ${i} has no border`).toBe(0);
      expect(box.rows, `${g.heading} rows`).toEqual(g.rows);
      expect(box.border, `${g.heading} box border`).toBeGreaterThan(0);
    });

    // Each box is a group named by its heading, and holds that heading's rows.
    for (const g of GROUPS) {
      const group = page.getByRole('group', { name: g.heading, exact: true });
      await expect(group, g.heading).toHaveCount(1);
      await expect(group.getByRole('button'), g.heading).toHaveCount(
        g.rows.length
      );
    }

    // Headings are text, not buttons.
    for (const g of GROUPS) {
      const inNav = page
        .locator('[data-panel=settings-nav]')
        .getByRole('button', { name: g.heading, exact: true });
      // "Help" heading has no button of that name either: its rows are Shortcuts, Tour, About.
      await expect(inNav, g.heading).toHaveCount(0);
    }
    await expect(
      page.getByRole('button', { name: 'Your data', exact: true })
    ).toHaveCount(0);
  });

  test(`${name}: each heading starts where the Back label starts`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);
    const back = (await page
      .getByRole('button', { name: 'Go back' })
      .getByText('Back', { exact: true })
      .boundingBox())!.x;
    const kids = await railChildren(page);
    const headings = kids.filter((k) => k.textLeft !== null);
    expect(headings).toHaveLength(3);
    for (const h of headings)
      expect(Math.abs(h.textLeft! - back), h.text).toBeLessThanOrEqual(1);
  });
}

test('popup at 24px: the rail scrolls as one column, its headings with it, and About can be pressed', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await openSettings(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '24px';
  });
  const nav = page.locator('[data-panel=settings-nav]');
  // PREMISE: at 24px the rail overflows, so the scroll below is real.
  const m = await nav.evaluate((el) => ({
    scrolls: el.scrollHeight > el.clientHeight + 1,
    overflowY: getComputedStyle(el).overflowY,
  }));
  expect(m.scrolls).toBe(true);
  expect(['auto', 'scroll']).toContain(m.overflowY);

  const headingTop = (text: string) =>
    nav.evaluate(
      (el, text) =>
        [...el.children]
          .find((c) => c.textContent === text && !c.querySelector('button'))!
          .getBoundingClientRect().top,
      text
    );
  const yourDataBefore = await headingTop('Your data');
  await nav.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  const yourDataAfter = await headingTop('Your data');
  expect(yourDataAfter).toBeLessThan(yourDataBefore - 20);

  // About, scrolled into view and pressed, opens its pane.
  await nav.getByRole('button', { name: 'About', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Rate Tab Keeper' })
  ).toBeVisible();
});
