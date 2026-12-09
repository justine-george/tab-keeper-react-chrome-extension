import type { BrowserContext, Locator, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildSession } from './fixtures/seed';
import { seedOnce } from './fixtures/cloud';
import { waitForFontsLoaded } from './fixtures/fonts';
import { documentLanded } from './fixtures/landed';

// KAN-1107 (his pick F2). Empty on Recently deleted moves only the rows: they
// fade together, then the list closes out of sight. The heading, its text,
// Empty, the divider and the empty line hold their places, and Empty stays,
// unavailable, whenever the list is empty.

const DAY = 86_400_000;
const VIEW = { width: 1180, height: 820 };
const ABOUT =
  'Sessions deleted on this device are kept for 30 days, then permanently deleted.';
const NONE = 'No sessions deleted in the last 30 days.';
const DELETED = [
  'Kyoto trip',
  'Q4 product roadmap',
  'Apartment hunt',
  'Thesis sources',
  'Wedding playlist',
  'Grant application',
  'Sourdough recipes',
  'Bike repair',
];

const deletedRows = (page: Page): Locator =>
  page.getByTestId('recently-deleted-row');
const emptyButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Empty', exact: true });

test.beforeEach(async ({ context }) => {
  await seedOnce(context, [
    buildSession({ tabGroupId: 's-alpha', title: 'Alpha' }),
    buildSession({ tabGroupId: 's-bravo', title: 'Bravo' }),
  ]);
});

// Settings › Recently deleted in the full view, holding `count` deleted sessions.
async function openRecentlyDeleted(
  context: BrowserContext,
  extensionId: string,
  count: number,
  view = VIEW
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(view);
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await page.locator('[data-tour-anchor="save"]').waitFor();
  await page.getByRole('button', { name: 'Settings' }).click();
  await page
    .getByRole('button', { name: 'Recently deleted', exact: true })
    .click();
  await expect(page.getByText(ABOUT)).toBeVisible();
  if (count > 0) {
    const now = Date.now();
    await page.evaluate(
      async (list) => chrome.storage.local.set({ recentlyDeleted: list }),
      DELETED.slice(0, count).map((title, i) => ({
        session: buildSession({ tabGroupId: `gone-${i}`, title }),
        deletedAt: now - (i + 1) * DAY,
      }))
    );
    await expect(deletedRows(page)).toHaveCount(count);
  } else {
    await expect(page.getByText(NONE)).toBeVisible();
  }
  await waitForFontsLoaded(page);
  await page.mouse.move(2, 2);
  await documentLanded(page);
  return page;
}

// Marks what must hold still, by what it says, so main's markup is found too.
async function markParts(page: Page): Promise<void> {
  const column = page.locator('[data-recently-deleted-column]');
  const mark = (el: Locator, name: string) =>
    el.evaluate((e, name) => e.setAttribute('data-probe', name), name, {
      timeout: 5000,
    });
  await mark(column.getByText('Recently deleted', { exact: true }), 'heading');
  await mark(column.getByText(ABOUT, { exact: true }), 'about');
  await mark(emptyButton(page), 'empty');
  // The divider: the column's one element, buttons aside, with a top border.
  await column.evaluate((col) => {
    const line = [...col.querySelectorAll('*')].find(
      (el) =>
        el.closest('button') === null &&
        parseFloat(getComputedStyle(el).borderTopWidth) > 0
    );
    line?.setAttribute('data-probe', 'divider');
  });
}

const twoFrames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );

interface Frame {
  // [left, top, width, height] of each marked part ([left, top, width] of the
  // divider), null once it is gone.
  parts: Record<string, number[] | null>;
  aboutLines: number;
  dividerShown: boolean;
  // The empty line's [left, top, opacity as drawn], null while absent.
  line: number[] | null;
  // Each row's [top, height, opacity as drawn].
  rows: number[][];
  emptyOpacity: number;
}

