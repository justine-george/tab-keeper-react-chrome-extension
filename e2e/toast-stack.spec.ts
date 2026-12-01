import type {
  BrowserContext,
  ElementHandle,
  Locator,
  Page,
  Worker,
} from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  closeOpenNowWindowFromMenu,
  sessionHeaderMenu,
} from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { isValidTabMasterContainer } from '../src/utils/functions/local';
import { NEEDS_YOU_TOAST_MS, TOAST_MS } from '../src/redux/toastDuration';
import { ON_TITLE } from './fixtures/savedRow';

// KAN-349 on the real artifact: toasts stack, newest at the bottom, older
// ones above, 8px apart, at most 4 (KAN-401); each keeps its own time and a
// hover on any holds them all; a new one rises 12px and fades in over 220ms
// while the others move up; reduced motion fades only; and Cmd/Ctrl+Z follows
// Q1 C′.
// What jsdom cannot show: layout, transitions, and the key in a real page.
//
// Every toast here comes from the real UI: Open now's × ("Tab closed", with
// Reopen), Save window, Save all, and Copy all links. Once the pointer rests
// on the stack, the next toasts are fired by element.click() from the page,
// so the pointer never moves and the hold never lets go.

const TAB_VIEWPORT = { width: 1280, height: 800 };
const VIEW_TAB = 'index.html?view=tab';
const OPEN_NOW = '[data-pane="open-now"]';
// The stack's corner (Toast.tsx) and its gap (useToastStack.ts).
const EDGE = 20;
const GAP = 8;
const RISE = 12;

const TAB_CLOSED = 'Tab closed.';
const WINDOW_SAVED = 'Window saved as a session.';
const ALL_SAVED = 'All open windows saved as a session.';

async function openPage(
  context: BrowserContext,
  extensionId: string
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(TAB_VIEWPORT);
  await page.goto(`chrome-extension://${extensionId}/${VIEW_TAB}`);
  // Barrier: goto resolves before React mounts.
  await page
    .getByRole('button', { name: 'Sort sessions', exact: true })
    .waitFor();
  return page;
}

const dataUrl = (title: string) => `data:text/html,<title>${title}</title>`;

// A window the browser opens, unfocused so the tab view stays in front.
async function openWindow(worker: Worker, titles: string[]): Promise<number> {
  const windowId = await worker.evaluate(async (urls) => {
    const win = await chrome.windows.create({ focused: false, url: urls });
    return win?.id ?? null;
  }, titles.map(dataUrl));
  if (windowId === null) throw new Error('Chrome gave no window id');
  return windowId;
}

const windowBlock = (page: Page, windowId: number): Locator =>
  page.locator(`${OPEN_NOW} [data-open-window-id="${windowId}"]`);

const rowsIn = (block: Locator): Locator =>
  block.getByRole('button', { name: /^Switch to tab: / });

const closeTabIn = (block: Locator, title: string): Locator =>
  block.getByRole('button', { name: `Close tab: ${title}`, exact: true });

const region = (page: Page): Locator => page.getByRole('status');

// The toasts a screen reader and the pointer can reach, oldest first. A
// leaving toast is aria-hidden while it fades.
const liveToasts = (page: Page): Locator =>
  page.locator('[role="status"] > div:not([aria-hidden="true"])');

const reopenButton = (page: Page): Locator =>
  region(page).getByRole('button', { name: 'Reopen', exact: true });

// A click that does not move the pointer, so a hold on the stack holds.
async function clickInPlace(target: Locator): Promise<void> {
  await target.evaluate((el: Element) => {
    if (!(el instanceof HTMLElement)) throw new Error('not an HTMLElement');
    el.click();
  });
}

// Every transition in the stack has finished: a box read mid-way is neither
// where the toast was nor where it goes.
async function settled(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .querySelector('[role="status"]')
            ?.getAnimations({ subtree: true }).length ?? -1
      )
    )
    .toBe(0);
}

