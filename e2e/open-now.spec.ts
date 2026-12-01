import { deflateSync } from 'node:zlib';

import type { BrowserContext, Locator, Page, Worker } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { grantedTest } from './fixtures/grantedExtension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { CHALK_THEME } from '../src/hooks/useThemeColors';
import { TYPE } from '../src/styles/scale';
import { ON_TITLE } from './fixtures/savedRow';
import { rgb } from './fixtures/pixels';
import { elementLanded } from './fixtures/landed';

// KAN-280 Part A on the real artifact: the Open now pane in the tab view
// (`index.html?view=tab`). What jsdom cannot show: the grid's real widths at
// each breakpoint (O1, O2, O4), Chrome's own tab events reaching the pane
// (live rows), a click switching the real tab (O6), the fold surviving a
// reload (O5), live rows measuring like saved ones, and the pinned search row
// under a real scroll and drag (O3a, S2).

const TAB_VIEWPORT = { width: 1280, height: 800 };
const WIDE_VIEWPORT = { width: 1920, height: 1080 };
const NARROW_VIEWPORT = { width: 1024, height: 768 };
const POPUP_VIEWPORT = { width: 790, height: 550 };

const VIEW_TAB = 'index.html?view=tab';

const OPEN_NOW = '[data-pane="open-now"]';
const SESSIONS = '[data-pane="sessions"]';
const DETAIL = '[data-pane="detail"]';
// The saved list's first row (KAN-385 S2), where the caption was.
const SAVED_SEARCH = '[data-saved-search]';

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

const innerWidth = (page: Page) => page.evaluate(() => window.innerWidth);

// A live tab row in the Open now pane, by the title Chrome reports.
const liveRow = (page: Page, title: string): Locator =>
  page
    .locator(OPEN_NOW)
    .getByRole('button', { name: `Switch to tab: ${title}`, exact: true });

// A tab the browser opens, not the extension's UI: a data: page is enough
// for a title. Not active, so the tab view stays the tab being looked at.
async function openTab(worker: Worker, title: string): Promise<number> {
  const id = await worker.evaluate(
    (url: string) =>
      chrome.tabs.create({ url, active: false }).then((t) => t.id ?? null),
    `data:text/html,<title>${title}</title>`
  );
  if (id === null) throw new Error(`Chrome gave the ${title} tab no id`);
  return id;
}

// A session with one window and one tab, selected, so the saved detail has
// something to show when it is side by side.
const SELECTED = buildSession({
  tabGroupId: 'selected',
  title: 'Selected session',
  isSelected: true,
});
const OTHER = buildSession({ tabGroupId: 'other', title: 'Other session' });

async function seedTwoSessions(context: BrowserContext): Promise<void> {
  await seedSessions(context, {
    ...buildContainer([SELECTED, OTHER]),
    selectedTabGroupId: SELECTED.tabGroupId,
  });
}

// Side by side: the detail sits between the sessions pane and Open now, and
// Open now is `width` wide at the right edge.
async function expectSideBySide(page: Page, width: number): Promise<void> {
  await expect
    .poll(async () => Math.round((await need(page, OPEN_NOW)).width), {
      message: 'Open now is not its side-by-side width',
    })
    .toBe(width);
  const sessions = await need(page, SESSIONS);
  const detail = await need(page, DETAIL);
  const openNow = await need(page, OPEN_NOW);
  const viewport = await innerWidth(page);
  expect(Math.abs(detail.left - sessions.right)).toBeLessThanOrEqual(1);
  expect(Math.abs(detail.right - openNow.left)).toBeLessThanOrEqual(1);
  expect(Math.abs(openNow.right - viewport)).toBeLessThanOrEqual(1);
}

// Folded: no detail pane, and Open now fills from the saved session's card
// (KAN-999), or the sessions pane's right edge with no card, to the window's,
// give or take the borders.
async function expectFolded(page: Page): Promise<void> {
  await expect(page.locator(DETAIL)).toHaveCount(0);
  const viewport = await innerWidth(page);
  await expect
    .poll(async () => {
      const sessions = await need(page, SESSIONS);
      const openNow = await need(page, OPEN_NOW);
      const slot = await page.locator('[data-saved-card-slot]').boundingBox();
      const edge = slot === null ? sessions.right : slot.x + slot.width;
      return {
        leftGap: Math.round(Math.abs(openNow.left - edge)),
        widthGap:
          Math.abs(openNow.width - (viewport - edge)) <= 2
            ? 'within 2px'
            : `${openNow.width} vs ${viewport - edge}`,
      };
    })
    .toEqual({ leftGap: 0, widthGap: 'within 2px' });
}

const showButton = (page: Page) =>
  page.getByRole('button', { name: 'Show the saved session', exact: true });
const foldButton = (page: Page) =>
  page.getByRole('button', {
    name: 'Give Currently open the full width',
    exact: true,
  });

// ---- 7. live rows measure like saved rows ----

