import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, buildSession } from './fixtures/seed';
import { rgbToHex, rgb } from './fixtures/pixels';
import { CHALK_THEME } from '../src/hooks/useThemeColors';

// KAN-321 (spec O1, O1a, O1b) on the real artifact: resizing Open now in the
// tab view (`index.html?view=tab`). jsdom has no layout, so the widths, the
// grip sitting in the gap, a real pointer drag and its cursor, the first
// paint, and the two drag systems staying out of each other's way are only
// provable here.
//
// Widths (paneWidths.ts): the default is 600 at 1600, 540 at 1440, 444 at
// 1280 and 340 at 1100: an even split of what the list's default leaves (400
// at 1600, 360 at 1440, 356 at 1280 and narrower). A drag takes either pane
// right of the list down to 340px (KAN-868): at 1600 the range is 340..860,
// at 1100 340..404, so every side-by-side window has a grip. The saved
// session keeps the rest after the list.

const WIDE = { width: 1600, height: 900 };
const MEDIUM = { width: 1440, height: 900 };
const NARROW_SIDE_BY_SIDE = { width: 1280, height: 900 };
const NARROWEST_SIDE_BY_SIDE = { width: 1100, height: 900 };
const RAIL = { width: 1024, height: 768 };
const POPUP = { width: 790, height: 550 };

const VIEW_TAB = 'index.html?view=tab';

const OPEN_NOW = '[data-pane="open-now"]';
const DETAIL = '[data-pane="detail"]';
const GRIP = '[data-resize-grip]';

// Marks a profile as seeded, so the seed below runs once and never again.
const SEEDED_MARK = 'e2eOpenNowResizeSeeded';

// ---- Pages and seeds ---------------------------------------------------------

async function openPage(
  context: BrowserContext,
  extensionId: string,
  path: string,
  viewport: { width: number; height: number }
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  await page.goto(`chrome-extension://${extensionId}/${path}`);
  // Barrier: goto resolves before React mounts. "Sort sessions" is in the
  // header of both the popup and the tab view.
  await page.getByRole('button', { name: 'Sort sessions' }).waitFor();
  return page;
}

async function reload(page: Page): Promise<void> {
  await page.reload();
  // The same barrier as openPage: reload resolves before React mounts too.
  await page.getByRole('button', { name: 'Sort sessions' }).waitFor();
}

// The saved session: one window of eight tabs, selected, so its rows sit
// side by side with Open now. Ids are the rows' drag ids.
const SAVED_IDS = [
  'saved-0',
  'saved-1',
  'saved-2',
  'saved-3',
  'saved-4',
  'saved-5',
  'saved-6',
  'saved-7',
];
const SAVED = buildSession({
  tabGroupId: 'resize',
  title: 'Resize session',
  isSelected: true,
  tabCount: SAVED_IDS.length,
  windows: [
    {
      windowId: 'w0',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: SAVED_IDS.length,
      title: 'Saved window',
      tabs: SAVED_IDS.map((tabId, i) => ({
        tabId,
        favicon: '',
        title: `Saved tab ${i}`,
        url: `https://saved-${i}.test/`,
      })),
    },
  ],
});
const SEEDED_CONTAINER = {
  ...buildContainer([SAVED]),
  selectedTabGroupId: SAVED.tabGroupId,
};

// Seeds the session and settings ONCE per profile. seed.ts's seeds are init
// scripts that re-run on every navigation and reload, so they would put back
// the width a drag saved (test 3 would pass a reload that lost it), and
// rewrite the session (making "unchanged" vacuous). The settings are merged
// over what the fixture's cloud-consent seed already wrote.
async function seedOnce(
  context: BrowserContext,
  settings: Record<string, unknown>
): Promise<void> {
  await context.addInitScript(
    ({ sessions, settings, mark }) => {
      try {
        if (window.localStorage.getItem(mark) !== null) return;
        const prior = window.localStorage.getItem('settingsData');
        const parsed: unknown = prior === null ? {} : JSON.parse(prior);
        const base =
          typeof parsed === 'object' && parsed !== null ? parsed : {};
        const wanted: unknown = JSON.parse(settings);
        const extra =
          typeof wanted === 'object' && wanted !== null ? wanted : {};
        window.localStorage.setItem(
          'settingsData',
          JSON.stringify({ ...base, ...extra })
        );
        window.localStorage.setItem('tabContainerData', sessions);
        window.localStorage.setItem(mark, '1');
      } catch {
        // Storage blocked; the assertions say so more clearly.
      }
    },
    {
      sessions: JSON.stringify(SEEDED_CONTAINER),
      settings: JSON.stringify({
        foldSavedSessionInTabView: false,
        ...settings,
      }),
      mark: SEEDED_MARK,
    }
  );
}

// ---- Measuring ---------------------------------------------------------------

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

// The first element matching `selector`, measured; null when there is none.
const boxOf = (page: Page, selector: string): Promise<Box | null> =>
  page.evaluate((sel: string) => {
    const el = document.querySelector(sel);
    if (el === null) return null;
    const r = el.getBoundingClientRect();
    return {
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
      width: r.width,
      height: r.height,
    };
  }, selector);

async function need(page: Page, selector: string): Promise<Box> {
  const box = await boxOf(page, selector);
  if (box === null) throw new Error(`nothing matches ${selector}`);
  return box;
}

