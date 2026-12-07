import type { Page } from '@playwright/test';

import { documentLanded } from './fixtures/landed';
import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  seedSessions,
  seedSettings,
  seedSettingsIfAbsent,
} from './fixtures/seed';
import {
  FULL,
  FULL_VIEW_PATH,
  THEMES,
  openFullView,
  openPopup,
  pageGround,
  storedSettings,
  waitForFullView,
} from './fixtures/onboarding';
import { setPin, stubToolbarPin } from './fixtures/toolbarPin';
import { expectReadable } from './fixtures/textContrast';
import { coloursIn, contrast, pixelsAt } from './fixtures/pixels';
import { finishFullRun, pastCompactViewCard } from './fixtures/run';

// KAN-7 §4 on the real build. The review card, due in most of these seeds, is
// the barrier for a negative: it shows only once nothing covers the page
// (KAN-653), so its showing proves the guide already said no.

const DAY = 24 * 60 * 60 * 1000;
const REVIEW_DUE = {
  reviewAskPausedAt: '',
  extensionInstalledTime: Date.now() - 2 * DAY,
};
const guide = (page: Page) =>
  page.getByRole('dialog', {
    name: 'Pin Tab Keeper to your toolbar',
    exact: true,
  });
const reviewCard = (page: Page) =>
  page.getByRole('complementary', {
    name: 'Thanks for using Tab Keeper',
    exact: true,
  });
const captions = (page: Page) => guide(page).locator('[data-pin-step-caption]');

test('unpinned and not dismissed: the full view shows it, unlit, waiting, ahead of the review card', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false, ...REVIEW_DUE });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  await expect(reviewCard(page)).toHaveCount(0);
  expect(
    await page.evaluate(
      () => document.activeElement === document.querySelector('dialog[open]')
    )
  ).toBe(true);
  await expect(captions(page)).toHaveText([
    'Click the puzzle piece',
    'Click the pin next to Tab Keeper',
    'Tab Keeper stays on your toolbar',
  ]);
  await expect(
    guide(page).getByRole('status').locator('[data-pin-status-words]')
  ).toHaveText('Waiting for you to pin…');
});

for (const [name, pinned] of [
  ['pinned', true],
  ['no getUserSettings', 'absent'],
] as const) {
  test(`${name}: no guide, and the review card shows`, async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned });
    await seedSettings(context, { isPinGuideDismissed: false, ...REVIEW_DUE });
    const page = await openFullView(context, extensionId);
    await expect(reviewCard(page)).toBeVisible();
    await expect(guide(page)).toHaveCount(0);
  });
}

test('a pin ticks step 3, says so, and closes itself without dismissing', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);

  await setPin(page, true);
  await expect(
    guide(page).getByRole('status').locator('[data-pin-status-words]')
  ).toHaveText('Pinned. Closing…');
  await expect(
    captions(page).nth(2).locator('.material-symbols-outlined')
  ).toHaveText('check');
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  await expect(guide(page)).toHaveCount(0, { timeout: 5000 });
  expect((await storedSettings(page)).isPinGuideDismissed).toBe(false);
});

