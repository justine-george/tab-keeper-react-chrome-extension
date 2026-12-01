import type { BrowserContext, Locator, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { FULL, FULL_VIEW_PATH, POPUP, pageGround } from './fixtures/onboarding';
import { FULL_AT_HELLO, hello } from './fixtures/run';
import { channels } from './fixtures/pixels';
import {
  CHALK_THEME,
  CHARCOAL_THEME,
  type ThemeColors,
} from '../src/hooks/useThemeColors';
import { SOFT } from '../src/components/common/softArt';

// KAN-1053 on the real build at 2x: each picture's outline is as thick on top as on its sides (the defect
// was a top band painted over the outline's inner half), and the welcome's highlight sits evenly in its list.

test.use({ deviceScaleFactor: 2 });
const DPR = 2;

const THEMES: readonly (readonly [string, ThemeColors])[] = [
  ['Chalk', CHALK_THEME],
  ['Charcoal', CHARCOAL_THEME],
];

type Rgb = readonly [number, number, number];
// A scan from (x, y), `length` device pixels along (dx, dy).
interface Scan {
  x: number;
  y: number;
  dx: number;
  dy: number;
  length: number;
}

// Each scan's pixels, from ONE fresh screenshot decoded in the page.
async function scanPixels(page: Page, scans: Scan[]): Promise<Rgb[][]> {
  const png = (await page.screenshot()).toString('base64');
  const read = await page.evaluate(
    async ({ png, scans }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${png}`;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('no 2d context');
      ctx.drawImage(img, 0, 0);
      return scans.map((s) =>
        Array.from({ length: s.length }, (_, i) => {
          const [r, g, b] = ctx.getImageData(
            s.x + i * s.dx,
            s.y + i * s.dy,
            1,
            1
          ).data;
          return [r, g, b];
        })
      );
    },
    { png, scans }
  );
  return read.map((line) => line.map(([r, g, b]): Rgb => [r, g, b]));
}

// "Differs" is more than 6 levels in some channel, so anti-aliasing a level or two off still matches.
const LEVELS = 6;
const differs = (a: Rgb, b: Rgb) =>
  a.some((v, i) => Math.abs(v - b[i]) > LEVELS);

// How much of a pixel is the outline, 0 to 1, against the colour it was drawn over.
function coverage(p: Rgb, under: Rgb, outline: Rgb): number {
  const span = outline.map((v, i) => v - under[i]);
  const length = span.reduce((sum, v) => sum + v * v, 0);
  if (length === 0) return 0;
  const along = p.reduce((sum, v, i) => sum + (v - under[i]) * span[i], 0);
  return Math.min(1, Math.max(0, along / length));
}

// The outline's thickness on one scan, in device px: each pixel's share of it, summed. A count of pixels
// would not do: a band under a low-contrast outline (Charcoal) hides the anti-aliased pixels a plain side shows.
function outlineThickness(line: Rgb[], outline: Rgb): number {
  const outside = line[0];
  const inside = line[line.length - 1];
  const distance = (p: Rgb) =>
    Math.max(...p.map((v, i) => Math.abs(v - outline[i])));
  const peak = line.reduce(
    (best, p, i) => (distance(p) < distance(line[best]) ? i : best),
    0
  );
  const sum = line.reduce(
    (total, p, i) => total + coverage(p, i <= peak ? outside : inside, outline),
    0
  );
  return Math.round(sum * 10) / 10;
}

// From 3 CSS px outside the box's edge to 4.5 inside: an SVG stroke straddles the edge, an inset outline sits inside it.
const OUT_PX = 3;
const IN_PX = 4.5;
// The one outline width, SOFT.OUTLINE, in device px.
const OUTLINE_DEVICE_PX = SOFT.OUTLINE * DPR;

interface EdgeSamples {
  // Where along the top edge to scan down, as a share of the width.
  topAt: number;
  // Where along the sides to scan across, as a share of the height.
  sidesAt: number;
  // How far above the top edge to start, in CSS px, when something else is drawn 3 px above it.
  topFrom?: number;
  // How far, in device px, each edge may be from the outline's width; a seam under the outline costs about 0.3.
  tolerance?: number;
}

// The outline's device pixels on the box's top, left and right edges.
async function edgeThickness(
  page: Page,
  box: Locator,
  at: EdgeSamples,
  outlineHex: string
): Promise<{ top: number; left: number; right: number }> {
  await box.scrollIntoViewIfNeeded();
  const r = await box.evaluate((el) => {
    const b = el.getBoundingClientRect();
    return { left: b.left, right: b.right, top: b.top, height: b.height };
  });
  const width = r.right - r.left;
  const device = (css: number) => Math.round(css * DPR);
  const sideY = device(r.top + r.height * at.sidesAt);
  const topFrom = at.topFrom ?? OUT_PX;
  const sideLength = (OUT_PX + IN_PX) * DPR;
  const [top, left, right] = await scanPixels(page, [
    {
      x: device(r.left + width * at.topAt),
      y: device(r.top - topFrom),
      dx: 0,
      dy: 1,
      length: (topFrom + IN_PX) * DPR,
    },
    { x: device(r.left - OUT_PX), y: sideY, dx: 1, dy: 0, length: sideLength },
    {
      x: device(r.right + OUT_PX),
      y: sideY,
      dx: -1,
      dy: 0,
      length: sideLength,
    },
  ]);
  const outline = channels(outlineHex);
  return {
    top: outlineThickness(top, outline),
    left: outlineThickness(left, outline),
    right: outlineThickness(right, outline),
  };
}

function expectEven(
  edges: { top: number; left: number; right: number },
  what: string,
  tolerance = 0.5
) {
  console.log(
    `[outline] ${what}: top ${edges.top}, left ${edges.left}, right ${edges.right} device px`
  );
  // Every picture's outline is the one width, 1.5 CSS px, on every edge.
  for (const [edge, px] of Object.entries(edges)) {
    expect(
      Math.abs(px - OUTLINE_DEVICE_PX),
      `${what}: ${edge} is ${px}, not ${OUTLINE_DEVICE_PX}`
    ).toBeLessThanOrEqual(tolerance);
  }
  expect(
    Math.abs(edges.top - edges.left),
    `${what}: top vs left`
  ).toBeLessThanOrEqual(tolerance);
  expect(
    Math.abs(edges.top - edges.right),
    `${what}: top vs right`
  ).toBeLessThanOrEqual(tolerance);
}

// A full view narrow enough that Hello's picture shrinks its drawing to about half.
const NARROW_HELLO = { width: 420, height: 800 };

// The welcome's end frame, still: reduced motion, emulated before the app mounts.
async function openStillWelcome(
  context: BrowserContext,
  extensionId: string,
  theme: string
): Promise<Page> {
  await seedSettings(context, { cloudConsent: '', theme });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(POPUP);
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await expect(page.locator('[data-hero-frame="end"]')).toBeVisible();
  return page;
}

for (const [theme, palette] of THEMES) {
  test(`${theme}: the Default view full picture’s top edge is as thick as its sides`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, { theme });
    const page = await context.newPage();
    await page.setViewportSize(FULL);
    await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
    await page.locator('[aria-label="Settings"]').first().click();
    await page.locator('button[aria-label="Quick access"]').click();
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    const fullCard = page
      .getByRole('group', { name: 'Default view', exact: true })
      .getByRole('button')
      .nth(1);
    // The window's own outline, not its panes'.
    const window = fullCard.locator(
      '[data-art-part="chrome"] > g > rect[data-soft-part="outline"]'
    );
    expectEven(
      await edgeThickness(
        page,
        window,
        { topAt: 0.75, sidesAt: 0.6 },
        palette.PANEL_BORDER_COLOR
      ),
      `${theme} Default view full picture`
    );
  });

  test(`${theme}: the no-match picture’s top edge is as thick as its sides`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(
      context,
      buildContainer([buildSession({ tabGroupId: 's0', title: 'Alpha' })])
    );
    await seedSettings(context, { theme });
    const page = await context.newPage();
    await page.setViewportSize(POPUP);
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await page.locator('[data-saved-search] input').fill('zzz');
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    const window = page.locator(
      '[data-no-match] svg rect[data-soft-part="outline"]'
    );
    expectEven(
      await edgeThickness(
        page,
        window,
        { topAt: 0.5, sidesAt: 0.4 },
        palette.PANEL_BORDER_COLOR
      ),
      `${theme} no match`
    );
  });

  test(`${theme}: the empty state's front window’s top edge is as thick as its sides`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer([]));
    await seedSettings(context, { theme });
    const page = await context.newPage();
    await page.setViewportSize(POPUP);
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await page.locator('[data-empty-windows-picture]').waitFor();
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    // The front window is the second; its first rect has the window's box, wherever its outline is drawn.
    const front = page.locator(
      '[data-empty-windows-picture] > g:nth-of-type(2) > rect:first-of-type'
    );
    expectEven(
      await edgeThickness(
        page,
        front,
        { topAt: 0.5, sidesAt: 0.5 },
        palette.PANEL_BORDER_COLOR
      ),
      `${theme} empty state front window`
    );
  });

  test.describe(() => {
    test.use({ freshProfile: true });

    test(`${theme}: the welcome's window, app, tab and Save edges are as thick as their sides`, async ({
      context,
      extensionId,
    }) => {
      const page = await openStillWelcome(context, extensionId, theme);
      expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
      // Each scan clear of the box's contents: the window's top past its last tab, the app's sides through plain rows,
      // the tab's top past its line and below the window's outline (3 px above it), Save's top beside its plus.
      const boxes: [string, string, EdgeSamples][] = [
        [
          'window',
          '[data-hero-part="window"]',
          { topAt: 0.95, sidesAt: 0.85, tolerance: 0.2 },
        ],
        ['app pane', '[data-hero-part="app"]', { topAt: 0.5, sidesAt: 0.85 }],
        [
          'tab',
          '[data-hero-part="tab"] >> nth=0',
          { topAt: 0.9, sidesAt: 0.25, topFrom: 1 },
        ],
        ['Save', '[data-hero-part="save"]', { topAt: 0.25, sidesAt: 0.25 }],
      ];
      // At four sub-pixel phases: where it lands decides whether a band drawn inside the window's
      // outline left a light seam under it (its top 2.4 on CI's Linux, 2.7 here at two phases).
      for (const nudge of [0, 0.25, 0.5, 0.75]) {
        await page.addStyleTag({
          content: `[data-hero-drawing] { translate: 0 ${nudge}px; }`,
        });
        for (const [name, selector, at] of boxes) {
          expectEven(
            await edgeThickness(
              page,
              page.locator(selector),
              at,
              palette.PANEL_BORDER_COLOR
            ),
            `${theme} welcome ${name}, ${nudge} px down`,
            at.tolerance
          );
        }
      }
    });

    test(`${theme}: in a narrow Hello the shrunk welcome’s window and app outlines stay 1.5 px`, async ({
      context,
      extensionId,
    }) => {
      await seedSettings(context, {
        cloudConsent: 'declined',
        isAutoSync: false,
        setupState: 'done',
        hasOpenedFullView: true,
        firstRun: FULL_AT_HELLO,
        theme,
      });
      const page = await context.newPage();
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize(NARROW_HELLO);
      await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
      const drawing = hello(page).locator(
        '[data-hero-frame="end"] [data-hero-drawing]'
      );
      await expect(drawing).toBeVisible();
      expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
      // PREMISE: the drawing is shrunk, so an outline that shrank with it would read well under 3 device px.
      const scale = await drawing.evaluate((el) =>
        el instanceof HTMLElement
          ? el.getBoundingClientRect().width / el.offsetWidth
          : 1
      );
      console.log(`[outline] ${theme} narrow Hello: drawing at ${scale}`);
      expect(scale).toBeLessThan(0.75);
      const boxes: [string, string, EdgeSamples][] = [
        ['window', '[data-hero-part="window"]', { topAt: 0.95, sidesAt: 0.85 }],
        ['app pane', '[data-hero-part="app"]', { topAt: 0.5, sidesAt: 0.85 }],
      ];
      for (const [name, selector, at] of boxes) {
        expectEven(
          await edgeThickness(
            page,
            hello(page).locator(selector),
            at,
            palette.PANEL_BORDER_COLOR
          ),
          `${theme} narrow Hello welcome ${name}`
        );
      }
    });

    test(`${theme}: the welcome’s highlighted row clears the search and the next row evenly`, async ({
      context,
      extensionId,
    }) => {
      const page = await openStillWelcome(context, extensionId, theme);
      // Down the column through the rows' dots: the search, the highlight, then the next row's dot.
      const scan = await page.evaluate(() => {
        const mark = document.querySelector(
          '[data-hero-part="app"] svg:has([data-mark-part="shutter"])'
        );
        const dot = document.querySelector('[data-hero-part="row"] > span');
        if (mark === null || dot === null) throw new Error('no mark or dot');
        const d = dot.getBoundingClientRect();
        // From just under the app's mark, above the search, to past the dot.
        return {
          x: d.left + d.width / 2,
          top: mark.getBoundingClientRect().bottom + 2,
          bottom: d.bottom + 4,
        };
      });
      const [line] = await scanPixels(page, [
        {
          x: Math.round(scan.x * DPR),
          y: Math.round(scan.top * DPR),
          dx: 0,
          dy: 1,
          length: Math.round((scan.bottom - scan.top) * DPR),
        },
      ]);
      // The column's runs of paint on the ground: the search's two borders, the highlight, the dot.
      const ground = channels(palette.PRIMARY_COLOR);
      const runs: { start: number; end: number }[] = [];
      line.forEach((p, i) => {
        if (!differs(p, ground)) return;
        const last = runs[runs.length - 1];
        if (runs.length > 0 && last.end === i - 1) last.end = i;
        else runs.push({ start: i, end: i });
      });
      // PREMISE: the column crossed exactly those four.
      expect(runs, JSON.stringify(runs)).toHaveLength(4);
      const [, searchBottom, highlight, dot] = runs;
      const above = (highlight.start - searchBottom.end - 1) / DPR;
      const below = (dot.start - highlight.end - 1) / DPR;
      console.log(`[spacing] ${theme}: ${above} px above, ${below} px below`);
      expect(above).toBeGreaterThan(0);
      expect(Math.abs(above - below)).toBeLessThanOrEqual(1);
    });
  });
}