const storedSessionCount = async (page: Page): Promise<number> => {
  const raw = await page.evaluate(() =>
    localStorage.getItem('tabContainerData')
  );
  const parsed: unknown = JSON.parse(raw ?? 'null');
  return isValidTabMasterContainer(parsed) ? parsed.tabGroups.length : 0;
};

// KAN-401. The toast counts the selected session's tabs. After Save all that
// is the new session, not the seeded one-tab session.
const linksCopied = async (page: Page): Promise<string> => {
  const raw = await page.evaluate(() =>
    localStorage.getItem('tabContainerData')
  );
  const parsed: unknown = JSON.parse(raw ?? 'null');
  if (!isValidTabMasterContainer(parsed)) throw new Error('no stored sessions');
  const selected = parsed.tabGroups.find(
    (session) => session.tabGroupId === parsed.selectedTabGroupId
  );
  if (selected === undefined) throw new Error('no session is selected');
  const n = selected.windows.reduce((sum, w) => sum + w.tabs.length, 0);
  return n === 1 ? '1 link copied.' : `${n} links copied.`;
};

// A saved session, so its menu can offer Copy all links.
async function seedSession(context: BrowserContext): Promise<void> {
  await seedSessions(context, buildContainer([buildSession()]));
}

// The tab view draws a session's details, and its menu, once its row is
// clicked (measured: a stored selection alone draws none).
async function openSeededSession(page: Page): Promise<void> {
  await page
    .locator('[data-pane="sessions"]')
    .getByRole('button', { name: 'Research', exact: true })
    .click(ON_TITLE);
  await expect(sessionHeaderMenu(page)).toBeVisible();
}

// KAN-1051. A links-copied toast: its message, and the Edit chip beside it.
async function expectCopyToast(toast: Locator, message: string): Promise<void> {
  await expect(toast).toContainText(message);
  await expect(toast.getByRole('button', { name: 'Edit' })).toBeVisible();
}

async function copyLinksInPlace(page: Page): Promise<void> {
  await clickInPlace(sessionHeaderMenu(page));
  await clickInPlace(page.getByRole('menuitem', { name: 'Copy all links' }));
}

// Closes one tab of a two-tab window: the Reopen toast. The pointer ends on
// the ×, which is not on the stack.
async function offerFromClose(
  page: Page,
  worker: Worker
): Promise<{ block: Locator }> {
  const windowId = await openWindow(worker, ['Keep', 'Drop']);
  const block = windowBlock(page, windowId);
  await expect(rowsIn(block)).toHaveCount(2);
  await closeTabIn(block, 'Drop').click();
  await expect(reopenButton(page)).toBeVisible();
  return { block };
}

const saveWindowIn = (block: Locator): Locator =>
  block.getByRole('button', { name: /^Save window as a session: / });

const saveAll = (page: Page): Locator =>
  page
    .locator(OPEN_NOW)
    .getByRole('button', { name: 'Save all open windows as a session' });