// KAN-1088. At 1280, in every language: step 3's caption takes one line in some, two in others.
const LANGS = [
  'en',
  'de',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'ko',
  'pt_BR',
  'ru',
  'sv',
  'zh_CN',
  'zh_TW',
];
for (const lang of LANGS) {
  test(`${lang}: pinned, step 3’s tick sits on its caption’s first line and the caption does not move`, async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned: false });
    await seedSettings(context, {
      isPinGuideDismissed: false,
      ...(lang === 'en' ? {} : { language: lang }),
    });
    // By its markup, not its English name.
    const page = await context.newPage();
    await page.setViewportSize(FULL);
    await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
    const shown = page.locator('dialog[open]');
    await expect(shown.locator('[data-pin-step-caption]')).toHaveCount(3);
    await documentLanded(page);
    const lines = () =>
      shown
        .locator('[data-pin-step-caption]')
        .nth(2)
        .evaluate((caption) => {
          const words = Array.from(caption.childNodes).find(
            (n) => n.nodeType === Node.TEXT_NODE
          );
          if (words === undefined) throw new Error('no caption words');
          const range = document.createRange();
          range.selectNodeContents(words);
          return Array.from(range.getClientRects(), (r) => ({
            left: r.left,
            right: r.right,
            top: r.top,
            bottom: r.bottom,
          }));
        });
    const before = await lines();
    // CONTROL: English is the case at issue, a caption that wraps.
    if (lang === 'en') expect(before).toHaveLength(2);

    await setPin(page, true);
    const tick = shown.locator(
      '[data-pin-step-tick] .material-symbols-outlined'
    );
    await expect(tick).toHaveText('check');
    const after = await lines();
    const glyph = (await tick.boundingBox())!;
    console.log(
      `[pin tick] ${lang} ${after.length} line(s) ${JSON.stringify({ first: after[0], glyph })}`
    );

    expect(after).toEqual(before);
    const [first] = after;
    const tickMiddle = glyph.y + glyph.height / 2;
    expect(
      Math.abs(tickMiddle - (first.top + first.bottom) / 2)
    ).toBeLessThanOrEqual(2);
    const gap = first.left - (glyph.x + glyph.width);
    expect(gap).toBeGreaterThanOrEqual(4);
    expect(gap).toBeLessThanOrEqual(12);
  });
}

test('without the event, coming back to the window re-reads the pin', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false, event: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);

  await setPin(page, true);
  await expect(
    guide(page).getByRole('status').locator('[data-pin-status-words]')
  ).toHaveText('Waiting for you to pin…');
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(
    guide(page).getByRole('status').locator('[data-pin-status-words]')
  ).toHaveText('Pinned. Closing…');
});

test('never in the popup', async ({ context, extensionId }) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false, ...REVIEW_DUE });
  const page = await openPopup(context, extensionId);
  await expect(reviewCard(page)).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
});

test('an existing user who never pinned sees it; with setup not started, nothing follows it', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSessions(context, buildContainer());
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await guide(page).getByRole('button', { name: 'Skip', exact: true }).click();
  // The dismissal is stored in the same dispatch that would open setup.
  await expect
    .poll(async () => (await storedSettings(page)).isPinGuideDismissed)
    .toBe(true);
  await expect(guide(page)).toHaveCount(0);
  await expect(page.locator('dialog[open]')).toHaveCount(0);
});

test('with setup pending, unpinned: setup opens first, and the guide when it closes', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, {
    isPinGuideDismissed: false,
    setupState: 'pending',
  });
  const page = await openFullView(context, extensionId);
  const setup = page.getByRole('dialog', {
    name: 'Make Tab Keeper yours',
    exact: true,
  });
  await expect(setup).toBeVisible();
  await expect(guide(page)).toHaveCount(0);
  await setup.getByText('Skip setup', { exact: true }).click();
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  await expect(setup).toHaveCount(0);
});

test.describe('dismissals stick on this machine', () => {
  test.use({ freshProfile: true });

  for (const how of ['Skip', 'Close', 'Escape'] as const) {
    test(`${how} dismisses it for good`, async ({ context, extensionId }) => {
      await stubToolbarPin(context, { pinned: false });
      await seedSettingsIfAbsent(context, {
        isPinGuideDismissed: false,
        ...REVIEW_DUE,
      });
      const page = await openFullView(context, extensionId);
      await expect(guide(page)).toBeVisible();
      // KAN-982. Measured at rest: menus grow in, dialogs rise.
      await documentLanded(page);
      if (how === 'Escape') await page.keyboard.press('Escape');
      else
        await guide(page)
          .getByRole('button', { name: how, exact: true })
          .click();
      await expect(guide(page)).toHaveCount(0);
      expect((await storedSettings(page)).isPinGuideDismissed).toBe(true);

      await page.reload();
      await expect(reviewCard(page)).toBeVisible();
      await expect(guide(page)).toHaveCount(0);
    });
  }

  test('a new install reaches it from Get started, after the run and setup', async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned: false });
    const popup = await openPopup(context, extensionId);
    await popup
      .getByRole('dialog', {
        name: 'Tab Keeper Manage tabs now. Keep them for later.',
        exact: true,
      })
      .getByRole('button', { name: 'Get started', exact: true })
      .click();
    const full = await waitForFullView(context);
    await pastCompactViewCard(full);
    await finishFullRun(full);
    await expect(guide(full)).toHaveCount(0);
    await full
      .getByRole('dialog', { name: 'Make Tab Keeper yours', exact: true })
      .getByText('Skip setup', { exact: true })
      .click();
    await expect(guide(full)).toBeVisible();
  });
});