const widthOf = async (page: Page, selector: string): Promise<number> =>
  Math.round((await need(page, selector)).width);

// Waits for Open now to be drawn `width` wide.
async function expectOpenNow(page: Page, width: number): Promise<void> {
  await expect
    .poll(() => widthOf(page, OPEN_NOW), {
      message: `Open now never became ${width}px wide`,
    })
    .toBe(width);
}

// The width this device stored: a number, or null for the default (an
// absent key is the default too). Anything else would be a garbage value.
const storedWidth = (page: Page): Promise<number | null | 'garbage'> =>
  page.evaluate(() => {
    const raw = window.localStorage.getItem('settingsData');
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return 'garbage';
    if (!('openNowWidth' in parsed)) return null;
    const width = parsed.openNowWidth;
    if (width === null || width === undefined) return null;
    return typeof width === 'number' ? width : 'garbage';
  });

const storedSessions = (page: Page): Promise<string | null> =>
  page.evaluate(() => window.localStorage.getItem('tabContainerData'));

// The saved window's tab order as stored.
const storedTabOrder = (page: Page): Promise<string[]> =>
  page.evaluate((id) => {
    const raw = window.localStorage.getItem('tabContainerData');
    if (raw === null) return [];
    // Each step read as unknown and checked: the stored JSON is data.
    const field = (value: unknown, key: string): unknown =>
      typeof value === 'object' && value !== null && key in value
        ? Object.getOwnPropertyDescriptor(value, key)?.value
        : undefined;
    const list = (value: unknown): unknown[] =>
      Array.isArray(value) ? value : [];
    const session = list(field(JSON.parse(raw), 'tabGroups')).find(
      (group) => field(group, 'tabGroupId') === id
    );
    const firstWindow = list(field(session, 'windows'))[0];
    return list(field(firstWindow, 'tabs')).flatMap((tab) => {
      const tabId = field(tab, 'tabId');
      return typeof tabId === 'string' ? [tabId] : [];
    });
  }, SAVED.tabGroupId);

// The grip's centre: where a user presses it.
async function gripCentre(page: Page): Promise<{ x: number; y: number }> {
  const grip = await need(page, GRIP);
  return {
    x: (grip.left + grip.right) / 2,
    y: (grip.top + grip.bottom) / 2,
  };
}

// Presses the grip, moves by `dx` in steps (negative is left, which widens
// Open now), and releases unless told not to.
async function dragGrip(
  page: Page,
  dx: number,
  { release = true, dy = 0 }: { release?: boolean; dy?: number } = {}
): Promise<{ x: number; y: number }> {
  const from = await gripCentre(page);
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps: 20 });
  if (release) await page.mouse.up();
  return { x: from.x + dx, y: from.y + dy };
}

const rootHas = (page: Page, name: string): Promise<boolean> =>
  page.evaluate((n) => document.documentElement.hasAttribute(n), name);

declare global {
  interface Window {
    __rootFlagLog?: string[];
    __openNowFirstWidths?: { at: string; width: number }[];
    __settingsWrites?: (number | null | 'garbage')[];
    __previewOf?: (pane: string, ids: string[]) => Preview;
    __previewAtRelease?: Preview | null;
    __releaseX?: number | null;
  }
}

// Records every change to the two root drag flags from now on, in order, as
// "name=value" ("name=null" when removed). A poll can miss a flag that came
// and went between two reads; this cannot.
async function watchRootFlags(page: Page): Promise<void> {
  await page.evaluate(() => {
    const log: string[] = [];
    window.__rootFlagLog = log;
    new MutationObserver((records) => {
      for (const record of records) {
        const name = record.attributeName;
        if (name === null) continue;
        log.push(`${name}=${document.documentElement.getAttribute(name)}`);
      }
    }).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-dragging', 'data-resizing'],
    });
  });
}

const rootFlagLog = (page: Page): Promise<string[]> =>
  page.evaluate(() => window.__rootFlagLog ?? []);

// Records every settingsData write's openNowWidth from now on, so "saved
// once" can be counted rather than inferred from the final value.
async function watchSettingsWrites(page: Page): Promise<void> {
  await page.evaluate(() => {
    const writes: (number | null | 'garbage')[] = [];
    window.__settingsWrites = writes;
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === 'settingsData') {
        const parsed: unknown = JSON.parse(value);
        const width =
          typeof parsed === 'object' &&
          parsed !== null &&
          'openNowWidth' in parsed
            ? parsed.openNowWidth
            : null;
        writes.push(
          width === null || typeof width === 'number' ? width : 'garbage'
        );
      }
      original.call(this, key, value);
    };
  });
}

const settingsWrites = (page: Page): Promise<(number | null | 'garbage')[]> =>
  page.evaluate(() => window.__settingsWrites ?? []);