test.describe('toasts stack (KAN-349)', () => {
  test('1. three toasts stack newest at the bottom, 8px apart, in the corner', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    // KAN-1044. Saved here before: a first save's toast says what saving is for, not what it saved.
    await seedSettings(context, { hasHadSavedSession: true });
    const page = await openPage(context, extensionId);
    const { block } = await offerFromClose(page, serviceWorker);
    // Held from here on, so the 5s toasts wait to be measured.
    await liveToasts(page).first().hover();
    await clickInPlace(saveWindowIn(block));
    await clickInPlace(saveAll(page));

    const toasts = liveToasts(page);
    await expect(toasts).toHaveCount(3);
    await expect(toasts.nth(0)).toContainText(TAB_CLOSED);
    await expect(toasts.nth(1)).toHaveText(WINDOW_SAVED);
    await expect(toasts.nth(2)).toHaveText(ALL_SAVED);
    await settled(page);

    const boxes = await Promise.all(
      [0, 1, 2].map(async (i) => {
        const box = await toasts.nth(i).boundingBox();
        if (box === null) throw new Error(`toast ${i} has no box`);
        return box;
      })
    );
    console.log(`[stack] ${JSON.stringify(boxes)}`);
    // Newest at the bottom, in the corner the toast has always used.
    expect(boxes[2].y + boxes[2].height).toBeCloseTo(
      TAB_VIEWPORT.height - EDGE,
      0
    );
    for (const box of boxes) expect(box.x).toBeCloseTo(EDGE, 0);
    // Older ones above, 8px apart.
    for (const i of [1, 2]) {
      const gap = boxes[i].y - (boxes[i - 1].y + boxes[i - 1].height);
      expect(gap, `gap above toast ${i}`).toBeCloseTo(GAP, 0);
    }
    // Every toast in full: a plain one 300px, the offer 300px to 30rem.
    expect(boxes[1].width).toBeCloseTo(300, 0);
    expect(boxes[2].width).toBeCloseTo(300, 0);
    expect(boxes[0].width).toBeGreaterThanOrEqual(300);
    expect(boxes[0].width).toBeLessThanOrEqual(480);

    // A gap belongs to the toast below it, so the pointer crossing it stays
    // on the stack.
    const hit = (x: number, y: number) =>
      page.evaluate(
        ({ x, y }) => {
          const el = document.elementFromPoint(x, y);
          return {
            inStack: el?.closest('[role="status"]') !== null,
            text: el?.closest('[role="status"] > div')?.textContent ?? null,
          };
        },
        { x, y }
      );
    expect(
      await hit(boxes[1].x + 150, boxes[1].y + boxes[1].height + GAP / 2)
    ).toEqual({ inStack: true, text: ALL_SAVED });
  });

  test('2. a fifth toast pushes the oldest out, and its Reopen offer with it', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSession(context);
    const page = await openPage(context, extensionId);
    await openSeededSession(page);
    const { block } = await offerFromClose(page, serviceWorker);
    await liveToasts(page).first().hover();
    await clickInPlace(saveWindowIn(block));
    await clickInPlace(saveAll(page));
    await copyLinksInPlace(page);
    // KAN-401. The cap is four: the offer is still there.
    await expect(liveToasts(page)).toHaveCount(4);
    await expect(reopenButton(page)).toHaveCount(1);

    // A copy stacks on its twin, so a second one is the fifth toast.
    await copyLinksInPlace(page);

    const toasts = liveToasts(page);
    await expect(toasts).toHaveCount(4);
    await expect(toasts.nth(0)).toHaveText(WINDOW_SAVED);
    await expect(toasts.nth(1)).toHaveText(ALL_SAVED);
    for (const i of [2, 3]) {
      await expectCopyToast(toasts.nth(i), await linksCopied(page));
    }
    await expect(reopenButton(page)).toHaveCount(0);

    // Dropped, not only hidden: Ctrl+Z no longer reopens the closed tab. It
    // undoes the latest saved change instead (Save all).
    const before = await storedSessionCount(page);
    await page.keyboard.press('Control+z');
    await expect.poll(() => storedSessionCount(page)).toBe(before - 1);
    await page.waitForTimeout(500);
    await expect(rowsIn(block)).toHaveCount(1);
  });

  test('3. each toast leaves on its own time, and hovering any holds them all', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    // 8s + 5s + 10s held, plus polls: past the 30s default.
    test.setTimeout(60_000);
    const page = await openPage(context, extensionId);
    const { block } = await offerFromClose(page, serviceWorker);
    await saveWindowIn(block).click();
    await expect(liveToasts(page)).toHaveCount(2);

    // The saved toast's 5s runs out first; the offer's 8s is still going.
    await expect(liveToasts(page)).toHaveCount(1, {
      timeout: NEEDS_YOU_TOAST_MS - 500,
    });
    await expect(liveToasts(page).first()).toContainText(TAB_CLOSED);

    // A second saved toast, then the pointer on the stack -- collapsed, the
    // newer toast in front (KAN-488) -- opens it, and the OLDER one, the
    // offer, takes the pointer: both hold, past either's time.
    await saveWindowIn(block).click();
    await expect(liveToasts(page)).toHaveCount(2);
    await liveToasts(page).last().hover();
    await liveToasts(page).first().hover();
    await page.waitForTimeout(10_000);
    await expect(liveToasts(page)).toHaveCount(2);

    // CONTROL: away, they go.
    await page.mouse.move(TAB_VIEWPORT.width - 10, 10);
    await expect(liveToasts(page)).toHaveCount(0, { timeout: 9000 });
  });

  test('3b. the pointer resting in a gap holds the stack; beside a narrow toast it does not', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    test.setTimeout(60_000);
    const page = await openPage(context, extensionId);
    // Chrome's Font size "Large" (a 20px root, as open-now-close 11b sets
    // it): the offer grows with its line, the plain toasts stay 300px.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '20px';
    });
    // The longer offer: a whole window closed, "Window closed (3 tabs)".
    const block = windowBlock(
      page,
      await openWindow(serviceWorker, ['Keep', 'Drop'])
    );
    const gone = windowBlock(
      page,
      await openWindow(serviceWorker, ['One', 'Two', 'Three'])
    );
    await expect(rowsIn(block)).toHaveCount(2);
    await expect(rowsIn(gone)).toHaveCount(3);
    await closeOpenNowWindowFromMenu(page, gone);
    await expect(reopenButton(page)).toBeVisible();
    await liveToasts(page).first().hover();
    await clickInPlace(saveWindowIn(block));
    await clickInPlace(saveAll(page));
    await expect(liveToasts(page)).toHaveCount(3);
    await settled(page);
    const offer = await liveToasts(page).nth(0).boundingBox();
    const saved = await liveToasts(page).nth(1).boundingBox();
    if (offer === null || saved === null) throw new Error('no box');
    // PREMISE: the offer is wider than the saved toast below it, so there is
    // a strip beside the saved toast that only the offer's width reaches.
    expect(offer.width - saved.width).toBeGreaterThan(20);
    const besideSaved = {
      x: saved.x + (saved.width + offer.width) / 2,
      y: saved.y + saved.height / 2,
    };
    expect(
      await page.evaluate(
        ({ x, y }) =>
          document.elementFromPoint(x, y)?.closest('[role="status"]') === null,
        besideSaved
      )
    ).toBe(true);

    // In the gap below "Window saved": past both saved toasts' 5s.
    await page.mouse.move(saved.x + 150, saved.y + saved.height + GAP / 2);
    await page.waitForTimeout(TOAST_MS + 1000);
    await expect(liveToasts(page)).toHaveCount(3);

    // Beside it, where only the offer above is that wide: not the stack, so
    // the saved toasts' time runs out.
    await page.mouse.move(besideSaved.x, besideSaved.y);
    await expect(liveToasts(page)).toHaveCount(1, {
      timeout: TOAST_MS + 1500,
    });
  });

  test('3c. the status region announces each toast alone (not atomic)', async ({
    context,
    extensionId,
  }) => {
    const page = await openPage(context, extensionId);
    const cdp = await context.newCDPSession(page);
    const { nodes } = await cdp.send('Accessibility.getFullAXTree');
    const status = nodes.filter((n) => n.role?.value === 'status');
    expect(status).toHaveLength(1);
    const atomic = status[0].properties?.find((p) => p.name === 'atomic');
    console.log(`[a11y] ${JSON.stringify(status[0].properties)}`);
    expect(atomic?.value.value).toBe(false);
  });

  // Fires a new toast and reads the two toasts on every frame for 400ms:
  // where each sits (translateY) and how clear the new one is. `moving` is
  // what the new toast's transitions animate, read on the first frame that
  // has any.
  async function sampleArrival(page: Page, trigger: ElementHandle) {
    return page.evaluate(async (button) => {
      const live = () =>
        Array.from(
          document.querySelector('[role="status"]')?.children ?? []
        ).filter((el) => el.getAttribute('aria-hidden') !== 'true');
      const y = (el: Element) =>
        new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
      const olderBefore = y(live()[0]);
      if (!(button instanceof HTMLElement)) throw new Error('no button');
      button.click();
      const frames: { older: number; newer: number; opacity: number }[] = [];
      let moving: string[] = [];
      const start = performance.now();
      while (performance.now() - start < 400) {
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => resolve())
        );
        const [older, newer] = live();
        if (newer === undefined) continue;
        if (moving.length === 0) {
          moving = newer
            .getAnimations()
            .map((a) =>
              a instanceof CSSTransition ? a.transitionProperty : ''
            )
            .sort();
        }
        frames.push({
          older: y(older),
          newer: y(newer),
          opacity: Number(getComputedStyle(newer).opacity),
        });
      }
      return { olderBefore, frames, moving, end: frames[frames.length - 1] };
    }, trigger);
  }

  test('4. a new toast rises 12px and fades in, and the one above moves up with it', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId);
    const { block } = await offerFromClose(page, serviceWorker);
    await liveToasts(page).first().hover();
    await settled(page);
    const button = await saveWindowIn(block).elementHandle();
    if (button === null) throw new Error('no Save window button');

    const s = await sampleArrival(page, button);
    console.log(`[rise] ${JSON.stringify(s)}`);
    const between = (v: number, from: number, to: number) =>
      v > Math.min(from, to) && v < Math.max(from, to);

    expect(s.moving).toEqual(['opacity', 'transform']);
    // Some frame shows each of them part-way: the new toast below its place
    // and part-clear, the one above part-way up.
    expect(s.frames.some((f) => between(f.newer, RISE, 0))).toBe(true);
    expect(s.frames.some((f) => between(f.opacity, 0, 1))).toBe(true);
    expect(
      s.frames.some((f) => between(f.older, s.olderBefore, s.end.older))
    ).toBe(true);
    // The new toast only ever rises: never below its start, never past its
    // place.
    for (const f of s.frames) {
      expect(f.newer).toBeGreaterThanOrEqual(0);
      expect(f.newer).toBeLessThanOrEqual(RISE);
    }
    // At rest: in place, opaque, the one above moved up by the new one's
    // height and the gap.
    expect(s.end.newer).toBe(0);
    expect(s.end.opacity).toBe(1);
    const newerHeight = await liveToasts(page)
      .nth(1)
      .evaluate((el: Element) => el.getBoundingClientRect().height);
    expect(s.olderBefore - s.end.older).toBeCloseTo(newerHeight + GAP, 0);
  });

  test('5. with reduced motion, toasts only fade: nothing moves', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const { block } = await offerFromClose(page, serviceWorker);
    await liveToasts(page).first().hover();
    await settled(page);
    const button = await saveWindowIn(block).elementHandle();
    if (button === null) throw new Error('no Save window button');

    const s = await sampleArrival(page, button);
    console.log(`[reduced] ${JSON.stringify(s)}`);

    expect(s.moving).toEqual(['opacity']);
    // Every frame has both in place: nothing moves while the new one fades
    // in, and some frame shows it part-clear.
    for (const f of s.frames) {
      expect(f.newer).toBe(0);
      expect(f.older).toBe(s.end.older);
    }
    expect(s.frames.some((f) => f.opacity > 0 && f.opacity < 1)).toBe(true);
    expect(s.end.opacity).toBe(1);
  });

  test('6. Ctrl+Z after a saved change undoes it and leaves the offer; its hint goes (Q1 C′)', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    // KAN-1044. Saved here before: a first save's toast says what saving is for, not what it saved.
    await seedSettings(context, { hasHadSavedSession: true });
    const page = await openPage(context, extensionId);
    const { block } = await offerFromClose(page, serviceWorker);
    const hint = reopenButton(page).locator('[data-key-hint]');
    // PREMISE: the offer shows the key while it has it.
    await expect(hint).toBeVisible();
    const before = await storedSessionCount(page);

    await saveWindowIn(block).click();
    await expect(liveToasts(page).nth(1)).toHaveText(WINDOW_SAVED);
    await expect.poll(() => storedSessionCount(page)).toBe(before + 1);
    await expect(hint).toHaveCount(0);

    await page.keyboard.press('Control+z');

    // The save is undone...
    await expect.poll(() => storedSessionCount(page)).toBe(before);
    // ...the closed tab is not back, and the offer is still there to take.
    await page.waitForTimeout(500);
    await expect(rowsIn(block)).toHaveCount(1);
    await expect(reopenButton(page)).toBeVisible();
  });

  test('7. CONTROL: Ctrl+Z after Links copied still reopens the closed tab', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await seedSession(context);
    const page = await openPage(context, extensionId);
    await openSeededSession(page);
    const { block } = await offerFromClose(page, serviceWorker);
    await liveToasts(page).first().hover();
    await copyLinksInPlace(page);
    await expectCopyToast(liveToasts(page).nth(1), await linksCopied(page));
    const before = await storedSessionCount(page);

    await page.keyboard.press('Control+z');

    await expect(rowsIn(block)).toHaveCount(2);
    expect(await storedSessionCount(page)).toBe(before);
  });
});

