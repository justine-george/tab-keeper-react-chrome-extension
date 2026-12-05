import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { FULL, POPUP, openPage } from './fixtures/onboarding';
import { localeStrings } from './fixtures/locales';
import { CHALK_THEME } from '../src/utils/constants/themePalettes';

// Chalk is a new install's theme (KAN-829); its secondary label gray, as getComputedStyle writes it.
const L2 = `rgb(${[1, 3, 5].map((i) => parseInt(CHALK_THEME.LABEL_L2_COLOR.slice(i, i + 2), 16)).join(', ')})`;

// KAN-1066, KAN-1071. The Settings rail is one panel, framed like the page
// beside it, holding three groups: Tab Keeper, Your data, Help. Each group has
// a heading, plain text just before its rows; the groups themselves draw no box.

const GROUPS = [
  {
    heading: 'Tab Keeper',
    rows: ['Display', 'Language', 'Quick access', 'Sessions'],
  },
  {
    heading: 'Your data',
    rows: ['Sync & backup', 'Import', 'Recently deleted'],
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

// Each direct child of the rail: a heading's text and type, or a group's row names and border.
const railChildren = (page: Page) =>
  page.locator('[data-panel=settings-nav]').evaluate((nav) =>
    [...nav.children].map((el) => {
      const cs = getComputedStyle(el);
      return {
        text: el.querySelector('button') ? '' : (el.textContent ?? ''),
        rows: [...el.querySelectorAll(':scope > button')].map((b) =>
          b.getAttribute('aria-label')
        ),
        border: parseFloat(cs.borderTopWidth),
        weight: cs.fontWeight,
        color: cs.color,
        size: parseFloat(cs.fontSize),
        transform: cs.textTransform,
        spacing: parseFloat(cs.letterSpacing),
        padTop: parseFloat(cs.paddingTop),
        textLeft: (() => {
          if (el.querySelector('button') || !el.firstChild) return null;
          const r = document.createRange();
          r.selectNodeContents(el);
          return r.getBoundingClientRect().left;
        })(),
      };
    })
  );

const frameOf = (page: Page) =>
  page.evaluate(() => {
    const nav = document.querySelector<HTMLElement>(
      '[data-panel=settings-nav]'
    )!;
    const panel = document.querySelector('[data-panel=settings-details]')!;
    const cs = getComputedStyle(nav);
    const n = nav.getBoundingClientRect();
    const p = panel.getBoundingClientRect();
    return {
      sides: [
        cs.borderTopWidth,
        cs.borderRightWidth,
        cs.borderBottomWidth,
        cs.borderLeftWidth,
      ].map(parseFloat),
      radius: parseFloat(cs.borderTopLeftRadius),
      bottomRadius: parseFloat(cs.borderBottomRightRadius),
      panelRadius: parseFloat(getComputedStyle(panel).borderTopLeftRadius),
      color: cs.borderTopColor,
      panelColor: getComputedStyle(panel).borderTopColor,
      top: n.top,
      bottom: n.bottom,
      panelTop: p.top,
      panelBottom: p.bottom,
      scrolls: nav.scrollHeight > nav.clientHeight + 1,
      // The bar's width, inside the frame: what the box gives up between its borders.
      bar:
        nav.offsetWidth -
        nav.clientWidth -
        parseFloat(cs.borderLeftWidth) -
        parseFloat(cs.borderRightWidth),
    };
  });

for (const [name, path, size] of VIEWS) {
  test(`${name}: one framed panel of three headed groups; the groups draw no box`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);

    const f = await frameOf(page);
    expect(f.sides, 'a border on every side').toEqual([1, 1, 1, 1]);
    expect(f.color, "the page panel's border colour").toBe(f.panelColor);
    expect(f.radius, "the page panel's corners").toBe(f.panelRadius);
    expect(f.bottomRadius).toBe(f.panelRadius);

    const kids = await railChildren(page);
    let at = 0;
    for (const g of GROUPS) {
      const heading = kids[at++];
      expect(heading.text, `${g.heading} heading`).toBe(g.heading);
      expect(heading.border, `${g.heading} heading has no border`).toBe(0);
      const group = kids[at++];
      expect(group.rows, `${g.heading} rows`).toEqual(g.rows);
      expect(group.border, `${g.heading} group draws no box`).toBe(0);
    }
    expect(kids).toHaveLength(6);

    // Each group is named by its heading, and holds its rows.
    for (const g of GROUPS) {
      const group = page.getByRole('group', { name: g.heading, exact: true });
      await expect(group, g.heading).toHaveCount(1);
      await expect(group.getByRole('button'), g.heading).toHaveCount(
        g.rows.length
      );
    }

    // Headings are text, not buttons.
    for (const g of GROUPS)
      await expect(
        page
          .locator('[data-panel=settings-nav]')
          .getByRole('button', { name: g.heading, exact: true }),
        g.heading
      ).toHaveCount(0);
  });

  // KAN-1071, his pick: no line between rows. A group holds only its rows, and none draws a rule.
  test(`${name}: no line runs between the rows`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);
    const groups = await page
      .locator('[data-panel=settings-nav] [role=group]')
      .evaluateAll((gs) =>
        gs.map((g) => ({
          others: [...g.children].filter((c) => c.tagName !== 'BUTTON').length,
          rules: [...g.querySelectorAll('button')].map((b) => {
            const cs = getComputedStyle(b);
            return (
              parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth)
            );
          }),
        }))
      );
    expect(groups).toHaveLength(3);
    for (const g of groups) {
      expect(g.others, 'only rows in a group').toBe(0);
      expect(
        g.rules.every((w) => w === 0),
        'no row draws a rule'
      ).toBe(true);
    }
  });

  // KAN-1071, his pick Caps. Small gray capitals, not weight: the popup keeps one weight (KAN-205).
  test(`${name}: a heading reads as a label, not a row, and a later one has a little more room`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, path, size);
    await openSettings(page);
    const kids = await railChildren(page);
    const headings = kids.filter((k) => k.textLeft !== null);
    const row = await page
      .locator('[data-panel=settings-nav] button[aria-label="Display"]')
      .evaluate((b) => {
        const cs = getComputedStyle(b.querySelector('span')!);
        return { weight: cs.fontWeight, size: parseFloat(cs.fontSize) };
      });
    expect(headings).toHaveLength(3);
    for (const h of headings) {
      expect(h.weight, `${h.text} in the rows' weight`).toBe(row.weight);
      expect(h.size, `${h.text} smaller than a row label`).toBeLessThan(
        row.size
      );
      expect(h.color, `${h.text} in the secondary label gray`).toBe(L2);
      expect(h.transform, h.text).toBe('uppercase');
      expect(h.spacing, h.text).toBeGreaterThan(0);
    }
    // 6px more room above each later heading than the first has at the frame's top.
    for (const h of headings.slice(1))
      expect(h.padTop - headings[0].padTop, h.text).toBe(6);
  });

  test(`${name}: every heading and row label starts where the Back label starts`, async ({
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
      expect(Math.abs(h.textLeft! - back), h.text).toBeLessThanOrEqual(0.5);
    const labels = await page
      .locator('[data-panel=settings-nav] [role=group] > button')
      .evaluateAll((bs) =>
        bs.map((b) => {
          const r = document.createRange();
          r.selectNodeContents(b);
          return {
            name: b.getAttribute('aria-label'),
            left: r.getBoundingClientRect().left,
          };
        })
      );
    expect(labels).toHaveLength(10);
    for (const l of labels)
      expect(Math.abs(l.left - back), l.name!).toBeLessThanOrEqual(0.5);
  });
}