// A 16x16 opaque PNG, built here so the spec carries no binary fixture.
function solidPng(size: number): Buffer {
  const crcTable = Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  const crc = (bytes: Buffer): number => {
    let c = 0xffffffff;
    for (const b of bytes) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type: string, data: Buffer): Buffer => {
    const length = Buffer.alloc(4);
    length.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const sum = Buffer.alloc(4);
    sum.writeUInt32BE(crc(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bit depth
  header[9] = 2; // truecolour RGB
  // Each scanline: filter byte 0, then one blue RGB pixel per column.
  const row = Buffer.concat([
    Buffer.from([0]),
    ...Array.from({ length: size }, () => Buffer.from([0x1a, 0x73, 0xe8])),
  ]);
  const pixels = deflateSync(
    Buffer.concat(Array.from({ length: size }, () => row))
  );
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', pixels),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const FAVICON_ORIGIN = 'https://favicon.test';
const FAVICON_URL = `${FAVICON_ORIGIN}/icon.png`;
const FAVICON_PNG = solidPng(16);

// One selected session with one tab, shown side by side, so its tab row is
// on screen next to Open now.
async function seedSavedTab(
  context: BrowserContext,
  tab: { favicon: string; url: string }
): Promise<void> {
  const saved = buildSession({
    tabGroupId: 'saved',
    title: 'Saved session',
    isSelected: true,
    windows: [
      {
        windowId: 'w1',
        windowHeight: 1080,
        windowWidth: 1920,
        windowOffsetTop: 0,
        windowOffsetLeft: 0,
        tabCount: 1,
        title: 'w1',
        tabs: [{ tabId: 't1', title: 'Saved tab', ...tab }],
      },
    ],
  });
  await seedSessions(context, {
    ...buildContainer([saved]),
    selectedTabGroupId: saved.tabGroupId,
  });
  await seedSettings(context, { foldSavedSessionInTabView: false });
}

// Either name (KAN-890): 7b opens the saved tab's page live, so its row says Switch to tab.
const savedTabRow = (page: Page): Locator =>
  page.locator(DETAIL).getByRole('button', {
    name: /^(Open in new tab|Switch to tab): Saved tab$/,
  });

interface HorizontalBox {
  left: number;
  width: number;
  height: number;
}

interface RowFacts {
  rowHeight: number;
  // The Icon's own box, and the <img> inside it when it drew one.
  icon: HorizontalBox;
  img: HorizontalBox | null;
}

// A tab row's height, and its favicon's box with `left` measured from the
// pane's content box: inside its root's padding, which KAN-747 zeroes on a
// side that faces a gap, so the two panes' padding differs.
async function measureRow(row: Locator, pane: string): Promise<RowFacts> {
  await expect(row).toBeVisible();
  const facts = await row.evaluate((button: Element, paneSelector: string) => {
    const root = document.querySelector(paneSelector)?.firstElementChild;
    const icon = button.firstElementChild;
    const rowEl = button.parentElement;
    if (!root || icon === null || rowEl === null) return null;
    const contentLeft =
      root.getBoundingClientRect().left +
      parseFloat(getComputedStyle(root).paddingLeft);
    const boxOf = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left - contentLeft, width: r.width, height: r.height };
    };
    const img = icon.querySelector('img');
    return {
      rowHeight: rowEl.getBoundingClientRect().height,
      icon: boxOf(icon),
      img: img === null ? null : boxOf(img),
    };
  }, pane);
  if (facts === null) throw new Error('a row is missing its pane, icon or row');
  return facts;
}

function expectWithinHalfPixel(
  live: number,
  saved: number,
  what: string
): void {
  expect(
    Math.abs(live - saved),
    `${what}: live ${live}, saved ${saved}`
  ).toBeLessThanOrEqual(0.5);
}

// ---- the front-tab mark (KAN-567 B: the title's weight, no fill, no bar) ----

// KAN-567 B. A live row's front-tab mark: its title's computed weight, the
// row's own fill, and what (if anything) it draws at its left edge.
async function readFront(row: Locator) {
  await expect(row).toBeVisible();
  const facts = await row.evaluate((button: Element) => {
    const rowEl = button.parentElement;
    const title = [...button.querySelectorAll('span')].find(
      (span) =>
        span.children.length === 0 &&
        (span.textContent ?? '').trim() !== '' &&
        span.closest('[aria-hidden="true"]') === null
    );
    if (rowEl === null || title === undefined) return null;
    return {
      weight: getComputedStyle(title).fontWeight,
      fill: getComputedStyle(rowEl).backgroundColor,
      before: getComputedStyle(rowEl, '::before').content,
    };
  });
  if (facts === null) throw new Error('the live tab button has no title');
  return facts;
}

// A row with no fill of its own, as getComputedStyle reports it.
const NO_FILL = 'rgba(0, 0, 0, 0)';
// No ::before rule computes `content` as none or normal.
const NO_BEFORE = ['none', 'normal'];

test.describe('Open now in the tab view (KAN-280)', () => {
  test('1. folded by default: Open now fills the detail column', async ({
    context,
    extensionId,
  }, testInfo) => {
    // No fold setting in the seed: the profile's settingsData carries only
    // the cloud answer, so this is what a first open looks like.
    await seedTwoSessions(context);
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await expect(showButton(page)).toBeVisible();
    await expectFolded(page);
    await page.screenshot({ path: testInfo.outputPath('folded.png') });
  });

  test('2. a tab Chrome opens, renames and closes appears, changes and goes', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    // Two tabs: Keep is the control that the pane still lists the window
    // once Alpha has gone, so Alpha's absence is not an empty pane's.
    await openTab(serviceWorker, 'Keep');
    const alpha = await openTab(serviceWorker, 'Alpha');
    await expect(liveRow(page, 'Alpha')).toBeVisible();
    await expect(liveRow(page, 'Keep')).toBeVisible();

    // Renamed by navigating it to a page titled Beta. Not another data: URL:
    // measured, Chrome takes a tabs.update from one data: URL to another as
    // pending and never commits it, so the tab stays Alpha. A routed https
    // page is answered locally and does commit.
    await context.route('https://beta.test/**', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<title>Beta</title>' })
    );
    await serviceWorker.evaluate(
      (id: number) => chrome.tabs.update(id, { url: 'https://beta.test/' }),
      alpha
    );
    await expect(liveRow(page, 'Beta')).toBeVisible();
    await expect(liveRow(page, 'Alpha')).toHaveCount(0);

    await serviceWorker.evaluate((id: number) => chrome.tabs.remove(id), alpha);
    await expect(liveRow(page, 'Beta')).toHaveCount(0);
    await expect(liveRow(page, 'Keep')).toBeVisible();
  });

  test('3. clicking a live tab makes it the active tab in its window', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    const alpha = await openTab(serviceWorker, 'Alpha');
    await expect(liveRow(page, 'Alpha')).toBeVisible();

    const activeIn = () =>
      serviceWorker.evaluate(async (id: number) => {
        const tab = await chrome.tabs.get(id);
        const active = await chrome.tabs.query({
          active: true,
          windowId: tab.windowId,
        });
        return active.map((t) => t.id);
      }, alpha);
    // PREMISE: Alpha opened in the background, so the click has work to do.
    expect(await activeIn()).not.toEqual([alpha]);
    await expect(liveRow(page, 'Alpha')).not.toHaveAttribute(
      'aria-current',
      'true'
    );

    await liveRow(page, 'Alpha').click();
    await expect.poll(activeIn).toEqual([alpha]);
    // The pane follows: the row Chrome now shows is marked current.
    await expect(liveRow(page, 'Alpha')).toHaveAttribute(
      'aria-current',
      'true'
    );
    // O6: Tab Keeper stays open in its own tab.
    expect(page.isClosed()).toBe(false);
  });

  test('4. side by side it is an even split (D1): 444px at 1280, 720px at 1920; the fold persists across a reload', async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedTwoSessions(context);
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await expect(showButton(page)).toBeVisible();

    await showButton(page).click();
    await expect(page.locator(DETAIL)).toBeVisible();
    await expectSideBySide(page, 444);

    await page.setViewportSize(WIDE_VIEWPORT);
    await expectSideBySide(page, 720);
    await page.screenshot({ path: testInfo.outputPath('side-by-side.png') });

    await foldButton(page).click();
    await expectFolded(page);

    // The button wrote the choice: a new page opens folded.
    await reload(page);
    await expect(showButton(page)).toBeVisible();
    await expectFolded(page);

    await showButton(page).click();
    await expect(page.locator(DETAIL)).toBeVisible();
    await reload(page);
    await expect(foldButton(page)).toBeVisible();
    await expect(page.locator(DETAIL)).toBeVisible();
    await expectSideBySide(page, 720);
  });

  test('5. folded, clicking a saved session shows it for now; a reload is folded again', async ({
    context,
    extensionId,
  }) => {
    await seedTwoSessions(context);
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await expect(showButton(page)).toBeVisible();
    await expect(page.locator(DETAIL)).toHaveCount(0);

    await page
      .locator(SESSIONS)
      .getByRole('button', { name: OTHER.title, exact: true })
      .click(ON_TITLE);
    await expect(page.locator(DETAIL)).toBeVisible();
    // KAN-321 O1 (D1): the default at TAB_VIEWPORT's 1280px is 444.
    await expectSideBySide(page, 444);

    // A peek changes no setting, so the next page opens as stored: folded.
    await reload(page);
    await expect(showButton(page)).toBeVisible();
    await expectFolded(page);
  });

  test('6. below 1100px, side by side, a 53px rail opens a 480px drawer that Esc closes', async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedTwoSessions(context);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const page = await openPage(
      context,
      extensionId,
      VIEW_TAB,
      NARROW_VIEWPORT
    );
    const rail = page.getByRole('button', { name: /^Currently open/ });
    await expect(rail).toBeVisible();
    await expect
      .poll(async () => Math.round((await need(page, OPEN_NOW)).width))
      .toBe(53);

    await rail.click();
    const drawer = page.getByRole('dialog', { name: 'Currently open' });
    await expect(drawer).toBeVisible();
    // KAN-810. It slides in: measure it where it comes to rest.
    await elementLanded(drawer, 'subtree');
    const box = await drawer.boundingBox();
    if (box === null) throw new Error('the drawer has no box');
    expect(Math.round(box.width)).toBe(480);
    expect(Math.round(box.x + box.width)).toBe(NARROW_VIEWPORT.width);

    // Over the panes: at a point inside the drawer and over the detail
    // column, the drawer is what is hit.
    const hit = await page.evaluate(
      ({ x, y }: { x: number; y: number }) => {
        const el = document.elementFromPoint(x, y);
        return {
          inDrawer: el !== null && el.closest('[role="dialog"]') !== null,
          detailUnder:
            document
              .querySelector('[data-pane="detail"]')
              ?.getBoundingClientRect().right ?? 0,
        };
      },
      { x: box.x + 20, y: box.y + box.height / 2 }
    );
    // PREMISE: the point is over the detail column.
    expect(hit.detailUnder).toBeGreaterThan(box.x + 20);
    expect(hit.inDrawer, 'the drawer is under the panes').toBe(true);
    await page.screenshot({ path: testInfo.outputPath('drawer.png') });

    await page.keyboard.press('Escape');
    await expect(drawer).toHaveCount(0);
    await expect(rail).toBeFocused();
  });

  // KAN-868. In a window narrower than 480px the drawer is the window's
  // width, never wider, so its left edge stays on screen.
  test('6b. under 480px wide, the drawer fills the window', async ({
    context,
    extensionId,
  }) => {
    await seedTwoSessions(context);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const viewport = { width: 420, height: 700 };
    const page = await openPage(context, extensionId, VIEW_TAB, viewport);
    await page.getByRole('button', { name: /^Currently open/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Currently open' });
    await expect(drawer).toBeVisible();
    await elementLanded(drawer, 'subtree');
    const box = await drawer.boundingBox();
    if (box === null) throw new Error('the drawer has no box');
    expect(Math.round(box.x)).toBe(0);
    expect(Math.round(box.width)).toBe(viewport.width);
  });

  test('6a. the drawer sits under the toast', async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedTwoSessions(context);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    // Narrow enough that the drawer (the right 480px) reaches the toast
    // (fixed 20px from the left, 300px wide), so the two overlap.
    const page = await openPage(context, extensionId, VIEW_TAB, {
      width: 680,
      height: 768,
    });
    await page
      .locator(
        `${DETAIL} [data-tour-anchor="session-menu"] [aria-label="More actions"][aria-haspopup="menu"]`
      )
      .click();
    await page.getByRole('menuitem', { name: 'Copy all links' }).click();
    // The toast's own box, not its text's.
    const toast = page.locator('[data-toast]', { hasText: '1 link copied.' });
    await expect(toast).toBeVisible();

    await page.getByRole('button', { name: /^Currently open/ }).click();
    const drawer = page.getByRole('dialog', { name: 'Currently open' });
    await expect(drawer).toBeVisible();
    await elementLanded(drawer, 'subtree');
    await expect(toast).toBeVisible();

    const drawerBox = await drawer.boundingBox();
    const toastBox = await toast.boundingBox();
    if (drawerBox === null || toastBox === null) {
      throw new Error('the drawer or the toast has no box');
    }
    // PREMISE: they overlap.
    expect(toastBox.x + toastBox.width).toBeGreaterThan(drawerBox.x + 2);
    const x = (drawerBox.x + toastBox.x + toastBox.width) / 2;
    const hits = await page.evaluate(
      ({
        x,
        toastY,
        drawerY,
      }: {
        x: number;
        toastY: number;
        drawerY: number;
      }) => {
        const at = (y: number) => {
          const el = document.elementFromPoint(x, y);
          if (el === null) return 'nothing';
          if (el.closest('[role="dialog"]') !== null) return 'drawer';
          // The toast's box, chip and all (KAN-1051 gave it an Edit chip).
          if (el.closest('[data-toast]') !== null) return 'toast';
          return el.tagName;
        };
        return { onToast: at(toastY), aboveToast: at(drawerY) };
      },
      {
        x,
        toastY: toastBox.y + toastBox.height / 2,
        drawerY: toastBox.y - 40,
      }
    );
    await page.screenshot({ path: testInfo.outputPath('drawer-toast.png') });
    expect(hits).toEqual({ onToast: 'toast', aboveToast: 'drawer' });
  });

  test('7. a live tab row measures like a saved tab row: the globe glyph', async ({
    context,
    extensionId,
    serviceWorker,
  }, testInfo) => {
    // The saved tab has no favicon and a URL Chrome has no favicon service
    // for, so it draws the globe glyph, as a data: tab does.
    await seedSavedTab(context, { favicon: '', url: 'chrome://version/' });
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await openTab(serviceWorker, 'Alpha');

    const saved = await measureRow(savedTabRow(page), DETAIL);
    const live = await measureRow(liveRow(page, 'Alpha'), OPEN_NOW);
    console.log(`[row match, glyph] ${JSON.stringify({ saved, live })}`);
    await page.screenshot({ path: testInfo.outputPath('rows.png') });
    // PREMISE: both draw the glyph, so this compares rows, not an image
    // against a glyph.
    expect(saved.img, 'the saved row drew an image').toBeNull();
    expect(live.img, 'the live row drew an image').toBeNull();
    expectWithinHalfPixel(live.rowHeight, saved.rowHeight, 'row height');
    expectWithinHalfPixel(live.icon.left, saved.icon.left, 'favicon offset');
  });

  test('7b. a live tab row measures like a saved tab row: an image favicon', async ({
    context,
    extensionId,
    serviceWorker,
  }, testInfo) => {
    // A page answered locally, whose <link rel="icon"> Chrome loads, so the
    // live tab gets a favIconUrl. The saved tab carries the same URL, so both
    // rows draw an <img> of the same picture.
    await context.route(`${FAVICON_ORIGIN}/**`, (route) =>
      route.request().url() === FAVICON_URL
        ? route.fulfill({ contentType: 'image/png', body: FAVICON_PNG })
        : route.fulfill({
            contentType: 'text/html',
            body: `<link rel="icon" href="${FAVICON_URL}"><title>Iconic</title>`,
          })
    );
    await seedSavedTab(context, {
      favicon: FAVICON_URL,
      url: `${FAVICON_ORIGIN}/`,
    });
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    // Opened active: measured, a background tab created this way never
    // requests its https page in this harness, so it never gets an icon.
    // The tab view is brought back to the front once the icon is read.
    const id = await serviceWorker.evaluate(
      (url: string) =>
        chrome.tabs.create({ url, active: true }).then((t) => t.id ?? null),
      `${FAVICON_ORIGIN}/`
    );
    if (id === null) throw new Error('Chrome gave the Iconic tab no id');
    // PREMISE: Chrome read the page's icon, so the live row has one to draw.
    await expect
      .poll(() =>
        serviceWorker.evaluate(
          (tabId: number) => chrome.tabs.get(tabId).then((t) => t.favIconUrl),
          id
        )
      )
      .toBe(FAVICON_URL);
    await page.bringToFront();

    // PREMISE: both rows draw the decoded image, not the globe fallback.
    const imageOf = (row: Locator) =>
      row.locator('img').evaluate((img: HTMLImageElement) => ({
        src: img.currentSrc,
        decoded: img.complete && img.naturalWidth > 0,
      }));
    await expect
      .poll(() => imageOf(savedTabRow(page)))
      .toEqual({ src: FAVICON_URL, decoded: true });
    await expect
      .poll(() => imageOf(liveRow(page, 'Iconic')))
      .toEqual({ src: FAVICON_URL, decoded: true });

    const saved = await measureRow(savedTabRow(page), DETAIL);
    const live = await measureRow(liveRow(page, 'Iconic'), OPEN_NOW);
    console.log(`[row match, image] ${JSON.stringify({ saved, live })}`);
    await page.screenshot({ path: testInfo.outputPath('rows-image.png') });
    if (saved.img === null || live.img === null) {
      throw new Error(
        'a row lost its <img> between the premise and the measure'
      );
    }
    expectWithinHalfPixel(live.rowHeight, saved.rowHeight, 'row height');
    expectWithinHalfPixel(live.img.left, saved.img.left, 'img left offset');
    expectWithinHalfPixel(live.img.width, saved.img.width, 'img width');
    expectWithinHalfPixel(live.img.height, saved.img.height, 'img height');
  });

  test('7d. the front tab is marked by its title alone, in a real 600 weight, with no fill and no bar; a back tab is not (KAN-567)', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    // A second window with two tabs, the second one in front.
    const made = await serviceWorker.evaluate(
      async (urls: string[]) => {
        const win = await chrome.windows.create({ url: urls, focused: false });
        const back = win?.tabs?.[0]?.id;
        const front = win?.tabs?.[1]?.id;
        if (win?.id === undefined || back === undefined) return null;
        if (front === undefined) return null;
        await chrome.tabs.update(front, { active: true });
        return { windowId: win.id };
      },
      [
        'data:text/html,<title>Back</title>',
        'data:text/html,<title>Front</title>',
      ]
    );
    if (made === null) throw new Error('Chrome gave no window or tabs');
    const win = page.locator(
      `${OPEN_NOW} [data-open-window-id="${made.windowId}"]`
    );
    const front = win.getByRole('button', {
      name: 'Switch to tab: Front',
      exact: true,
    });
    const back = win.getByRole('button', {
      name: 'Switch to tab: Back',
      exact: true,
    });
    // PREMISE: the pane knows which is in front.
    await expect(front).toHaveAttribute('aria-current', 'true');
    await expect(back).not.toHaveAttribute('aria-current');

    await page.mouse.move(0, 0);
    const atFront = await readFront(front);
    const atBack = await readFront(back);
    expect(atFront.weight).toBe('600');
    expect(atBack.weight).toBe('400');
    // No fill at rest (a resting shade read as hover, KAN-280 M3) and no bar.
    for (const facts of [atFront, atBack]) {
      expect(facts.fill).toBe(NO_FILL);
      expect(NO_BEFORE).toContain(facts.before);
    }

    // A real 600, not a faked bold: Libre Franklin is variable, and its face
    // must cover 600, or Chrome draws 500 thickened at 500's widths.
    const widths = await page.evaluate(async () => {
      await document.fonts.ready;
      const probe = (weight: number) => {
        const span = document.createElement('span');
        span.style.cssText = `position:absolute;visibility:hidden;font:${weight} 16px 'Libre Franklin';white-space:nowrap`;
        span.textContent = 'Tab (interface) - Wikipedia browser.tabs API';
        document.body.append(span);
        const width = span.getBoundingClientRect().width;
        span.remove();
        return width;
      };
      return { w400: probe(400), w500: probe(500), w600: probe(600) };
    });
    expect(widths.w500).toBeGreaterThan(widths.w400);
    expect(widths.w600, JSON.stringify(widths)).toBeGreaterThan(
      widths.w500 + 1
    );
  });

  test('8. the popup has no Open now; both views open the list with the search row', async ({
    context,
    extensionId,
  }) => {
    await seedTwoSessions(context);
    const popup = await openPage(
      context,
      extensionId,
      'index.html',
      POPUP_VIEWPORT
    );
    const tab = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    // CONTROL: the same locator finds Open now in the tab view, so its absence
    // in the popup is the popup's, not a selector that never matches.
    await expect(tab.locator(OPEN_NOW)).toHaveCount(1);
    await expect(popup.locator(OPEN_NOW)).toHaveCount(0);

    // S2: the search row replaces the caption, in both views.
    await expect(tab.locator(SAVED_SEARCH)).toHaveCount(1);
    await expect(popup.locator(SAVED_SEARCH)).toHaveCount(1);
    await expect(tab.getByText('Saved sessions')).toHaveCount(0);
    await expect(popup.getByText('Saved sessions')).toHaveCount(0);
  });
});