// KAN-411. Chrome's puzzle piece sits ~107px in from the window's right edge,
// left of the profile icon and ⋮; the arrow points up at it.
test('the arrow points straight up at the puzzle piece, clear of the guide', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  expect(page.viewportSize()).toEqual({ width: 1280, height: 800 });
  const measured = await page.evaluate(() => {
    const arrow = document.querySelector('[data-pin-arrow] svg');
    const head = document.querySelector('[data-pin-arrow] [data-arrow-head]');
    const dialog = document.querySelector('dialog[open]');
    if (arrow === null || head === null || dialog === null) {
      throw new Error('no arrow or guide');
    }
    const box = arrow.getBoundingClientRect();
    const tip = head.getBoundingClientRect();
    const guideBox = dialog.getBoundingClientRect();
    return {
      // The head rises symmetrically to the tip, so its box centre is the tip's x.
      tipFromRight: window.innerWidth - (tip.left + tip.width / 2),
      tipTop: tip.top,
      box: {
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      },
      guide: {
        left: guideBox.left,
        right: guideBox.right,
        top: guideBox.top,
        bottom: guideBox.bottom,
      },
    };
  });
  console.log(`[pin arrow] ${JSON.stringify(measured)}`);
  // ±4px: the tip is a stroke 2.6 viewBox units wide, and Chrome's own layout varies.
  expect(Math.abs(measured.tipFromRight - 107)).toBeLessThanOrEqual(4);
  // Straight up: the tip is the arrow's top, not a corner.
  expect(measured.tipTop - measured.box.top).toBeLessThan(12);
  const { box, guide: g } = measured;
  const overlaps =
    box.left < g.right &&
    box.right > g.left &&
    box.top < g.bottom &&
    box.bottom > g.top;
  expect(overlaps).toBe(false);
});

// KAN-411. Chrome's real order: field, then the pinned extension, then the puzzle.
test('steps 1 and 3 draw the toolbar in Chrome’s order, the pinned extension left of the puzzle', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  const order = (step: number) =>
    page.evaluate((index) => {
      const li = document.querySelectorAll('dialog[open] ol > li')[index];
      const named = ['field', 'tab-keeper', 'puzzle'];
      return [
        ...li.querySelectorAll(
          '[data-toolbar-part], [data-soft-part="address"]'
        ),
      ]
        .map((el) => ({
          name:
            el.getAttribute('data-toolbar-part') ??
            (el.getAttribute('data-soft-part') === 'address' ? 'field' : ''),
          left: el.getBoundingClientRect().left,
          width: el.getBoundingClientRect().width,
        }))
        .filter((part) => named.includes(part.name) && part.width > 0)
        .sort((a, b) => a.left - b.left)
        .map((part) => part.name);
    }, step);
  expect(await order(0)).toEqual(['field', 'puzzle']);
  expect(await order(2)).toEqual(['field', 'tab-keeper', 'puzzle']);
});

// The pointer's tip lands on the lower-right corner of the square it clicks.
test('each step’s pointer tip sits on its mint square’s corner', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  const gaps = await page.evaluate(() =>
    [0, 1].map((index) => {
      const li = document.querySelectorAll('dialog[open] ol > li')[index];
      const mint = li.querySelector('[data-toolbar-part="mint"]');
      const pointer = li.querySelector('[data-toolbar-part="pointer"] path');
      if (mint === null || pointer === null)
        throw new Error('no mint or pointer');
      const m = mint.getBoundingClientRect();
      // The path starts at its tip, and the tip is its box's left edge and top.
      const p = pointer.getBoundingClientRect();
      return { x: p.left - m.right, y: p.top - m.bottom };
    })
  );
  console.log(`[step pointer tips] ${JSON.stringify(gaps)}`);
  for (const gap of gaps) {
    expect(Math.abs(gap.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(gap.y)).toBeLessThanOrEqual(2);
  }
});

