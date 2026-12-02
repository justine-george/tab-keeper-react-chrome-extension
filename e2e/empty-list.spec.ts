import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import {
  FULL,
  FULL_VIEW_PATH,
  POPUP,
  THEMES,
  openPage,
  pageGround,
} from './fixtures/onboarding';
import { expectReadable } from './fixtures/textContrast';
import { contrast, rgbToHex } from './fixtures/pixels';
import { localeStrings } from './fixtures/locales';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  FULL_RUN,
  POPUP_RUN,
  cardAt,
  nextTo,
  openRunFromHelp,
} from './fixtures/run';

// KAN-1038 on the real build: Nothing saved yet, in the popup and both full-view layouts.

const EMPTY = '[data-saved-empty-state]';
const HEADING = 'Nothing saved yet';
const LINE = 'Save your open windows to come back to them anytime.';
const POP = '[data-first-save-pop]';
const empty = (page: Page) => page.locator(EMPTY);
const heroSave = (page: Page) => page.locator(`${EMPTY} button`);

const VIEWS = [
  {
    name: 'popup',
    path: 'index.html',
    viewport: POPUP,
    settings: {},
    place: 'pane',
  },
  {
    name: 'full view side by side',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    settings: { foldSavedSessionInTabView: false },
    place: 'pane',
  },
  {
    name: 'full view folded',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    settings: {},
    place: 'list',
  },
] as const;

type View = (typeof VIEWS)[number];

async function openEmpty(
  context: BrowserContext,
  extensionId: string,
  view: View,
  settings: Record<string, unknown> = {}
): Promise<Page> {
  await seedSessions(context, buildContainer([]));
  await seedSettings(context, { ...view.settings, ...settings });
  // Not openPage: it waits on an English label, and some of these open in other languages.
  const page = await context.newPage();
  await page.setViewportSize(view.viewport);
  await page.goto(`chrome-extension://${extensionId}/${view.path}`);
  await empty(page).waitFor();
  return page;
}

// The sessions this page has stored.
const storedCount = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('tabContainerData');
    const data: unknown = raw === null ? null : JSON.parse(raw);
    const groups: unknown =
      typeof data === 'object' && data !== null
        ? Reflect.get(data, 'tabGroups')
        : null;
    return Array.isArray(groups) ? groups.length : 0;
  });

const SESSIONS = '[data-pane="sessions"]';

// The first stored session's title.
const storedTitle = (page: Page) =>
  page.evaluate(() => {
    const raw = localStorage.getItem('tabContainerData');
    const data: unknown = raw === null ? null : JSON.parse(raw);
    const groups: unknown =
      typeof data === 'object' && data !== null
        ? Reflect.get(data, 'tabGroups')
        : null;
    const first: unknown = Array.isArray(groups) ? groups[0] : null;
    const title: unknown =
      typeof first === 'object' && first !== null
        ? Reflect.get(first, 'title')
        : null;
    if (typeof title !== 'string') throw new Error('no stored session');
    return title;
  });

// Never shows within the time a pop would take, with room to spare.
async function expectNoPop(page: Page): Promise<void> {
  const seen = await page.evaluate(
    (selector) =>
      new Promise<boolean>((resolve) => {
        const observer = new MutationObserver(() => {
          if (document.querySelector(selector)) {
            observer.disconnect();
            resolve(true);
          }
        });
        observer.observe(document, { subtree: true, childList: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(document.querySelector(selector) !== null);
        }, 1500);
      }),
    POP
  );
  expect(seen).toBe(false);
}

for (const view of VIEWS) {
  test(`${view.name}: an empty list says what to do, in one place`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, view);
    await expect(empty(page)).toHaveCount(1);
    await expect(empty(page)).toHaveAttribute(
      'data-saved-empty-state',
      view.place
    );
    await expect(
      empty(page).getByRole('heading', { name: HEADING, exact: true })
    ).toBeVisible();
    await expect(empty(page).getByText(LINE, { exact: true })).toBeVisible();
    await expect(heroSave(page)).toHaveText('Save all open windows');
    await expect(
      page.locator('[data-empty-windows-picture]').first()
    ).toBeVisible();
    // The old lines are gone.
    await expect(page.getByText(/appear here|shows its windows/)).toHaveCount(
      0
    );
  });

  test(`${view.name}: its button saves, and it leaves`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, view);
    await heroSave(page).click();
    await expect(empty(page)).toHaveCount(0);
    await expect.poll(() => storedCount(page)).toBe(1);
  });
}