// ---- 9. the search row stays pinned, and a session drag works under it ----

const MANY = Array.from({ length: 20 }, (_, i) =>
  buildSession({
    tabGroupId: `s${String(i + 1).padStart(2, '0')}`,
    title: `Session ${String(i + 1).padStart(2, '0')}`,
  })
);
const TITLE_OF = new Map(MANY.map((s) => [s.tabGroupId, s.title]));

// The drag engine scrolls the list while the pointer is within this of the
// scroller's top or bottom (edgeScroll.ts's EDGE_ZONE_PX). An aim inside it
// moves the list under the pointer, so the drag stays clear of it.
const EDGE_ZONE_PX = 48;

const SESSION_ROWS = `${SESSIONS} [data-drag-row-id]`;

// Session titles in DOM order: what the store holds, whatever is painted.
const shownTitles = (page: Page) =>
  page
    .locator(SESSION_ROWS)
    .evaluateAll((els) => els.map((el) => el.getAttribute('data-drag-row-id')))
    .then((ids) =>
      ids.flatMap((id) => {
        const title = id === null ? undefined : TITLE_OF.get(id);
        return title === undefined ? [] : [title];
      })
    );

// Session titles top to bottom as painted, transforms included.
const paintedTitles = (page: Page) =>
  page
    .locator(SESSION_ROWS)
    .evaluateAll((els) =>
      els
        .map((el) => ({
          id: el.getAttribute('data-drag-row-id'),
          top: el.getBoundingClientRect().top,
        }))
        .sort((p, q) => p.top - q.top)
        .map((r) => r.id)
    )
    .then((ids) =>
      ids.flatMap((id) => {
        const title = id === null ? undefined : TITLE_OF.get(id);
        return title === undefined ? [] : [title];
      })
    );