// KAN-488. At rest the stack collapses: the newest toast in front, the older
// ones peeking above it, narrower, content hidden. Hover opens it into test
// 1's layout; leaving closes it again.
test.describe('the stack collapses until hovered (KAN-488)', () => {
  const boxesOf = (toasts: Locator) =>
    Promise.all(
      [0, 1, 2].map(async (i) => {
        const box = await toasts.nth(i).boundingBox();
        if (box === null) throw new Error(`toast ${i} has no box`);
        return box;
      })
    );
  const contentOpacity = (toasts: Locator) =>
    Promise.all(
      [0, 1, 2].map((i) =>
        toasts
          .nth(i)
          .evaluate((el: Element) =>
            Number(
              el.firstElementChild === null
                ? NaN
                : getComputedStyle(el.firstElementChild).opacity
            )
          )
      )
    );

  test('8. the newest in front, the older two peek above it; hovering opens the stack, leaving closes it', async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    const page = await openPage(context, extensionId);
    const { block } = await offerFromClose(page, serviceWorker);
    // The pointer stays on Open now's ×, off the stack.
    await clickInPlace(saveWindowIn(block));
    await clickInPlace(saveAll(page));
    const toasts = liveToasts(page);
    await expect(toasts).toHaveCount(3);
    await settled(page);

    const shut = await boxesOf(toasts);
    console.log(`[collapsed] ${JSON.stringify(shut)}`);
    const [oldest, middle, newest] = shut;
    // The newest in the corner, where the toast has always been.
    expect(newest.y + newest.height).toBeCloseTo(TAB_VIEWPORT.height - EDGE, 0);
    expect(newest.x).toBeCloseTo(EDGE, 0);
    // Each older toast peeks above the one in front of it and ends behind it.
    expect(middle.y).toBeLessThan(newest.y);
    expect(oldest.y).toBeLessThan(middle.y);
    for (const older of [oldest, middle]) {
      expect(older.y + older.height).toBeLessThanOrEqual(
        newest.y + newest.height
      );
      // Behind it, not above it: its bottom is under the front toast.
      expect(older.y + older.height).toBeGreaterThan(newest.y);
    }
    // A peek is at most 8px, less what its narrowing takes off its top.
    expect(newest.y - middle.y).toBeLessThanOrEqual(8);
    expect(middle.y - oldest.y).toBeLessThanOrEqual(8);
    expect(await contentOpacity(toasts)).toEqual([0, 0, 1]);
    // The pointer on a peek is on the stack, so it opens it like the front toast.
    const onPeek = await page.evaluate(
      ({ x, y }) =>
        document.elementFromPoint(x, y)?.closest('[role="status"]') !== null,
      { x: newest.x + newest.width / 2, y: (oldest.y + middle.y) / 2 }
    );
    expect(onPeek).toBe(true);

    // Hovering the front toast opens test 1's stack: every toast in full, 8px apart.
    await page.mouse.move(newest.x + 20, newest.y + newest.height / 2);
    await settled(page);
    const opened = await boxesOf(toasts);
    for (const i of [1, 2]) {
      const gap = opened[i].y - (opened[i - 1].y + opened[i - 1].height);
      expect(gap, `gap above toast ${i}`).toBeCloseTo(GAP, 0);
    }
    expect(await contentOpacity(toasts)).toEqual([1, 1, 1]);
    // Collapsed, each was its full width less 5% per toast in front of it.
    expect(shut[0].width / opened[0].width).toBeCloseTo(0.9, 2);
    expect(shut[1].width / opened[1].width).toBeCloseTo(0.95, 2);
    expect(shut[2].width).toBeCloseTo(opened[2].width, 0);

    // Leaving closes it again.
    await page.mouse.move(TAB_VIEWPORT.width - 10, 10);
    await settled(page);
    const again = await boxesOf(toasts);
    expect(again.map((b) => Math.round(b.y))).toEqual(
      shut.map((b) => Math.round(b.y))
    );
  });
});