// His pick 11-29: a save in the folded full view unfolds the saved session for good, so the new one shows.
test('folded: its save unfolds the saved session for good, on the new session', async ({
  context,
  extensionId,
}) => {
  const page = await openEmpty(context, extensionId, VIEWS[2]);
  await expect(page.locator('[data-pane="detail"]')).toHaveCount(0);
  await heroSave(page).click();
  await expect(page.locator('[data-pane="detail"]')).toBeVisible();
  await expect(
    page
      .locator('[data-pane="detail"]')
      .getByText(await storedTitle(page), { exact: true })
      .first()
  ).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('settingsData') ?? '{}')
            .foldSavedSessionInTabView
      )
    )
    .toBe(false);
});

// His call 11-29: a keyboard save lands focus on the new session's row, at once, not after the pop.
for (const view of [VIEWS[0], VIEWS[2]]) {
  test(`${view.name}: a keyboard save lands focus on the new session's row`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, view);
    await heroSave(page).focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => storedCount(page)).toBe(1);
    const row = page
      .locator(`${SESSIONS} [data-drag-row-id]`)
      .getByRole('button', { name: await storedTitle(page), exact: true });
    // Well inside the 900 ms pop.
    await expect(row).toBeFocused({ timeout: 500 });
  });
}

// The block's spacers: above it to below it is 9:11 (his pick, round 4), in a pane that fills the window.
for (const view of VIEWS.filter((v) => v.place === 'pane')) {
  test(`${view.name}: the block sits at 45%`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, view);
    const m = await empty(page).evaluate((el) => {
      const s = getComputedStyle(el);
      const box = el.getBoundingClientRect();
      const host = el.parentElement;
      const hs = host ? getComputedStyle(host) : null;
      const parent =
        host && hs
          ? {
              height:
                host.clientHeight -
                parseFloat(hs.paddingTop) -
                parseFloat(hs.paddingBottom),
            }
          : null;
      const first = el.firstElementChild?.getBoundingClientRect();
      const last = el.lastElementChild?.getBoundingClientRect();
      if (!parent || !first || !last) return null;
      const gap = parseFloat(s.rowGap);
      const contentTop = box.top + parseFloat(s.paddingTop);
      const contentBottom = box.bottom - parseFloat(s.paddingBottom);
      return {
        fills: Math.abs(box.height - parent.height) <= 1,
        above: first.top - contentTop - gap,
        below: contentBottom - last.bottom - gap,
      };
    });
    console.log(`[45%] ${view.name} ${JSON.stringify(m)}`);
    expect(m).not.toBeNull();
    if (!m) return;
    expect(m.fills).toBe(true);
    expect(m.above).toBeGreaterThan(0);
    expect(m.above / m.below).toBeGreaterThan(0.8);
    expect(m.above / m.below).toBeLessThan(0.84);
  });
}

// His pick C1 (11-29, round 6): a panel card from the top of the pane to the bottom, level with the panes beside it.
for (const view of VIEWS.filter((v) => v.place === 'pane')) {
  test(`${view.name}: it is a panel card, level with the panes beside it`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, view);
    const m = await page.evaluate(() => {
      const box = (sel: string) =>
        document.querySelector(sel)?.getBoundingClientRect() ?? null;
      const card = box('[data-saved-empty-state]');
      const list = document
        .querySelector('[data-saved-search]')
        ?.parentElement?.getBoundingClientRect();
      const header = box('[data-open-now-header]');
      const el = document.querySelector('[data-saved-empty-state]');
      const s = el ? getComputedStyle(el) : null;
      return card && list && s
        ? {
            bottomToList: card.bottom - list.bottom,
            topToHeader: header ? card.top - header.top : null,
            border: `${s.borderTopWidth} ${s.borderTopStyle}`,
            radius: s.borderTopLeftRadius,
          }
        : null;
    });
    console.log(`[card] ${view.name} ${JSON.stringify(m)}`);
    expect(m).not.toBeNull();
    if (!m) return;
    expect(m.border).toBe('1px solid');
    expect(m.radius).toBe('12px');
    expect(Math.abs(m.bottomToList)).toBeLessThanOrEqual(1);
    if (m.topToHeader !== null)
      expect(Math.abs(m.topToHeader)).toBeLessThanOrEqual(1);
  });
}