const above = (titles: string[], title: string): string | null => {
  const i = titles.indexOf(title);
  return i > 0 ? titles[i - 1] : null;
};

// O3a's rule, kept by S2 for the search row that replaced the caption.
test.describe('the saved search row (KAN-280 O3a, KAN-385 S2)', () => {
  test('9. stays put while the list scrolls, and a session dragged under it lands where aimed', async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedSessions(context, buildContainer(MANY));
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await expect(page.locator(SESSION_ROWS)).toHaveCount(MANY.length);
    const rowBefore = await need(page, SAVED_SEARCH);

    // The scroller is the row's sibling, inside the same bordered box.
    const scrolled = await page.evaluate((sel: string) => {
      const scroller = document.querySelector(sel)?.nextElementSibling;
      if (!(scroller instanceof HTMLElement)) return null;
      scroller.scrollTop = scroller.scrollHeight;
      return { scrollTop: scroller.scrollTop };
    }, SAVED_SEARCH);
    if (scrolled === null) throw new Error('no scroller after the search row');
    // PREMISE: the list overflowed, so there was a scroll for the row to ride
    // along with.
    expect(scrolled.scrollTop).toBeGreaterThan(0);

    const rowAfter = await need(page, SAVED_SEARCH);
    expect(Math.abs(rowAfter.top - rowBefore.top)).toBeLessThanOrEqual(0.5);
    // Visible: nothing is painted over it, and it is inside the viewport.
    const rowHit = await page.evaluate((sel: string) => {
      const row = document.querySelector(sel);
      if (row === null) return false;
      const r = row.getBoundingClientRect();
      const el = document.elementFromPoint(r.left + 12, (r.top + r.bottom) / 2);
      return el !== null && row.contains(el);
    }, SAVED_SEARCH);
    expect(rowHit, 'the search row is covered or off screen').toBe(true);
    await page.screenshot({ path: testInfo.outputPath('scrolled.png') });

    // The first row whose centre is clear of the top edge zone, and the aim
    // two rows below it, clear of the bottom one.
    const scroller = await page.evaluate((sel: string) => {
      const el = document.querySelector(sel)?.nextElementSibling;
      if (el === null || el === undefined) return null;
      const r = el.getBoundingClientRect();
      return { top: r.top, bottom: r.bottom };
    }, SAVED_SEARCH);
    if (scroller === null) throw new Error('no scroller after the search row');
    const rows = await page.locator(SESSION_ROWS).evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-drag-row-id') ?? '',
          top: r.top,
          bottom: r.bottom,
          left: r.left,
          right: r.right,
        };
      })
    );
    const first = rows.findIndex(
      (r) => (r.top + r.bottom) / 2 > scroller.top + EDGE_ZONE_PX
    );
    if (first < 0 || first + 3 >= rows.length) {
      throw new Error(`no row to drag: ${JSON.stringify({ first, scroller })}`);
    }
    const held = rows[first];
    const target = rows[first + 2];
    // PREMISE: the aim is clear of the bottom zone.
    expect(target.bottom).toBeLessThan(scroller.bottom - EDGE_ZONE_PX);
    const heldTitle = TITLE_OF.get(held.id) ?? '';
    const targetTitle = TITLE_OF.get(target.id) ?? '';
    const scrollTopBefore = scrolled.scrollTop;

    // Pressed at the row's centre, then its centre carried to the target's
    // bottom edge: below the target's midpoint, above the next row's.
    const x = (held.left + held.right) / 2;
    const startY = (held.top + held.bottom) / 2;
    await page.mouse.move(x, startY);
    await page.mouse.down();
    await page.mouse.move(x, startY + 8, { steps: 4 });
    await page.mouse.move(x, target.bottom, { steps: 10 });
    expect(
      await page.evaluate(() =>
        document.documentElement.getAttribute('data-dragging')
      ),
      'the drag never started'
    ).toBe('session');
    await page.screenshot({ path: testInfo.outputPath('mid-drag.png') });
    await page.mouse.up();

    await expect
      .poll(async () => above(await shownTitles(page), heldTitle), {
        message: 'the row did not land below the row it was aimed at',
      })
      .toBe(targetTitle);
    await expect
      .poll(async () => above(await paintedTitles(page), heldTitle), {
        message: 'the row is not painted below the row it was aimed at',
      })
      .toBe(targetTitle);
    // The search row never moved, and the list did not scroll under the drag.
    expect(
      Math.abs((await need(page, SAVED_SEARCH)).top - rowBefore.top)
    ).toBeLessThanOrEqual(0.5);
    const scrollTopAfter = await page.evaluate(
      (sel: string) =>
        document.querySelector(sel)?.nextElementSibling?.scrollTop ?? -1,
      SAVED_SEARCH
    );
    expect(scrollTopAfter).toBe(scrollTopBefore);
    await page.screenshot({ path: testInfo.outputPath('after-drop.png') });
  });
});