// Every animation frame for `ms`: the marked parts, the empty line and the rows.
function sampleFrames(page: Page, ms: number): Promise<Frame[]> {
  return page.evaluate(
    ({ ms, none }) =>
      new Promise<Frame[]>((resolve) => {
        // Opacity as drawn: its own times every ancestor's.
        const drawn = (el: Element): number => {
          let o = 1;
          for (let e: Element | null = el; e; e = e.parentElement)
            o *= Number(getComputedStyle(e).opacity);
          return o;
        };
        const box = (el: Element | null): number[] | null => {
          if (el === null || !el.isConnected) return null;
          const r = el.getBoundingClientRect();
          return [r.left, r.top, r.width, r.height];
        };
        const probe = (name: string) =>
          document.querySelector(`[data-probe="${name}"]`);
        const frames: Frame[] = [];
        const end = performance.now() + ms;
        const tick = () => {
          const about = probe('about');
          const divider = probe('divider');
          const empty = probe('empty');
          const line =
            [...document.querySelectorAll('p')].find(
              (p) => p.textContent === none
            ) ?? null;
          const lineBox = box(line);
          frames.push({
            parts: {
              heading: box(probe('heading')),
              about: box(about),
              empty: box(empty),
              // Its line only: the box below it is the list, which closes.
              divider: box(divider)?.slice(0, 3) ?? null,
            },
            aboutLines:
              about === null
                ? NaN
                : Math.round(
                    about.getBoundingClientRect().height /
                      parseFloat(getComputedStyle(about).lineHeight)
                  ),
            dividerShown:
              divider !== null &&
              divider.isConnected &&
              parseFloat(getComputedStyle(divider).borderTopWidth) >= 1 &&
              !/rgba\(.*,\s*0\)$|transparent/.test(
                getComputedStyle(divider).borderTopColor
              ),
            line:
              line === null || lineBox === null
                ? null
                : [lineBox[0], lineBox[1], drawn(line)],
            rows: [
              ...document.querySelectorAll(
                '[data-testid="recently-deleted-row"]'
              ),
            ].map((r) => {
              const b = r.getBoundingClientRect();
              return [b.top, b.height, drawn(r)];
            }),
            emptyOpacity:
              empty === null || !empty.isConnected ? NaN : drawn(empty),
          });
          if (performance.now() < end) requestAnimationFrame(tick);
          else resolve(frames);
        };
        requestAnimationFrame(tick);
      }),
    { ms, none: NONE }
  );
}

async function pressEmptyThenDelete(page: Page): Promise<Locator> {
  await emptyButton(page).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await documentLanded(page);
  return dialog.getByRole('button', { name: 'Delete', exact: true });
}

const same = (a: number[] | null, b: number[] | null) =>
  a !== null &&
  b !== null &&
  a.length === b.length &&
  a.every((v, i) => Math.abs(v - b[i]) < 0.5);

// The boxes an emptied page settles on, to compare one emptied here with one opened empty.
async function emptyLayout(page: Page) {
  const frames = await sampleFrames(page, 0);
  const f = frames[frames.length - 1];
  return {
    parts: f.parts,
    aboutLines: f.aboutLines,
    dividerShown: f.dividerShown,
    line: f.line,
    emptyOpacity: f.emptyOpacity,
  };
}

test('Empty moves only the rows: the heading, its text, Empty, the divider and the empty line hold', async ({
  context,
  extensionId,
}) => {
  const page = await openRecentlyDeleted(context, extensionId, 4);
  await markParts(page);
  const before = (await sampleFrames(page, 0))[0];
  const del = await pressEmptyThenDelete(page);

  // Pressed through the settle (75 + 200 + ~530 ms).
  const sampling = sampleFrames(page, 1200);
  await del.click();
  const frames = await sampling;
  await documentLanded(page);

  expect(frames.length).toBeGreaterThan(30);
  for (const [i, f] of frames.entries()) {
    for (const part of ['heading', 'about', 'empty', 'divider'])
      expect(
        same(f.parts[part], before.parts[part]),
        `${part} at frame ${i}: ${f.parts[part]} vs ${before.parts[part]}`
      ).toBe(true);
    expect(f.aboutLines, `the text's lines at frame ${i}`).toBe(
      before.aboutLines
    );
    expect(f.dividerShown, `the divider at frame ${i}`).toBe(true);
    // A row still to be seen stays where it was.
    f.rows.forEach((r, k) => {
      if (r[2] > 0.01)
        expect(
          Math.abs(r[0] - before.rows[k][0]),
          `row ${k} at frame ${i}`
        ).toBeLessThan(0.5);
    });
  }
  // The empty line shows where it will stay, from its first frame on.
  const lines = frames.flatMap((f) => (f.line === null ? [] : [f.line]));
  expect(lines.length).toBeGreaterThan(0);
  const at = lines[lines.length - 1];
  for (const l of lines) expect(same(l.slice(0, 2), at.slice(0, 2))).toBe(true);

  await expect(deletedRows(page)).toHaveCount(0);
  await expect(page.getByText(NONE)).toBeVisible();
  const settled = await emptyLayout(page);
  expect(settled.line?.[2]).toBe(1);
  expect(same(settled.line?.slice(0, 2) ?? null, at.slice(0, 2))).toBe(true);
  await expect(emptyButton(page)).toHaveAttribute('aria-disabled', 'true');
  // Dimmed whole, its edge too: the button as drawn is fainter, not only its label.
  expect(settled.emptyOpacity).toBeLessThan(1);
});

