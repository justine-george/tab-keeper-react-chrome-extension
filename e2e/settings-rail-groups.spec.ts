import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { FULL, POPUP, openPage } from './fixtures/onboarding';

// KAN-1066. The Settings rail is three bordered boxes: Tab Keeper, Your data,
// Help. Your data and Help each have a heading, plain text just before the box.
// The first box draws none, so it starts on the page panel's line; it is still a named group.

const GROUPS = [
  {
    heading: 'Tab Keeper',
    shown: false,
    rows: ['Display', 'Language', 'Quick access', 'Sessions'],
  },
  {
    heading: 'Your data',
    shown: true,
    rows: ['Sync & backup', 'Import', 'Recently deleted'],
  },
  {
    heading: 'Help',
    shown: true,
    rows: ['Shortcuts & gestures', 'Tour & setup', 'About'],
  },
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
  test(`${name}: three bordered boxes of rows, the last two with a heading just before them`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);

    const kids = await railChildren(page);
    // The boxes, and a heading before each box that shows one.
    let at = 0;
    for (const g of GROUPS) {
      if (g.shown) {
        const heading = kids[at++];
        expect(heading.text, `${g.heading} heading`).toBe(g.heading);
        expect(heading.border, `${g.heading} heading has no border`).toBe(0);
      }
      const box = kids[at++];
      expect(box.rows, `${g.heading} rows`).toEqual(g.rows);
      expect(box.border, `${g.heading} box border`).toBeGreaterThan(0);
    }
    expect(kids).toHaveLength(at);
    expect(kids).toHaveLength(5);

    // Each box is a named group (the first by its label, the others by their heading), and holds its rows.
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

  test(`${name}: each shown heading starts where the Back label starts`, async ({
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
    expect(headings).toHaveLength(2);
    for (const h of headings)
      expect(Math.abs(h.textLeft! - back), h.text).toBeLessThanOrEqual(1);
  });
}

// The rail's first box and the page panel start on one line, as they did before the groups.
for (const [name, path, size] of VIEWS) {
  for (const root of [16, 24]) {
    test(`${name} at ${root}px: the first box starts on the page panel's line`, async ({
      context,
      extensionId,
    }) => {
      await seedSessions(context, buildContainer());
      await seedSettings(context, {});
      const page = await openPage(context, extensionId, path, size);
      await openSettings(page);
      await page.evaluate((px) => {
        document.documentElement.style.fontSize = `${px}px`;
      }, root);
      const tops = () =>
        page.evaluate(() => ({
          box: document
            .querySelector('[data-panel=settings-nav] > [role=group]')!
            .getBoundingClientRect().top,
          panel: document
            .querySelector('[data-panel=settings-details]')!
            .getBoundingClientRect().top,
        }));
      await expect
        .poll(async () => {
          const t = await tops();
          return Math.abs(t.box - t.panel);
        })
        .toBeLessThanOrEqual(0.5);
      const t = await tops();
      // PREMISE: both are really drawn, below the header.
      expect(t.panel).toBeGreaterThan(40);
    });
  }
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