// ---- the Open now heading, and the empty session list ----

test.describe('Open now heading and empty-list layout (KAN-280)', () => {
  test('the Open now heading holds only phrasing content, and draws as the label it replaced', async ({
    context,
    extensionId,
  }) => {
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    const heading = page.locator(`${OPEN_NOW} h2`);
    await expect(heading).toHaveText('Currently open');
    const facts = await heading.evaluate((h2: Element) => {
      const header = h2.parentElement;
      const text = h2.querySelector('span');
      if (header === null || text === null) return null;
      const outer = header.getBoundingClientRect();
      const box = h2.getBoundingClientRect();
      const inner = text.getBoundingClientRect();
      const h2Style = getComputedStyle(h2);
      const textStyle = getComputedStyle(text);
      return {
        // What the parser kept inside the h2, as shipped.
        descendants: Array.from(h2.querySelectorAll('*'), (el) => el.tagName),
        margins: [
          h2Style.marginTop,
          h2Style.marginRight,
          h2Style.marginBottom,
          h2Style.marginLeft,
        ],
        box: {
          left: box.left - outer.left,
          top: box.top - outer.top,
          width: box.width,
          height: box.height,
        },
        headerWidth: outer.width,
        // KAN-794. The line's controls after the heading: the fold.
        controlsWidth: Array.from(header.children)
          .filter((el) => el !== h2)
          .reduce((sum, el) => sum + el.getBoundingClientRect().width, 0),
        text: {
          left: inner.left - box.left,
          top: inner.top - box.top,
          height: inner.height,
        },
        fontSize: parseFloat(textStyle.fontSize),
        rootFontSize: parseFloat(
          getComputedStyle(document.documentElement).fontSize
        ),
        fontFamily: textStyle.fontFamily,
        headerFontFamily: getComputedStyle(header).fontFamily,
        fontWeight: textStyle.fontWeight,
        headerFontWeight: getComputedStyle(header).fontWeight,
        color: textStyle.color,
        textOverflow: textStyle.textOverflow,
      };
    });
    console.log(`[h2] ${JSON.stringify(facts)}`);
    if (facts === null) throw new Error('the heading has no text or header');
    // An h2 allows only phrasing content: the text's span, nothing else.
    expect(facts.descendants).toEqual(['SPAN']);
    // Drawn as the NormalLabel inside it was: no heading margin, the header's
    // line's full width less its controls, 32px tall, the text 8px in and
    // centred on the line.
    expect(facts.margins).toEqual(['0px', '0px', '0px', '0px']);
    // KAN-999. Folded (the profile's default), the saved session's card
    // shows it, so the line holds no controls.
    expect(facts.controlsWidth).toBe(0);
    expect(facts.box).toEqual({
      left: 0,
      top: 0,
      width: facts.headerWidth - facts.controlsWidth,
      height: 32,
    });
    expect(facts.text.left).toBe(8);
    expect(facts.text.top).toBe((facts.box.height - facts.text.height) / 2);
    // KAN-576: a session title's section size and TEXT_COLOR (the profile
    // opens in Chalk), undoing O1b's step-down -- and the header's face and
    // weight, cut with an ellipsis when it cannot fit.
    expect(facts.fontSize).toBeCloseTo(
      facts.rootFontSize * parseFloat(TYPE.SECTION),
      2
    );
    expect(facts.fontFamily).toBe(facts.headerFontFamily);
    expect(facts.fontWeight).toBe(facts.headerFontWeight);
    expect(facts.color).toBe(rgb(CHALK_THEME.TEXT_COLOR));
    expect(facts.textOverflow).toBe('ellipsis');
  });

  // O1b: the heading sits inside its 32px line, so the
  // header's height must not move -- if it did, Open now's rows would sit
  // out of step with the saved detail's, and the sessions list's, below
  // their own same-height headers. Side by side is the only layout where
  // all three list boxes are on screen together.
  test('side by side, the three list boxes still start level (O1b)', async ({
    context,
    extensionId,
  }) => {
    await seedTwoSessions(context);
    const page = await openPage(context, extensionId, VIEW_TAB, {
      width: 1600,
      height: 800,
    });
    await showButton(page).click();
    await expect(page.locator(DETAIL)).toBeVisible();
    await expectSideBySide(page, 600);

    const sessionsList = await need(page, `${SESSIONS} > div > div:last-child`);
    const detailList = await need(page, `${DETAIL} > div > div:last-child`);
    const openNowList = await need(page, `${OPEN_NOW} > div > div:last-child`);

    expect(Math.abs(openNowList.top - detailList.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(sessionsList.top - detailList.top)).toBeLessThanOrEqual(1);
  });

  test('Nothing saved yet sits under the search row in an empty session list', async ({
    context,
    extensionId,
  }, testInfo) => {
    await seedSessions(context, buildContainer([]));
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    const card = page.locator(SESSIONS).locator('[data-saved-empty-state]');
    await expect(card).toBeVisible();
    await expect(page.locator(SAVED_SEARCH)).toBeVisible();
    const facts = await page.evaluate((sel: string) => {
      const scroller = document.querySelector(sel)?.nextElementSibling;
      const cardEl = scroller?.querySelector('[data-saved-empty-state]');
      if (!scroller || !cardEl) return null;
      return {
        cardTop: cardEl.getBoundingClientRect().top,
        scrollerTop: scroller.getBoundingClientRect().top,
        rowBottom:
          document.querySelector(sel)?.getBoundingClientRect().bottom ?? 0,
      };
    }, SAVED_SEARCH);
    console.log(`[empty-list] ${JSON.stringify(facts)}`);
    await page.screenshot({ path: testInfo.outputPath('empty-list.png') });
    if (facts === null) throw new Error('no scroller or card');
    // The scroller starts under the search row, and the card inside it.
    expect(facts.scrollerTop).toBeGreaterThanOrEqual(facts.rowBottom - 0.5);
    expect(facts.cardTop).toBeGreaterThanOrEqual(facts.scrollerTop);
  });
});

// ---- names in the accessibility tree ----

// jsdom computes no accessible names by ARIA's rules, so the names are read
// from the real browser here.
test.describe('Open now names its region and its drawer (KAN-280)', () => {
  test('side by side, Open now is a region named by its heading, which tells its "Collapse all windows" from the saved pane\'s', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedTwoSessions(context);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const page = await openPage(context, extensionId, VIEW_TAB, TAB_VIEWPORT);
    await openTab(serviceWorker, 'Alpha');
    await expect(liveRow(page, 'Alpha')).toBeVisible();
    const collapseAll = { name: 'Collapse all windows', exact: true };
    // PREMISE: both panes offer the control under the same name.
    await expect(page.getByRole('button', collapseAll)).toHaveCount(2);

    const region = page.getByRole('region', {
      name: 'Currently open',
      exact: true,
    });
    await expect(region).toHaveCount(1);
    await expect(region).toHaveAccessibleName('Currently open');
    const scoped = region.getByRole('button', collapseAll);
    await expect(scoped).toHaveCount(1);
    // The one the region scopes is Open now's own, not the saved pane's.
    expect(
      await scoped.evaluate(
        (el: Element, pane: string) => el.closest(pane) !== null,
        OPEN_NOW
      )
    ).toBe(true);
  });

  test('below 1100px, the drawer is named by its heading, not by a label of its own', async ({
    context,
    extensionId,
  }) => {
    await seedTwoSessions(context);
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const page = await openPage(
      context,
      extensionId,
      VIEW_TAB,
      NARROW_VIEWPORT
    );
    await page.getByRole('button', { name: /^Currently open/ }).click();
    const drawer = page.getByRole('dialog', {
      name: 'Currently open',
      exact: true,
    });
    await expect(drawer).toBeVisible();
    await expect(drawer).toHaveAccessibleName('Currently open');
    await expect(drawer).not.toHaveAttribute('aria-label');
    // The name's source is the drawer's own h2.
    expect(
      await drawer.evaluate((el) => {
        const id = el.getAttribute('aria-labelledby');
        const source = id === null ? null : document.getElementById(id);
        return source === null
          ? null
          : { tag: source.tagName, inDrawer: el.contains(source) };
      })
    ).toEqual({ tag: 'H2', inDrawer: true });
    // Inside it, Open now is still the region its heading names.
    await expect(
      drawer.getByRole('region', { name: 'Currently open', exact: true })
    ).toHaveCount(1);
  });
});