test('folded: the block sits at the top of the list', async ({
  context,
  extensionId,
}) => {
  const page = await openEmpty(context, extensionId, VIEWS[2]);
  const gap = await empty(page).evaluate((el) => {
    const list = el.parentElement?.getBoundingClientRect();
    return list ? el.getBoundingClientRect().top - list.top : null;
  });
  expect(gap).toBe(0);
});

test('nothing to save in this window: the toast, the empty state stays, no pop', async ({
  context,
  extensionId,
}) => {
  const page = await openEmpty(context, extensionId, VIEWS[2], {
    defaultSaveScope: 'current-window',
  });
  // The launch window's about:blank is a tab a save would take.
  for (const other of context.pages()) {
    if (other !== page) await other.close();
  }
  await expect(heroSave(page)).toHaveText('Save current window');
  await heroSave(page).click();
  await expect(
    page.getByText(
      'No tabs to save in this window. Only Tab Keeper is open here.'
    )
  ).toBeVisible();
  await expectNoPop(page);
  await expect(empty(page)).toBeVisible();
  expect(await storedCount(page)).toBe(0);
});

for (const view of [VIEWS[0], VIEWS[2]]) {
  test(`${view.name}: a delete-all brings it back faded in, and its save does not pop`, async ({
    context,
    extensionId,
  }) => {
    let page: Page;
    if (view.place === 'pane') {
      page = await openEmpty(context, extensionId, view);
      await heroSave(page).click();
      await expect(empty(page)).toHaveCount(0);
      await expect.poll(() => storedCount(page)).toBe(1);
      // The first save's pop, over before the next save is watched.
      await expect(page.locator(POP)).toHaveCount(0, { timeout: 3000 });
    } else {
      // A save unfolds the full view (his pick 11-29), so the folded list starts with a session.
      await seedSessions(
        context,
        buildContainer([buildSession({ title: 'Kept' })])
      );
      await seedSettings(context, view.settings);
      page = await context.newPage();
      await page.setViewportSize(view.viewport);
      await page.goto(`chrome-extension://${extensionId}/${view.path}`);
      await expect.poll(() => storedCount(page)).toBe(1);
    }
    // Nothing saved yet comes back as the session goes: was it fading as it was drawn?
    const faded = page.evaluate(
      (selector) =>
        new Promise<number>((resolve) => {
          new MutationObserver((_, observer) => {
            const el = document.querySelector(selector);
            if (el === null) return;
            observer.disconnect();
            resolve(el.getAnimations().length);
          }).observe(document, { subtree: true, childList: true });
        }),
      `[data-saved-empty-state="${view.place}"]`
    );
    if (view.place === 'pane') {
      await sessionHeaderMenu(page).click();
      await page.getByRole('menuitem', { name: 'Delete session' }).click();
    } else {
      // Folded there is no session header: the row's own Delete key.
      await page
        .locator(`${SESSIONS} [data-drag-row-id]`)
        .getByRole('button', { name: await storedTitle(page), exact: true })
        .focus();
      await page.keyboard.press('Delete');
    }
    expect(await faded).toBeGreaterThan(0);
    await expect(empty(page)).toBeVisible();
    await expect(heroSave(page)).toBeVisible();

    await heroSave(page).click();
    await expectNoPop(page);
    await expect.poll(() => storedCount(page)).toBe(1);
  });
}

for (const { run, before } of [
  { run: POPUP_RUN, before: [] as number[] },
  { run: FULL_RUN, before: [2, 3] },
]) {
  test(`${run.name}: on the tour's save step it has no button`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer([]));
    const page = await openRunFromHelp(context, extensionId, run);
    for (const step of before) await nextTo(page, step);
    await expect(cardAt(page, before[before.length - 1] ?? 1)).toBeVisible();
    await expect(
      empty(page).getByRole('heading', { name: HEADING, exact: true })
    ).toBeVisible();
    await expect(empty(page).getByText(LINE, { exact: true })).toBeVisible();
    await expect(heroSave(page)).toHaveCount(0);
  });
}

for (const language of ['de', 'ru']) {
  for (const scope of ['all-windows', 'current-window'] as const) {
    test(`${language}, ${scope}: the button's label fits the folded list`, async ({
      context,
      extensionId,
    }) => {
      const page = await openEmpty(context, extensionId, VIEWS[2], {
        language,
        defaultSaveScope: scope,
      });
      const strings = localeStrings(language);
      await expect(heroSave(page)).toHaveText(
        strings[
          scope === 'all-windows' ? 'Save all open windows' : 'SaveCurrentShort'
        ]
      );
      const fit = await heroSave(page).evaluate((button) => {
        const list = button
          .closest('[data-saved-empty-state]')
          ?.parentElement?.getBoundingClientRect();
        const b = button.getBoundingClientRect();
        return {
          clipped: button.scrollWidth > button.clientWidth,
          inside:
            list !== undefined && b.left >= list.left && b.right <= list.right,
        };
      });
      expect(fit).toEqual({ clipped: false, inside: true });
    });
  }
}