// The frame and the page panel start and end on the same lines.
for (const [name, path, size] of VIEWS) {
  for (const root of [16, 24]) {
    test(`${name} at ${root}px: the frame starts and ends on the page panel's lines`, async ({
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
      await expect
        .poll(async () => {
          const f = await frameOf(page);
          return Math.max(
            Math.abs(f.top - f.panelTop),
            Math.abs(f.bottom - f.panelBottom)
          );
        })
        .toBeLessThanOrEqual(0.5);
      const f = await frameOf(page);
      // PREMISE: both are really drawn, below the header.
      expect(f.panelTop).toBeGreaterThan(40);
      expect(f.sides[2], 'the frame closes at the bottom').toBe(1);
    });
  }
}

// KAN-1071. The bar the popup's rail scrolls by sits inside the frame, as the page panel's does.
test('popup at 16px: the rail scrolls inside its frame, by a bar within its borders', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await openSettings(page);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '16px';
  });
  const f = await frameOf(page);
  // PREMISE: at 16px the rail overflows.
  expect(f.scrolls).toBe(true);
  expect(f.sides).toEqual([1, 1, 1, 1]);
});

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

// KAN-1071. The popup's rail scrolls; as it opens, its edge must fall on text,
// not in the gap above a group, or the list reads as complete. 20px text in
// French and Swedish still ends 37px above it.
const LANGS = [
  'en',
  'de',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'sv',
  'zh',
  'zh-TW',
];
for (const lang of LANGS)
  test(`popup, ${lang}: the rail opens with text at its bottom edge, at 16 and 24px`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, lang === 'en' ? {} : { language: lang });
    const page = await context.newPage();
    await page.setViewportSize(POPUP);
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await page
      .locator(
        `[aria-label="${localeStrings(lang)['Settings'] ?? 'Settings'}"]`
      )
      .first()
      .click();
    const nav = page.locator('[data-panel=settings-nav]');
    for (const root of [16, 24]) {
      await page.evaluate((px) => {
        document.documentElement.style.fontSize = `${px}px`;
      }, root);
      // Empty space between the last text in view and the frame's inside bottom edge; 0 when a line is cut.
      await expect
        .poll(
          () =>
            nav.evaluate((n) => {
              n.scrollTop = 0;
              const bottom =
                n.getBoundingClientRect().bottom -
                parseFloat(getComputedStyle(n).borderBottomWidth);
              const tops: number[] = [];
              const walk = document.createTreeWalker(n, NodeFilter.SHOW_TEXT);
              for (let t = walk.nextNode(); t; t = walk.nextNode()) {
                if (!t.textContent?.trim()) continue;
                const range = document.createRange();
                range.selectNodeContents(t);
                for (const r of range.getClientRects())
                  if (r.top < bottom) tops.push(Math.min(r.bottom, bottom));
              }
              return Math.round(bottom - Math.max(...tops));
            }),
          { message: `${root}px` }
        )
        .toBeLessThanOrEqual(16);
    }
  });