// ---- 7c. a grouped live row measures like a grouped saved row ----

interface GroupedRowFacts {
  // `left` from the pane's content box, `rightInset` from its right edge,
  // `top` from the top of its window's block (title row, band and all).
  row: { left: number; rightInset: number; top: number; height: number };
  icon: { left: number; width: number };
  // The band's colour strip; `top` and `bottom` from the band's own box.
  strip: {
    left: number;
    width: number;
    height: number;
    top: number;
    bottom: number;
  };
  bandHeight: number;
}

// What marks a pane's colour strip and its window block: the two panes
// draw the same shapes under different attributes.
interface PaneMarks {
  strip: string;
  windowBlock: string;
}

// A grouped tab row, its favicon, and the colour strip of the band it sits
// in, measured from the pane's content box as measureRow does.
async function measureGroupedRow(
  row: Locator,
  pane: string,
  marks: PaneMarks
): Promise<GroupedRowFacts> {
  await expect(row).toBeVisible();
  const facts = await row.evaluate(
    (
      button: Element,
      { paneSelector, strip, windowBlock }: PaneMarks & { paneSelector: string }
    ) => {
      const paneEl = document.querySelector(paneSelector);
      const icon = button.firstElementChild;
      const rowEl = button.parentElement;
      const band = rowEl?.closest('[role="group"]') ?? null;
      const stripEl = band?.querySelector(strip) ?? null;
      const windowEl = rowEl?.closest(windowBlock) ?? null;
      if (
        paneEl === null ||
        icon === null ||
        rowEl === null ||
        band === null ||
        stripEl === null ||
        windowEl === null
      ) {
        return null;
      }
      // The pane's content box: inside its root's padding (KAN-747).
      const root = paneEl.firstElementChild ?? paneEl;
      const style = getComputedStyle(root);
      const rootBox = root.getBoundingClientRect();
      const contentLeft = rootBox.left + parseFloat(style.paddingLeft);
      const contentRight = rootBox.right - parseFloat(style.paddingRight);
      const r = rowEl.getBoundingClientRect();
      const i = icon.getBoundingClientRect();
      const s = stripEl.getBoundingClientRect();
      const b = band.getBoundingClientRect();
      const w = windowEl.getBoundingClientRect();
      return {
        row: {
          left: r.left - contentLeft,
          rightInset: contentRight - r.right,
          top: r.top - w.top,
          height: r.height,
        },
        icon: { left: i.left - contentLeft, width: i.width },
        strip: {
          left: s.left - contentLeft,
          width: s.width,
          height: s.height,
          top: s.top - b.top,
          bottom: b.bottom - s.bottom,
        },
        bandHeight: b.height,
      };
    },
    { paneSelector: pane, ...marks }
  );
  if (facts === null) {
    throw new Error(
      'a grouped row is missing its pane, icon, band, strip or window block'
    );
  }
  return facts;
}