test('the rows fade together, in place, at full height', async ({
  context,
  extensionId,
}) => {
  const page = await openRecentlyDeleted(context, extensionId, 4);
  const before = (await sampleFrames(page, 0))[0];
  const del = await pressEmptyThenDelete(page);

  // Every animation from the press on is held, then put a quarter of the way into the fade.
  await page.evaluate(() => {
    const held: Animation[] = [];
    Object.assign(window, { __held: held });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      ...args: Parameters<typeof animate>
    ) {
      const a = animate.apply(this, args);
      a.pause();
      held.push(a);
      return a;
    };
  });
  await del.click();
  const mid = 75 + 50;
  await page.evaluate((t) => {
    for (const a of (window as unknown as { __held: Animation[] }).__held)
      a.currentTime = t;
  }, mid);
  const f = (await sampleFrames(page, 0))[0];

  expect(f.rows).toHaveLength(4);
  const opacities = f.rows.map((r) => r[2]);
  for (const o of opacities) {
    expect(o).toBeGreaterThan(0.05);
    expect(o).toBeLessThan(0.95);
    expect(Math.abs(o - opacities[0])).toBeLessThan(0.001);
  }
  f.rows.forEach((r, k) => {
    expect(Math.abs(r[0] - before.rows[k][0])).toBeLessThan(0.5);
    expect(Math.abs(r[1] - before.rows[k][1])).toBeLessThan(0.5);
  });
  // The empty line waits for the rows to have gone.
  expect(f.line).toBeNull();

  // Let go: it ends emptied.
  await page.evaluate(() => {
    for (const a of (window as unknown as { __held: Animation[] }).__held)
      a.play();
  });
  await expect(deletedRows(page)).toHaveCount(0);
  await expect(page.getByText(NONE)).toBeVisible();
});

test('opened already empty, it looks as just emptied, and Empty does nothing', async ({
  context,
  extensionId,
}) => {
  const emptied = await openRecentlyDeleted(context, extensionId, 4);
  await (await pressEmptyThenDelete(emptied)).click();
  await expect(deletedRows(emptied)).toHaveCount(0);
  await documentLanded(emptied);
  await markParts(emptied);
  const after = await emptyLayout(emptied);

  const fresh = await openRecentlyDeleted(context, extensionId, 0);
  await markParts(fresh);
  const opened = await emptyLayout(fresh);

  for (const part of ['heading', 'about', 'empty', 'divider'])
    expect(
      same(opened.parts[part], after.parts[part]),
      `${part}: ${opened.parts[part]} vs ${after.parts[part]}`
    ).toBe(true);
  expect(opened.aboutLines).toBe(after.aboutLines);
  expect(opened.dividerShown).toBe(true);
  expect(same(opened.line, after.line)).toBe(true);
  expect(opened.emptyOpacity).toBeCloseTo(after.emptyOpacity, 3);

  const empty = emptyButton(fresh);
  await expect(empty).toHaveAttribute('aria-disabled', 'true');
  const b = await empty.boundingBox();
  if (b === null) throw new Error('Empty has no box');
  await fresh.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await twoFrames(fresh);
  await expect(fresh.getByRole('dialog')).toHaveCount(0);
  for (const key of ['Enter', 'Space']) {
    await empty.focus();
    await fresh.keyboard.press(key);
    await twoFrames(fresh);
    await expect(fresh.getByRole('dialog'), key).toHaveCount(0);
  }
});