test("a 20px root (Chrome's Large font): the block stays inside the compact view's pane", async ({
  context,
  extensionId,
}) => {
  const page = await openEmpty(context, extensionId, VIEWS[0]);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = '20px';
  });
  const m = await empty(page).evaluate((el) => {
    const pane = el.parentElement?.getBoundingClientRect();
    const first = el.firstElementChild?.getBoundingClientRect();
    const last = el.lastElementChild?.getBoundingClientRect();
    return pane && first && last
      ? { top: first.top - pane.top, bottom: pane.bottom - last.bottom }
      : null;
  });
  console.log(`[20px root] ${JSON.stringify(m)}`);
  expect(m).not.toBeNull();
  expect(m?.top).toBeGreaterThanOrEqual(0);
  expect(m?.bottom).toBeGreaterThanOrEqual(0);
});

// Records the empty state the moment it is inserted, and that the list's rows were seen, from document start.
async function watchEmptyState(context: BrowserContext): Promise<void> {
  await context.addInitScript(() => {
    const seen: string[] = [];
    Object.defineProperty(globalThis, '__emptySeen', {
      value: seen,
      configurable: true,
    });
    new MutationObserver(() => {
      if (
        document.querySelector('[data-saved-empty-state]') &&
        !seen.includes('empty')
      )
        seen.push('empty');
      if (document.querySelector('[data-drag-row-id]') && !seen.includes('row'))
        seen.push('row');
    }).observe(document, { childList: true, subtree: true });
  });
}

const emptySeen = (page: Page) =>
  page.evaluate(() => {
    const seen: unknown = Reflect.get(globalThis, '__emptySeen');
    return Array.isArray(seen) ? seen.map(String) : [];
  });

for (const view of [VIEWS[0], VIEWS[2]]) {
  test(`${view.name}: an existing user's open never draws it, not for a frame`, async ({
    context,
    extensionId,
  }) => {
    await watchEmptyState(context);
    await seedSessions(
      context,
      buildContainer([buildSession({ title: 'Kept' })])
    );
    const page = await openPage(context, extensionId, view.path, view.viewport);
    await expect(page.getByText('Kept', { exact: true }).first()).toBeVisible();
    // The same observer saw the rows arrive, so it was watching.
    expect(await emptySeen(page)).toEqual(['row']);
  });
}

test.describe('on a new install', () => {
  test.use({ freshProfile: true });

  test('it is there behind the welcome, which is modal', async ({
    context,
    extensionId,
  }) => {
    const page = await openPage(context, extensionId, 'index.html', POPUP);
    await expect(
      page.getByRole('dialog', {
        name: 'Tab Keeper Manage tabs now. Keep them for later.',
        exact: true,
      })
    ).toBeVisible();
    await expect(empty(page)).toBeAttached();
    expect(
      await page.evaluate(() =>
        document.querySelector('dialog[open]')?.matches(':modal')
      )
    ).toBe(true);
  });
});

for (const [theme, palette] of THEMES) {
  test(`${theme}: its words read at 4.5:1`, async ({
    context,
    extensionId,
  }) => {
    const page = await openEmpty(context, extensionId, VIEWS[0], { theme });
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    await expectReadable(empty(page), `${theme} empty state`);
    // The picture's ink against the pane, for the record.
    const fills = await page
      .locator('[data-empty-windows-picture]')
      .evaluate((svg) =>
        [...svg.querySelectorAll('rect, path')].map((el) => {
          const s = getComputedStyle(el);
          return { fill: s.fill, stroke: s.stroke };
        })
      );
    const ground = palette.PRIMARY_COLOR;
    const ratios = [
      ...new Set(
        fills
          .flatMap((f) => [f.fill, f.stroke])
          .filter((c) => c.startsWith('rgb'))
      ),
    ].map((c) => `${rgbToHex(c)} ${contrast(rgbToHex(c), ground).toFixed(2)}`);
    console.log(`[picture] ${theme} on ${ground}: ${ratios.join(' | ')}`);
  });
}