grantedTest.describe(
  'Open now grouped rows, tabGroups granted (KAN-280)',
  () => {
    grantedTest(
      '7c. a live tab in a group measures like a saved tab in a group',
      async ({ context, extensionId, serviceWorker }, testInfo) => {
        // One saved tab in a group, glyph favicon (as test 7), side by side.
        const saved = buildSession({
          tabGroupId: 'saved',
          title: 'Saved session',
          isSelected: true,
          windows: [
            {
              windowId: 'w1',
              windowHeight: 1080,
              windowWidth: 1920,
              windowOffsetTop: 0,
              windowOffsetLeft: 0,
              tabCount: 1,
              title: 'w1',
              tabs: [
                {
                  tabId: 't1',
                  title: 'Saved tab',
                  favicon: '',
                  url: 'chrome://version/',
                  chromeGroupId: 'g',
                },
              ],
              chromeTabGroups: [
                { groupId: 'g', title: 'Research', color: 'blue' },
              ],
            },
          ],
        });
        await seedSessions(context, {
          ...buildContainer([saved]),
          selectedTabGroupId: saved.tabGroupId,
        });
        await seedSettings(context, { foldSavedSessionInTabView: false });
        const page = await openPage(
          context,
          extensionId,
          VIEW_TAB,
          TAB_VIEWPORT
        );

        // One live tab, alone in a window of its own as the saved tab is
        // (the profile's first window also holds a blank tab), grouped by
        // Chrome under the same title and colour.
        const windowId = await serviceWorker.evaluate(async (url: string) => {
          const win = await chrome.windows.create({ url, focused: false });
          const tabId = win?.tabs?.[0]?.id;
          if (win?.id === undefined || tabId === undefined) return null;
          // In its own window: with no windowId, Chrome groups the tab in
          // the current window and moves it there.
          const groupId = await chrome.tabs.group({
            tabIds: [tabId],
            createProperties: { windowId: win.id },
          });
          await chrome.tabGroups.update(groupId, {
            title: 'Research',
            color: 'blue',
          });
          return win.id;
        }, 'data:text/html,<title>Alpha</title>');
        if (windowId === null) throw new Error('Chrome gave no window or tab');
        // PREMISE: that window lists exactly the one tab, so the row's y in
        // its window compares like with like.
        await expect(
          page
            .locator(`${OPEN_NOW} [data-open-window-id="${windowId}"]`)
            .getByRole('button', { name: /^Switch to tab: / })
        ).toHaveCount(1);

        // PREMISE: each row sits inside its pane's band, so this compares
        // grouped rows, not a grouped row against a loose one.
        const savedBand = page
          .locator(DETAIL)
          .getByRole('group', { name: 'Research', exact: true });
        const liveBand = page
          .locator(OPEN_NOW)
          .getByRole('group', { name: 'Research', exact: true });
        await expect(
          savedBand.getByRole('button', {
            name: 'Open in new tab: Saved tab',
            exact: true,
          })
        ).toBeVisible();
        await expect(
          liveBand.getByRole('button', {
            name: 'Switch to tab: Alpha',
            exact: true,
          })
        ).toBeVisible();

        const savedFacts = await measureGroupedRow(savedTabRow(page), DETAIL, {
          strip: '[data-group-color-strip]',
          windowBlock: '[data-drop-window-id]',
        });
        const liveFacts = await measureGroupedRow(
          liveRow(page, 'Alpha'),
          OPEN_NOW,
          {
            strip: '[data-group-color-strip]',
            windowBlock: '[data-open-window-id]',
          }
        );
        console.log(
          `[row match, grouped] ${JSON.stringify({ savedFacts, liveFacts })}`
        );
        await page.screenshot({
          path: testInfo.outputPath('grouped-rows.png'),
        });

        expectWithinHalfPixel(liveFacts.row.left, savedFacts.row.left, 'row x');
        expectWithinHalfPixel(
          liveFacts.row.rightInset,
          savedFacts.row.rightInset,
          'row right inset'
        );
        expectWithinHalfPixel(
          liveFacts.row.top,
          savedFacts.row.top,
          'row y in its window'
        );
        expectWithinHalfPixel(
          liveFacts.row.height,
          savedFacts.row.height,
          'row height'
        );
        expectWithinHalfPixel(
          liveFacts.icon.left,
          savedFacts.icon.left,
          'favicon offset'
        );
        expectWithinHalfPixel(
          liveFacts.strip.left,
          savedFacts.strip.left,
          'strip x'
        );
        expectWithinHalfPixel(
          liveFacts.strip.width,
          savedFacts.strip.width,
          'strip width'
        );
        expectWithinHalfPixel(
          liveFacts.strip.height,
          savedFacts.strip.height,
          'strip height'
        );
        expectWithinHalfPixel(
          liveFacts.strip.top,
          savedFacts.strip.top,
          'strip top in its band'
        );
        expectWithinHalfPixel(
          liveFacts.strip.bottom,
          savedFacts.strip.bottom,
          'strip bottom in its band'
        );
        expectWithinHalfPixel(
          liveFacts.bandHeight,
          savedFacts.bandHeight,
          'band height'
        );
      }
    );

    grantedTest(
      '7e. a front tab in a group is marked by its title, and nothing is drawn beside the strip (KAN-567)',
      async ({ context, extensionId, serviceWorker }, testInfo) => {
        const page = await openPage(
          context,
          extensionId,
          VIEW_TAB,
          TAB_VIEWPORT
        );
        // A window of its own whose one tab is grouped, so it is in front.
        const made = await serviceWorker.evaluate(async (url: string) => {
          const win = await chrome.windows.create({ url, focused: false });
          const tabId = win?.tabs?.[0]?.id;
          if (win?.id === undefined || tabId === undefined) return null;
          const groupId = await chrome.tabs.group({
            tabIds: [tabId],
            createProperties: { windowId: win.id },
          });
          await chrome.tabGroups.update(groupId, {
            title: 'Research',
            color: 'blue',
          });
          const tab = await chrome.tabs.get(tabId);
          return { windowId: win.id, active: tab.active };
        }, 'data:text/html,<title>Alpha</title>');
        if (made === null) throw new Error('Chrome gave no window or tab');
        // PREMISE: the grouped tab is its window's front tab, and the pane
        // draws it inside the band.
        expect(made.active).toBe(true);
        const band = page
          .locator(`${OPEN_NOW} [data-open-window-id="${made.windowId}"]`)
          .getByRole('group', { name: 'Research', exact: true });
        const row = band.getByRole('button', {
          name: 'Switch to tab: Alpha',
          exact: true,
        });
        await expect(row).toHaveAttribute('aria-current', 'true');

        await page.mouse.move(0, 0);
        const m = await readFront(row);
        expect(m.weight).toBe('600');
        expect(m.fill, 'the front row has no fill of its own').toBe(NO_FILL);
        // Nothing drawn at the row's edge, so nothing beside the strip.
        expect(NO_BEFORE).toContain(m.before);
        await page.screenshot({
          path: testInfo.outputPath('front-tab-grouped.png'),
        });
      }
    );
  }
);