// The computed cursor of whatever is at a point: what the user sees there.
const cursorAt = (page: Page, x: number, y: number): Promise<string | null> =>
  page.evaluate(
    ({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return el === null ? null : getComputedStyle(el).cursor;
    },
    { x, y }
  );

const centreOf = async (target: Locator) => {
  const box = await target.boundingBox();
  if (box === null) throw new Error('the target has no box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
};

const savedRow = (page: Page, id: string): Locator =>
  page.locator(`${DETAIL} [data-drag-row-id="${id}"]`);

const foldButton = (page: Page) =>
  page.getByRole('button', {
    name: 'Give Currently open the full width',
    exact: true,
  });

// ---- Row drags: where the user pointed -------------------------------------

// The drag as the user sees it: the held row, and how many of the list's
// other rows sit above the landing slot once every row has reached its
// commanded place. The list is `ids`, in order, inside `pane`.
interface Preview {
  held: string | null;
  index: number | null;
}

// Installs, in the page, the one reading of the preview every assertion uses.
// Positions are COMMANDED ones: a row's box, minus the part of its transform
// still easing, plus the transform it was told to take (open-now-drag.spec).
async function installPreviewReader(page: Page): Promise<void> {
  await page.evaluate(() => {
    const commanded = (el: HTMLElement) =>
      Number(/translateY\((-?[\d.]+)px\)/.exec(el.style.transform)?.[1] ?? 0);
    const current = (el: HTMLElement) =>
      new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top - current(el) + commanded(el) + r.height / 2;
    };
    window.__previewOf = (pane, ids) => {
      const rows = ids.flatMap((id) => {
        const el = document.querySelector<HTMLElement>(
          `${pane} [data-drag-row-id="${id}"]`
        );
        return el === null ? [] : [el];
      });
      const held = rows.find((row) => row.hasAttribute('data-drag-held'));
      if (held === undefined) return { held: null, index: null };
      const heldId = held.getAttribute('data-drag-row-id');
      const slot = held.querySelector('[data-drag-landing-slot]');
      if (slot === null) return { held: heldId, index: null };
      const box = slot.getBoundingClientRect();
      const c = (box.top + box.bottom) / 2;
      const index = rows.filter(
        (row) => row !== held && centre(row) < c
      ).length;
      return { held: heldId, index };
    };
  });
}

const previewNow = (page: Page, pane: string, ids: string[]) =>
  page.evaluate(({ pane, ids }) => window.__previewOf?.(pane, ids) ?? null, {
    pane,
    ids,
  });

// Releases, reading the preview at the instant of release in a capture-phase
// pointerup, before the engine's own handler (window-drag.spec's recipe).
async function releaseReadingPreview(
  page: Page,
  pane: string,
  ids: string[]
): Promise<Preview> {
  await page.evaluate(
    ({ pane, ids }) => {
      window.__previewAtRelease = null;
      window.addEventListener(
        'pointerup',
        () => {
          window.__previewAtRelease = window.__previewOf?.(pane, ids) ?? null;
        },
        { capture: true, once: true }
      );
    },
    { pane, ids }
  );
  await page.mouse.up();
  const preview = await page.evaluate(() => window.__previewAtRelease ?? null);
  if (preview === null) throw new Error('nothing recorded at release');
  return preview;
}

// Presses a row and moves past the activation distance, then requires that
// a row is held.
async function pickUp(page: Page, row: Locator) {
  const { box } = await centreOf(row);
  const x = box.x + 60;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + 10, { steps: 3 });
  await expect
    .poll(
      () => page.evaluate(() => !!document.querySelector('[data-drag-held]')),
      {
        message: 'the row was never picked up',
        timeout: 3000,
      }
    )
    .toBe(true);
  return { x, y: y + 10 };
}

// Every drag row's commanded and current offset, the landing slot's top, and
// how many transitions are still running on the rows: one sample of what a
// user pausing to aim would see.
const dragLayoutSample = (page: Page) =>
  page.evaluate(() => {
    const rows = [
      ...document.querySelectorAll<HTMLElement>('[data-drag-row-id]'),
    ];
    const offsets = rows.map(
      (row) =>
        `${row.style.transform}|${new DOMMatrixReadOnly(
          getComputedStyle(row).transform
        ).m42.toFixed(2)}`
    );
    const slot = document.querySelector('[data-drag-landing-slot]');
    const running = document.getAnimations().filter((animation) => {
      const effect = animation.effect;
      return (
        animation.playState === 'running' &&
        effect instanceof KeyframeEffect &&
        effect.target instanceof Element &&
        effect.target.closest('[data-drag-row-id]') !== null
      );
    }).length;
    return {
      layout: JSON.stringify([
        offsets,
        slot?.getBoundingClientRect().top ?? null,
      ]),
      running,
    };
  });

// Moves with the row held, then waits until the rows have eased to their
// commanded places (rows ease over DURATION.MOVE): no transition running on
// any drag row, and two consecutive samples reading the same layout.
async function moveHeld(page: Page, x: number, y: number) {
  await page.mouse.move(x, y, { steps: 10 });
  let previous = '';
  await expect
    .poll(
      async () => {
        const { layout, running } = await dragLayoutSample(page);
        const settled = running === 0 && layout === previous;
        previous = layout;
        return settled;
      },
      { message: 'the rows never settled', intervals: [50] }
    )
    .toBe(true);
}