test('step 2 name shows Tab Keeper whole before the cut', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedSettings(context, { isPinGuideDismissed: false });
  const page = await openFullView(context, extensionId);
  await expect(guide(page)).toBeVisible();
  // KAN-982. Measured at rest: menus grow in, dialogs rise.
  await documentLanded(page);
  // Fractional edges: an integer clientWidth rounds away a sub-pixel overrun.
  const fit = await page.evaluate(() => {
    const el = document.querySelector('[data-pin-app-name]');
    const text = el?.firstChild;
    if (!(el instanceof HTMLElement) || !(text instanceof Text)) {
      throw new Error('no app name text');
    }
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 'Tab Keeper'.length);
    const probe = document.createElement('span');
    probe.textContent = '…';
    el.appendChild(probe);
    const ellipsis = probe.getBoundingClientRect().width;
    probe.remove();
    return {
      wordEnd: range.getBoundingClientRect().right,
      ellipsis,
      boxEnd: el.getBoundingClientRect().right,
    };
  });
  console.log(`[name fit] ${JSON.stringify(fit)}`);
  expect(fit.wordEnd + fit.ellipsis).toBeLessThanOrEqual(fit.boxEnd);
});

for (const [theme, palette] of THEMES) {
  test(`${theme}: the guide reads at 4.5:1, waiting and pinned`, async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned: false });
    await seedSettings(context, { theme, isPinGuideDismissed: false });
    const page = await openFullView(context, extensionId);
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    await expectReadable(guide(page), `${theme} pin guide, waiting`);
    await expectReadable(
      guide(page).locator('[data-pin-why]'),
      `${theme} pin guide, why line`
    );
    await setPin(page, true);
    await expect(
      guide(page).getByRole('status').locator('[data-pin-status-words]')
    ).toHaveText('Pinned. Closing…');
    await expectReadable(guide(page), `${theme} pin guide, pinned`);
  });
}

// KAN-1086. The arrow draws in the theme's ink, as every arrow does, readable on the dim.
for (const [theme, palette] of THEMES) {
  const expected = palette.TEXT_COLOR;
  test(`${theme}: the arrow is the theme's ink, at 3:1 or more on the dim`, async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned: false });
    await seedSettings(context, { theme, isPinGuideDismissed: false });
    const page = await openFullView(context, extensionId);
    await expect(guide(page)).toBeVisible();
    // KAN-982. Measured at rest: menus grow in, dialogs rise.
    await documentLanded(page);
    const boxes = await page.evaluate(() => {
      const r = (s: string) => {
        const b = document.querySelector(s)!.getBoundingClientRect();
        return { left: b.left, top: b.top, width: b.width, height: b.height };
      };
      return { arrow: r('[data-pin-arrow] svg'), guide: r('dialog[open]') };
    });
    const { arrow, guide: g } = boxes;
    const counts = await coloursIn(page, arrow);
    const [ground, guideFill] = await pixelsAt(page, [
      [arrow.left - 6, arrow.top + arrow.height / 2],
      [g.left + 6, g.top + g.height - 6],
    ]);
    // CONTROL: the decode reads the guide's own fill as its token.
    expect(guideFill).toBe(palette.PRIMARY_COLOR);
    const strokePx = counts[expected] ?? 0;
    const ratio = contrast(ground, expected);
    console.log(
      `[pin arrow colour] ${theme} ${expected} ${strokePx}px on ${ground} ${ratio.toFixed(2)}:1`
    );
    // A 3px line's solid core (KAN-1086): 105px at the guide's size.
    expect(strokePx).toBeGreaterThanOrEqual(80);
    expect(ratio).toBeGreaterThanOrEqual(3);
  });
}