// KAN-523. A front toast taller than the ones behind it (its text wraps) still shows both peeks.
test('8b. a taller front toast still shows the two peeks, 8px or less apiece above its top', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  const page = await openPage(context, extensionId);
  const { block } = await offerFromClose(page, serviceWorker);
  await clickInPlace(saveWindowIn(block));
  await clickInPlace(saveAll(page));
  const toasts = liveToasts(page);
  await expect(toasts).toHaveCount(3);
  await settled(page);
  const before = await toasts.nth(2).boundingBox();
  // The front toast's text runs to a second line; opening and closing the stack lays it out again.
  await toasts
    .nth(2)
    .evaluate((el: Element) =>
      el.firstElementChild?.append(' and a few more words, so the line wraps.')
    );
  const front = await toasts.nth(2).boundingBox();
  await page.mouse.move(front!.x + 20, front!.y + front!.height / 2);
  await settled(page);
  await page.mouse.move(TAB_VIEWPORT.width - 10, 10);
  await settled(page);

  const [oldest, middle, newest] = await Promise.all(
    [0, 1, 2].map(async (i) => (await toasts.nth(i).boundingBox())!)
  );
  // PREMISE: the front toast really is taller now.
  expect(newest.height).toBeGreaterThan(before!.height);
  // Each older toast's top is above the one in front of it, by a peek of at most 8px.
  expect(newest.y - middle.y).toBeGreaterThan(0);
  expect(newest.y - middle.y).toBeLessThanOrEqual(8);
  expect(middle.y - oldest.y).toBeGreaterThan(0);
  expect(middle.y - oldest.y).toBeLessThanOrEqual(8);
});

// KAN-489. Each saved change is its own event: two saves in a row are two
// toasts, where a twin used to replace the first.
test('9. two saves in a row are two toasts, and so are two copies', async ({
  context,
  extensionId,
  serviceWorker,
}) => {
  await seedSession(context);
  const page = await openPage(context, extensionId);
  await openSeededSession(page);
  await openWindow(serviceWorker, ['Keep']);
  await clickInPlace(saveAll(page));
  await clickInPlace(saveAll(page));
  await expect(liveToasts(page)).toHaveCount(2);
  for (const i of [0, 1]) {
    await expect(liveToasts(page).nth(i)).toHaveText(ALL_SAVED);
  }

  // KAN-401. Each copy is its own event too: the second stacks on the first.
  await copyLinksInPlace(page);
  await copyLinksInPlace(page);
  await expect(liveToasts(page)).toHaveCount(4);
  for (const i of [0, 1]) {
    await expect(liveToasts(page).nth(i)).toHaveText(ALL_SAVED);
  }
  for (const i of [2, 3]) {
    await expectCopyToast(liveToasts(page).nth(i), await linksCopied(page));
  }
});