for (const motion of ['full', 'reduce'] as const)
  test(`scrolled down in a short window, the section holds as the list closes, and gives the space back on the way up (${motion} motion)`, async ({
    context,
    extensionId,
  }) => {
    const short = { width: VIEW.width, height: 400 };
    const page = await openRecentlyDeleted(context, extensionId, 8, short);
    if (motion === 'reduce')
      await page.emulateMedia({ reducedMotion: 'reduce' });
    await markParts(page);
    const del = await pressEmptyThenDelete(page);
    // Behind the confirm, the settings pane scrolled to its end: the worst case,
    // as any shrink of the list would clamp the scroll.
    const scrolled = await page.evaluate(() => {
      let el = document.querySelector('[data-recently-deleted-column]');
      while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY))
        el = el.parentElement;
      if (el === null) return 0;
      el.setAttribute('data-probe', 'scroller');
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(40);
    await twoFrames(page);
    const before = (await sampleFrames(page, 0))[0];

    const sampling = sampleFrames(page, 1200);
    await del.click();
    const frames = await sampling;
    await documentLanded(page);
    await expect(deletedRows(page)).toHaveCount(0);

    for (const [i, f] of frames.entries())
      expect(
        same(f.parts.heading, before.parts.heading),
        `heading at frame ${i}: ${f.parts.heading} vs ${before.parts.heading}`
      ).toBe(true);

    const scroller = page.locator('[data-probe="scroller"]');
    const headingTop = async () =>
      (await sampleFrames(page, 0))[0].parts.heading?.[1] ?? NaN;
    const scrollBy = async (by: number) => {
      await scroller.evaluate((el, by) => (el.scrollTop += by), by);
      await twoFrames(page);
    };
    // On the way up the section moves only with the scroll.
    const top0 = await headingTop();
    await scrollBy(-40);
    expect(Math.abs((await headingTop()) - (top0 + 40))).toBeLessThan(0.5);
    // At the top nothing is held: the range is a page opened empty's.
    await scrollBy(-100_000);
    const range = await scroller.evaluate(
      (el) => el.scrollHeight - el.clientHeight
    );
    const fresh = await openRecentlyDeleted(context, extensionId, 0, short);
    const freshRange = await fresh.evaluate(() => {
      let el = document.querySelector('[data-recently-deleted-column]');
      while (el && !/auto|scroll/.test(getComputedStyle(el).overflowY))
        el = el.parentElement;
      return el === null ? NaN : el.scrollHeight - el.clientHeight;
    });
    expect(range).toBe(freshRange);
    expect(scrolled).toBeGreaterThan(freshRange + 40);
  });

test('with Reduce motion the clear is instant, and ends in the same layout', async ({
  context,
  extensionId,
}) => {
  const page = await openRecentlyDeleted(context, extensionId, 4);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await markParts(page);
  const before = (await sampleFrames(page, 0))[0];
  const del = await pressEmptyThenDelete(page);

  const sampling = sampleFrames(page, 500);
  await del.click();
  const frames = await sampling;
  await documentLanded(page);

  // Never partly faded: the rows are whole, then gone.
  for (const [i, f] of frames.entries()) {
    for (const r of f.rows) expect(r[2], `a row at frame ${i}`).toBe(1);
    for (const part of ['heading', 'about', 'empty', 'divider'])
      expect(
        same(f.parts[part], before.parts[part]),
        `${part}, frame ${i}`
      ).toBe(true);
  }
  expect(frames[frames.length - 1].rows).toHaveLength(0);
  const first = frames.find((f) => f.line !== null);
  expect(first?.line?.[2]).toBe(1);
  await expect(emptyButton(page)).toHaveAttribute('aria-disabled', 'true');
});

test('an Empty that fails leaves every row whole, and Empty available', async ({
  context,
  extensionId,
}) => {
  const page = await openRecentlyDeleted(context, extensionId, 4);
  const before = (await sampleFrames(page, 0))[0];
  const del = await pressEmptyThenDelete(page);
  await page.evaluate(() => {
    chrome.storage.local.remove = () => Promise.reject(new Error('quota'));
  });
  const logged = page.waitForEvent(
    'console',
    (m) => m.type() === 'error' && m.text().includes('could not empty')
  );

  await del.click();
  await logged;
  await documentLanded(page);

  const after = (await sampleFrames(page, 0))[0];
  expect(after.rows).toEqual(before.rows);
  expect(after.line).toBeNull();
  await expect(emptyButton(page)).not.toHaveAttribute('aria-disabled');
  await emptyButton(page).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});