// Where the saved list's scrolling pane is, and whether it scrolls.
const detailScroll = (page: Page) =>
  page.evaluate((first) => {
    let el =
      document.querySelector(
        `[data-pane="detail"] [data-drag-row-id="${first}"]`
      )?.parentElement ?? null;
    while (el && !['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
      el = el.parentElement;
    if (el === null) return null;
    return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
  }, SAVED_IDS[0]);

// What a row drag passing over the grip observed there, and how it ended.
interface OverTheGrip {
  gripHovered: boolean;
  markColour: string;
  markHeight: number;
  inkShape: string;
  inkTransitions: number;
  gripCursor: string;
  openNowWidth: number;
  resizingMidDrag: boolean;
  preview: Preview;
}

// Test 8 and test 10's gesture: pick up saved-5, carry it across the grip
// (resting there, pointer over the chip), then back into the list to aim
// just inside saved-1's top edge, and release.
// `linger`: how long to rest over the grip before reading it (KAN-791: past
// the line's 300ms hover delay, so an absent line is not just a late one).
async function dragSavedRowOverTheGrip(
  page: Page,
  { linger = 0 }: { linger?: number } = {}
): Promise<OverTheGrip> {
  await installPreviewReader(page);
  const start = await pickUp(page, savedRow(page, 'saved-5'));
  const grip = await gripCentre(page);

  // Over the grip's mark (KAN-747, three dots since KAN-790), at its centre.
  await moveHeld(page, grip.x, grip.y);
  if (linger > 0) await page.waitForTimeout(linger);
  const over = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    const mark = el?.querySelector(':scope > span') ?? null;
    return {
      gripHovered: el?.matches(':hover') ?? false,
      markColour: mark === null ? '' : getComputedStyle(mark).color,
      markHeight: mark === null ? 0 : mark.getBoundingClientRect().height,
      // KAN-1099 G1. The dots' ink, and any melt running or waiting out
      // its delay.
      inkShape: (() => {
        const ink =
          el === null
            ? []
            : Array.from(el.querySelectorAll(':scope > span > b > i'), (i) =>
                i.getBoundingClientRect()
              );
        if (ink.length !== 3) return '';
        const apart = ink.every((r, k) => k === 0 || r.top > ink[k - 1].bottom);
        return apart && ink.every((r) => r.height < 5) ? 'dots' : 'melted';
      })(),
      inkTransitions:
        el === null
          ? -1
          : Array.from(el.querySelectorAll(':scope > span > b > i')).flatMap(
              (i) => i.getAnimations()
            ).length,
      gripCursor: el === null ? '' : getComputedStyle(el).cursor,
      resizingMidDrag: document.documentElement.hasAttribute('data-resizing'),
    };
  }, GRIP);
  const openNowWidth = await widthOf(page, OPEN_NOW);

  // Back into the list, aimed just inside saved-1's top edge.
  const target = (await centreOf(savedRow(page, 'saved-1'))).box;
  await moveHeld(page, start.x, target.y + 6);
  const preview = await releaseReadingPreview(page, DETAIL, SAVED_IDS);
  return { ...over, openNowWidth, preview };
}

// ---- Open now rows (test 9) --------------------------------------------------

const dataUrl = (title: string) =>
  `data:text/html,${encodeURIComponent(`<title>${title}</title>`)}`;

// A window the browser opens, unfocused so the tab view stays in front, with
// one tab per title, in order.
async function openWindow(
  worker: Worker,
  titles: string[]
): Promise<{ windowId: number; tabIds: number[] }> {
  const opened = await worker.evaluate(async (urls: string[]) => {
    const win = await chrome.windows.create({ focused: false, url: urls });
    const tabIds = (win?.tabs ?? []).flatMap((tab) =>
      tab.id === undefined ? [] : [tab.id]
    );
    if (win?.id === undefined || tabIds.length !== urls.length) return null;
    return { windowId: win.id, tabIds };
  }, titles.map(dataUrl));
  if (opened === null) throw new Error('Chrome gave no window or tab ids');
  return opened;
}

const chromeOrder = (worker: Worker, windowId: number): Promise<number[]> =>
  worker.evaluate(
    async (windowId) =>
      (await chrome.tabs.query({ windowId })).flatMap((tab) =>
        tab.id === undefined ? [] : [tab.id]
      ),
    windowId
  );

// Open now's scrolling pane, and whether it scrolls.
const openNowScroll = (page: Page) =>
  page.evaluate(() => {
    let el =
      document.querySelector('[data-open-window-id]')?.parentElement ?? null;
    while (el && !['auto', 'scroll'].includes(getComputedStyle(el).overflowY))
      el = el.parentElement;
    if (el === null) return null;
    return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight };
  });

// ---- The tests ---------------------------------------------------------------

test.describe('resizing Open now (KAN-321 O1, O1a)', () => {
  test('1. a drag on the grip widens the real column, and saves only on release', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    // The first frames Open now is drawn in, recorded from before the app's
    // own scripts run: the width must be right on first paint, never a 0px
    // (or unresolved) track that snaps a frame later.
    await context.addInitScript(() => {
      const widths: { at: string; width: number }[] = [];
      window.__openNowFirstWidths = widths;
      const read = () => {
        const el = document.querySelector('[data-pane="open-now"]');
        return el === null ? null : el.getBoundingClientRect().width;
      };
      const observer = new MutationObserver(() => {
        const width = read();
        if (width === null) return;
        widths.push({ at: 'inserted', width });
        observer.disconnect();
      });
      observer.observe(document, { childList: true, subtree: true });
      const frame = () => {
        const width = read();
        if (width !== null) widths.push({ at: 'frame', width });
        if (widths.filter((w) => w.at === 'frame').length < 3)
          requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);

    // PREMISES. The default at 1600, nothing stored, and the grip centred in
    // the gap (KAN-747): Open now's own 8px padding, inside its left edge.
    await expectOpenNow(page, 600);
    expect(await storedWidth(page)).toBeNull();
    const firstWidths = await page.evaluate(
      () => window.__openNowFirstWidths ?? []
    );
    expect(firstWidths.length).toBeGreaterThan(0);
    expect(firstWidths.map((w) => Math.round(w.width))).toEqual(
      firstWidths.map(() => 600)
    );
    const line = await need(page, OPEN_NOW);
    const grip = await gripCentre(page);
    expect(Math.abs(grip.x - (line.left + 4))).toBeLessThanOrEqual(1);

    // At rest a saved row shows its own cursor; mid-drag it must not.
    const row = await centreOf(savedRow(page, 'saved-2'));
    expect(await cursorAt(page, row.x, row.y)).toBe('pointer');

    const end = await dragGrip(page, -100, { release: false });
    await expectOpenNow(page, 700);
    // Mid-drag: nothing saved yet (O1a: saved on release), the root flag is
    // set, and a row under a straying pointer shows the resize cursor.
    expect(await storedWidth(page)).toBeNull();
    expect(await rootHas(page, 'data-resizing')).toBe(true);
    expect(await cursorAt(page, row.x, row.y)).toBe('col-resize');
    await page.mouse.up();

    await expect.poll(() => storedWidth(page)).toBe(700);
    await expectOpenNow(page, 700);
    expect(await rootHas(page, 'data-resizing')).toBe(false);
    const detail = await need(page, DETAIL);
    const openNow = await need(page, OPEN_NOW);
    expect(Math.abs(detail.right - openNow.left)).toBeLessThanOrEqual(1);
    // The grip followed the gap, 4px inside Open now's edge (KAN-747), and
    // the pointer with it.
    expect(
      Math.abs((await gripCentre(page)).x - (openNow.left + 4))
    ).toBeLessThanOrEqual(1);
    expect(Math.abs(end.x - (openNow.left + 4))).toBeLessThanOrEqual(1);
  });

  // KAN-334. Chrome's own layout: the window narrows under a held press, and the width saved is the one chosen.
  for (const movedAfter of [false, true]) {
    test(`1b. a window narrowed mid-drag saves the width chosen (a move after it: ${movedAfter})`, async ({
      context,
      extensionId,
    }) => {
      await seedOnce(context, {});
      const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
      await expectOpenNow(page, 600);
      const grip = await page.locator(GRIP).boundingBox();
      if (grip === null) throw new Error('no grip');
      const x = grip.x + grip.width / 2;
      await page.mouse.move(x, 300);
      await page.mouse.down();
      await page.mouse.move(x - 122, 300, { steps: 4 });
      await expectOpenNow(page, 722);

      await page.setViewportSize(NARROW_SIDE_BY_SIDE);
      await expectOpenNow(page, 584);
      if (movedAfter) await page.mouse.move(x - 122, 310);
      await page.mouse.up();

      await expect.poll(() => storedWidth(page)).toBe(722);
      await expectOpenNow(page, 584);
      await page.setViewportSize(WIDE);
      await expectOpenNow(page, 722);
    });
  }

  // KAN-333 with real touches: a second finger on the grip neither moves the width nor ends the drag.
  test('1c. a second touch on the grip changes nothing, and the first finger finishes the drag', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setTouchEmulationEnabled', {
      enabled: true,
      maxTouchPoints: 2,
    });
    const grip = await page.locator(GRIP).boundingBox();
    if (grip === null) throw new Error('no grip');
    const x = grip.x + grip.width / 2;
    const touch = (
      type: 'touchStart' | 'touchMove' | 'touchEnd',
      touchPoints: { x: number; y: number; id: number }[]
    ) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });

    await touch('touchStart', [{ x, y: 300, id: 1 }]);
    for (let step = 1; step <= 6; step += 1) {
      await touch('touchMove', [{ x: x - step * 20, y: 300, id: 1 }]);
    }
    await expectOpenNow(page, 720);

    const first = { x: x - 120, y: 300, id: 1 };
    await touch('touchStart', [first, { x: x - 120, y: 340, id: 2 }]);
    await touch('touchMove', [
      { ...first, x: x - 125 },
      { x: x - 120, y: 340, id: 2 },
    ]);
    await expectOpenNow(page, 725);
    // The second finger lifts, left out of the touches still down: the drag goes on.
    await touch('touchMove', [{ ...first, x: x - 125 }]);
    expect(await storedWidth(page)).toBeNull();
    await touch('touchMove', [{ ...first, x: x - 130 }]);
    await expectOpenNow(page, 730);

    await touch('touchEnd', []);
    await expect.poll(() => storedWidth(page)).toBe(730);
  });

  test('2. the drag stops at its limits, both panes keep 340px, and a release outside the window still ends it', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    const separator = page.getByRole('separator', {
      name: 'Resize the Currently open panel',
    });
    await expect(separator).toHaveAttribute('aria-valuemin', '340');
    await expect(separator).toHaveAttribute('aria-valuemax', '860');

    // 400px left at 1600: the max, 860, leaves the saved session its 340.
    await dragGrip(page, -400);
    await expectOpenNow(page, 860);
    expect(await widthOf(page, DETAIL)).toBe(340);
    await expect.poll(() => storedWidth(page)).toBe(860);

    // Far right (600px from 860 would be 260): stops at the min, 340.
    await dragGrip(page, 600);
    await expectOpenNow(page, 340);
    expect(await widthOf(page, DETAIL)).toBe(860);
    await expect.poll(() => storedWidth(page)).toBe(340);

    // Dragged far left, past the window's own left edge, and released out
    // there.
    await watchSettingsWrites(page);
    await watchRootFlags(page);
    await page.evaluate(() => {
      window.__releaseX = null;
      window.addEventListener(
        'pointerup',
        (event) => {
          window.__releaseX = event.clientX;
        },
        { capture: true, once: true }
      );
    });
    const from = await gripCentre(page);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(-40, from.y, { steps: 30 });
    await expectOpenNow(page, 860);
    expect(await rootHas(page, 'data-resizing')).toBe(true);
    await page.mouse.up();

    // PREMISE: the release really happened outside the window.
    expect(await page.evaluate(() => window.__releaseX ?? null)).toBe(-40);
    await expect.poll(() => storedWidth(page)).toBe(860);
    expect(await widthOf(page, DETAIL)).toBe(340);
    expect(await rootHas(page, 'data-resizing')).toBe(false);
    // Saved once, and the flag came and went once.
    expect(await settingsWrites(page)).toEqual([860]);
    expect(await rootFlagLog(page)).toEqual([
      'data-resizing=',
      'data-resizing=null',
    ]);
  });

  test('3. the width survives a reload, and lives on this device only', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    const sessionsBefore = await storedSessions(page);
    // PREMISE: the session is the one seeded, so "unchanged" means something.
    expect(sessionsBefore).toBe(JSON.stringify(SEEDED_CONTAINER));

    await dragGrip(page, -100);
    await expect.poll(() => storedWidth(page)).toBe(700);

    await reload(page);
    await expectOpenNow(page, 700);
    expect(await storedWidth(page)).toBe(700);
    // Device-local: never in the synced sessions, which are byte for byte
    // what they were.
    const sessionsAfter = await storedSessions(page);
    expect(sessionsAfter).not.toContain('openNowWidth');
    expect(sessionsAfter).toBe(sessionsBefore);
  });

  test('5. the grip is reached by Tab, steps with the arrow keys, and resets on a double-click', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);

    // A real Tab walk between the panes: the grip comes right after the
    // saved detail's last control and right before Open now's first (WCAG
    // 2.4.3, the APG window splitter), not after all of Open now.
    const TABBABLE =
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
    const focusLastIn = (paneName: string) =>
      page.evaluate(
        ([name, selector]) => {
          // Scoped by the pane element, not by prefixing the selector: a
          // prefix would reach only the first of its comma-separated parts.
          const paneEl = document.querySelector(`[data-pane="${name}"]`);
          if (paneEl === null) return null;
          const stops = [
            ...paneEl.querySelectorAll<HTMLElement>(selector),
          ].filter(
            (el) =>
              !el.hasAttribute('disabled') &&
              el.tabIndex >= 0 &&
              el.getClientRects().length > 0
          );
          const last = stops[stops.length - 1];
          if (last === undefined) return null;
          last.focus();
          return last.getAttribute('aria-label') ?? last.tagName;
        },
        [paneName, TABBABLE]
      );
    const focusedPlace = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        if (el === null) return 'nothing';
        if (el.hasAttribute('data-resize-grip')) return 'GRIP';
        const paneEl = el.closest('[data-pane]');
        return paneEl === null
          ? 'outside the panes'
          : (paneEl.getAttribute('data-pane') ?? 'unnamed pane');
      });
    // PREMISE: the saved detail has a control to start from.
    expect(await focusLastIn('detail')).not.toBeNull();
    expect(await focusedPlace()).toBe('detail');
    await page.keyboard.press('Tab');
    expect(await focusedPlace()).toBe('GRIP');
    const grip = page.getByRole('separator', {
      name: 'Resize the Currently open panel',
    });
    await expect(grip).toBeFocused();
    // Keyboard focus, so the ring shows.
    expect(await grip.evaluate((el) => el.matches(':focus-visible'))).toBe(
      true
    );
    await expect(grip).toHaveAttribute('aria-valuenow', '600');
    // The next Tab goes into Open now, then back to the grip for the keys.
    await page.keyboard.press('Tab');
    expect(await focusedPlace()).toBe('open-now');
    // ...its FIRST control: nothing of Open now's comes before the grip.
    expect(
      await page.evaluate((selector) => {
        const paneEl = document.querySelector('[data-pane="open-now"]');
        if (paneEl === null) return false;
        const first = [...paneEl.querySelectorAll<HTMLElement>(selector)].find(
          (el) =>
            !el.hasAttribute('disabled') &&
            el.tabIndex >= 0 &&
            el.getClientRects().length > 0
        );
        return first !== undefined && first === document.activeElement;
      }, TABBABLE)
    ).toBe(true);
    await page.keyboard.press('Shift+Tab');
    await expect(grip).toBeFocused();

    await page.keyboard.press('ArrowLeft');
    await expectOpenNow(page, 616);
    await expect.poll(() => storedWidth(page)).toBe(616);
    await expect(grip).toHaveAttribute('aria-valuenow', '616');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expectOpenNow(page, 584);
    await expect(grip).toHaveAttribute('aria-valuenow', '584');

    // The double-click's own presses start and end a drag that moves
    // nothing, so they save nothing; the dblclick itself resets.
    const centre = await gripCentre(page);
    await page.mouse.dblclick(centre.x, centre.y);
    await expectOpenNow(page, 600);
    await expect.poll(() => storedWidth(page)).toBeNull();
    // The key is written as null, not left at 584 and read around.
    expect(
      await page.evaluate(() => {
        const raw = window.localStorage.getItem('settingsData') ?? '{}';
        return raw.includes('"openNowWidth":null');
      })
    ).toBe(true);
  });

  test('6. there is no grip folded, on the rail, in the popup, or on Settings', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    const grip = page.locator(GRIP);

    // CONTROL: side by side, the same selector finds the grip. Without this
    // every absence below passes on a build with no grip anywhere.
    await expect(grip).toHaveCount(1);
    await expectOpenNow(page, 600);

    // The rail, below 1100px: Open now is its 53px column (KAN-999: a 44px card) and has no line.
    await page.setViewportSize(RAIL);
    await expectOpenNow(page, 53);
    await expect(grip).toHaveCount(0);

    // Folded: the saved session is not shown, so there is no line either.
    await page.setViewportSize(WIDE);
    await expect(grip).toHaveCount(1);
    await foldButton(page).click();
    await expect(page.locator(DETAIL)).toHaveCount(0);
    await expect(page.locator(OPEN_NOW)).toHaveCount(1);
    await expect(grip).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Show the saved session', exact: true })
      .click();
    await expect(grip).toHaveCount(1);

    // Settings.
    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Themes')).toBeVisible();
    await expect(page.locator(OPEN_NOW)).toHaveCount(0);
    await expect(grip).toHaveCount(0);

    // The popup.
    const popup = await openPage(context, extensionId, 'index.html', POPUP);
    await expect(popup.locator('[data-pane="sessions"]')).toBeVisible();
    await expect(popup.locator(GRIP)).toHaveCount(0);
  });

  test('7. a drag that starts on the grip never starts a row drag', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    await expect(savedRow(page, 'saved-7')).toBeVisible();
    const sessionsBefore = await storedSessions(page);
    await watchRootFlags(page);

    // Pressed on the grip, then carried left and down across the saved rows,
    // polling the root on the way.
    const from = await gripCentre(page);
    const over = await centreOf(savedRow(page, 'saved-6'));
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    const steps = 8;
    for (let i = 1; i <= steps; i++) {
      await page.mouse.move(
        from.x + ((over.x - from.x) * i) / steps,
        from.y + ((over.y - from.y) * i) / steps,
        { steps: 3 }
      );
      expect(await rootHas(page, 'data-dragging')).toBe(false);
    }
    // PREMISE: this press did start the resize.
    expect(await rootHas(page, 'data-resizing')).toBe(true);
    expect(await page.locator('[data-drag-held]').count()).toBe(0);
    await page.mouse.up();

    await expect.poll(() => storedWidth(page)).not.toBeNull();
    const log = await rootFlagLog(page);
    expect(log).toContain('data-resizing=');
    expect(log.filter((entry) => entry.startsWith('data-dragging'))).toEqual(
      []
    );
    expect(await storedSessions(page)).toBe(sessionsBefore);
    expect(await storedTabOrder(page)).toEqual(SAVED_IDS);
  });

  test('8. a row drag passing over the grip neither resizes nor misses its landing', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    await expect(page.locator(GRIP)).toHaveCount(1);
    await expect(savedRow(page, 'saved-7')).toBeVisible();
    // PREMISE: the saved list does not scroll, so rects measured at pick-up
    // stay true for the whole drag.
    const scroll = await detailScroll(page);
    expect(scroll).not.toBeNull();
    expect(scroll?.scrollHeight ?? 1).toBeLessThanOrEqual(
      scroll?.clientHeight ?? 0
    );
    await watchRootFlags(page);

    const seen = await dragSavedRowOverTheGrip(page);

    // PREMISE: the pointer really was over the grip, with a row held.
    expect(seen.gripHovered).toBe(true);
    const log = await rootFlagLog(page);
    expect(log).toContain('data-dragging=tab');
    // No resize, at any point.
    expect(seen.resizingMidDrag).toBe(false);
    expect(log.filter((entry) => entry.startsWith('data-resizing'))).toEqual(
      []
    );
    expect(seen.openNowWidth).toBe(600);
    await expectOpenNow(page, 600);
    expect(await storedWidth(page)).toBeNull();

    // The drop lands where the preview showed at release: a real move.
    expect(seen.preview).toEqual({ held: 'saved-5', index: 1 });
    await expect
      .poll(() => storedTabOrder(page))
      .toEqual([
        'saved-0',
        'saved-5',
        'saved-1',
        'saved-2',
        'saved-3',
        'saved-4',
        'saved-6',
        'saved-7',
      ]);
  });

  test('9. after a resize, an Open now row drag lands where its preview showed', async ({
    context,
    extensionId,
    serviceWorker: worker,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    const a = await openWindow(worker, ['a0', 'a1', 'a2', 'a3']);
    const [a0, a1, a2, a3] = a.tabIds;
    if (a3 === undefined) throw new Error('Chrome opened too few tabs');
    const ids = a.tabIds.map(String);
    const openRow = (id: number) =>
      page.locator(`${OPEN_NOW} [data-open-tab-id="${id}"]`);
    await expect(openRow(a3)).toBeVisible();

    await dragGrip(page, -100);
    await expectOpenNow(page, 700);
    await expect.poll(() => storedWidth(page)).toBe(700);

    // PREMISE: the list does not scroll, so the pick-up's rects hold.
    const scroll = await openNowScroll(page);
    expect(scroll).not.toBeNull();
    expect(scroll?.scrollHeight ?? 1).toBeLessThanOrEqual(
      scroll?.clientHeight ?? 0
    );

    await installPreviewReader(page);
    const start = await pickUp(page, openRow(a3));
    const target = (await centreOf(openRow(a1))).box;
    await moveHeld(page, start.x, target.y + 6);
    expect(await previewNow(page, OPEN_NOW, ids)).toEqual({
      held: String(a3),
      index: 1,
    });
    const preview = await releaseReadingPreview(page, OPEN_NOW, ids);
    expect(preview).toEqual({ held: String(a3), index: 1 });

    await expect
      .poll(() => chromeOrder(worker, a.windowId))
      .toEqual([a0, a3, a1, a2]);
    await expect
      .poll(() =>
        page.evaluate(
          (windowId) =>
            [
              ...document.querySelectorAll(
                `[data-open-window-id="${windowId}"] [data-open-tab-id]`
              ),
            ].map((row) => Number(row.getAttribute('data-open-tab-id'))),
          a.windowId
        )
      )
      .toEqual([a0, a3, a1, a2]);
    await expectOpenNow(page, 700);
  });

  test('10. a row drag over the grip does not light it', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);
    await expect(savedRow(page, 'saved-7')).toBeVisible();

    // CONTROL: plain hover lights it, so the rest colour below is not just
    // a hover rule that never applies.
    const grip = await gripCentre(page);
    await page.mouse.move(grip.x, grip.y);
    await expect
      .poll(() =>
        page.evaluate((sel) => {
          const mark = document.querySelector(`${sel} > span`);
          return mark === null ? '' : getComputedStyle(mark).color;
        }, GRIP)
      )
      .toBe(rgb(CHALK_THEME.TEXT_COLOR));
    await page.mouse.move(grip.x - 300, grip.y);

    const seen = await dragSavedRowOverTheGrip(page, { linger: 500 });
    expect(seen.gripHovered).toBe(true);
    expect(rgbToHex(seen.markColour)).toBe(CHALK_THEME.LABEL_L3_COLOR);
    expect(seen.markHeight).toBe(20);
    // KAN-791, KAN-1099. Nor melt the dots into its line.
    expect(seen.inkShape).toBe('dots');
    expect(seen.inkTransitions).toBe(0);
    // And no resize cursor: the row drag's own grabbing hand.
    expect(seen.gripCursor).toBe('grabbing');
  });

  // Settings reuses the grid element, with the width written on it before
  // Settings opened. Back from Settings, the width is this window's.
  test('11. a window resized while on Settings: back, Open now fits the new window', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, {});
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    await expectOpenNow(page, 600);

    await page.getByRole('button', { name: 'Settings' }).click();
    await expect(page.getByText('Themes')).toBeVisible();
    await page.setViewportSize(MEDIUM);
    await page.getByRole('button', { name: 'Go back' }).click();

    await expectOpenNow(page, 540);
    expect(await widthOf(page, DETAIL)).toBe(540);
    await expect(
      page.getByRole('separator', { name: 'Resize the Currently open panel' })
    ).toHaveAttribute('aria-valuenow', '540');
  });

  // KAN-868. From 1100px, every side-by-side window has a range: 340 up to
  // what leaves the saved session 340. A stored width clamps to it there,
  // and is drawn unchanged again once the window is wide enough.
  test('12. from 1100px side by side there is a grip, and a stored width clamps to its range', async ({
    context,
    extensionId,
  }) => {
    await seedOnce(context, { openNowWidth: 700 });
    const page = await openPage(context, extensionId, VIEW_TAB, WIDE);
    const grip = page.locator(GRIP);
    await expect(grip).toHaveCount(1);
    await expectOpenNow(page, 700);
    const separator = page.getByRole('separator', {
      name: 'Resize the Currently open panel',
    });

    // [window, its max]: 1316 was the widest window with no grip.
    const narrow: [{ width: number; height: number }, number][] = [
      [{ width: 1316, height: 900 }, 620],
      [NARROW_SIDE_BY_SIDE, 584],
      [NARROWEST_SIDE_BY_SIDE, 404],
    ];
    for (const [viewport, max] of narrow) {
      await page.setViewportSize(viewport);
      await expect(grip).toHaveCount(1);
      await expectOpenNow(page, max);
      await expect(separator).toHaveAttribute('aria-valuemin', '340');
      await expect(separator).toHaveAttribute('aria-valuemax', String(max));
      // Side by side, the saved session beside Open now at its 340 floor.
      const detail = await need(page, DETAIL);
      const openNow = await need(page, OPEN_NOW);
      expect(Math.abs(detail.right - openNow.left)).toBeLessThanOrEqual(1);
      expect(Math.round(detail.width)).toBe(340);
      // The user's width is kept, only clamped.
      expect(await storedWidth(page)).toBe(700);
    }

    // At 1100 the drag goes down to 340.
    await dragGrip(page, 200);
    await expectOpenNow(page, 340);
    await expect.poll(() => storedWidth(page)).toBe(340);
    expect(Math.round((await need(page, DETAIL)).width)).toBe(1100 - 356 - 340);

    await page.setViewportSize(WIDE);
    await expect(grip).toHaveCount(1);
    await expectOpenNow(page, 340);
  });
});
