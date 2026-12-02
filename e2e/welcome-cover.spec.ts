import type { Locator, Page } from '@playwright/test';
import { test, expect } from './fixtures/extension';
import { FULL, FULL_VIEW_PATH, openPopup } from './fixtures/onboarding';
import { seedSettings } from './fixtures/seed';
import { FULL_AT_HELLO, hello } from './fixtures/run';

// KAN-1059, S3c on the real build: the picture is the card's cover, then the mark and name, the two-line headline,
// the text and the buttons, at the measured gaps; Play again sits between the panes.

test.use({ freshProfile: true });

const SETTLED = {
  cloudConsent: 'declined',
  isAutoSync: false,
  setupState: 'done',
  hasOpenedFullView: true,
  isWhatsNew2Seen: true,
  isPinGuideDismissed: true,
  isFullViewCalloutSeen: true,
};
const welcome = (page: Page) =>
  page.getByRole('dialog', {
    name: 'Tab Keeper Manage tabs now. Keep them for later.',
    exact: true,
  });

type Box = { left: number; right: number; top: number; bottom: number };
type Layout = {
  inner: Box;
  firstIsCover: boolean;
  cover: Box;
  brand: Box;
  mark: Box;
  headline: Box;
  headlineLines: Box[];
  headlineWeight: string;
  text: Box;
  lastText: Box;
  actions: Box;
  skip: Box | null;
  windowPane: Box;
  appPane: Box;
};

// Every box in px from the page; `inner` is the dialog inside its border.
async function layoutOf(dialog: Locator): Promise<Layout> {
  return dialog.evaluate((d) => {
    const edges = (r: DOMRect): Box => ({
      left: r.left,
      right: r.right,
      top: r.top,
      bottom: r.bottom,
    });
    const box = (e: Element | null | undefined): Box => {
      if (!e) throw new Error('missing');
      return edges(e.getBoundingClientRect());
    };
    const outer = d.getBoundingClientRect();
    const b = parseFloat(getComputedStyle(d).borderLeftWidth);
    const cover = d.querySelector('[data-hero-frame]');
    const headline = d.querySelector('h2');
    const texts = [...d.querySelectorAll(':scope > p:not([id$="-brand"])')];
    const actions = d.lastElementChild;
    return {
      inner: {
        left: outer.left + b,
        right: outer.right - b,
        top: outer.top + b,
        bottom: outer.bottom - b,
      },
      firstIsCover: d.firstElementChild === cover,
      cover: box(cover),
      brand: box(d.querySelector('[id$="-brand"]')),
      mark: box(d.querySelector('[id$="-brand"] svg')),
      headline: box(headline),
      headlineLines: [...(headline?.children ?? [])].map(box),
      headlineWeight: headline ? getComputedStyle(headline).fontWeight : '',
      text: box(texts[0] ?? null),
      lastText: box(texts[texts.length - 1] ?? null),
      actions: box(actions),
      // The link's text, not its box: a flush link pulls its padding out past the edge (KAN-1036).
      // The way out, when the card has one: the full view's Hello has only Start (KAN-1059).
      skip: (() => {
        const link = [...(actions?.querySelectorAll('button') ?? [])].find(
          (b) =>
            b.textContent === 'Skip tutorial' ||
            b.textContent === 'Show me here'
        );
        if (!link) return null;
        const range = document.createRange();
        range.selectNodeContents(link);
        return edges(range.getBoundingClientRect());
      })(),
      windowPane: box(d.querySelector('[data-hero-part="window"]')),
      appPane: box(d.querySelector('[data-hero-part="app"]')),
    };
  });
}

// Within the 1px a rounded position or a fractional dialog can move an edge.
const near = (actual: number, expected: number) =>
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);

// `wayOut`: whether the card shows a link beside its button (the first install's Show me here), or only the button.
function expectS3c(l: Layout, inset: number, wayOut: boolean) {
  // The cover: first, edge to edge, flush with the dialog's top.
  expect(l.firstIsCover).toBe(true);
  near(l.cover.left, l.inner.left);
  near(l.cover.right, l.inner.right);
  near(l.cover.top, l.inner.top);
  // The panes keep `inset` from the cover's top, at least that from its sides, centred, and run past its bottom edge.
  near(l.windowPane.top, l.cover.top + inset);
  expect(l.windowPane.left - l.cover.left).toBeGreaterThanOrEqual(inset - 1);
  near(l.windowPane.left - l.cover.left, l.cover.right - l.appPane.right);
  expect(l.windowPane.bottom).toBeGreaterThan(l.cover.bottom);
  // The gaps down: 24, 8, 12, then 28 to the buttons and 24 to the bottom.
  near(l.brand.top - l.cover.bottom, 24);
  near(l.headline.top - l.brand.bottom, 8);
  near(l.text.top - l.headline.bottom, 12);
  near(l.actions.top - l.lastText.bottom, 28);
  near(l.inner.bottom - l.actions.bottom, 24);
  // One left edge, 24 in: the mark, the headline, the text, and the way out when there is one.
  const lefts = {
    mark: l.mark.left,
    headline: l.headline.left,
    text: l.text.left,
    ...(l.skip === null ? {} : { link: l.skip.left }),
  };
  expect(
    Object.fromEntries(
      Object.entries(lefts).map(([k, v]) => [k, Math.round(v - l.inner.left)])
    )
  ).toEqual({
    mark: 24,
    headline: 24,
    text: 24,
    ...(wayOut ? { link: 24 } : {}),
  });
  // Two lines, each its own row, at the dialogs' one weight.
  expect(l.headlineLines).toHaveLength(2);
  expect(l.headlineLines[1].top).toBeGreaterThanOrEqual(
    l.headlineLines[0].bottom - 1
  );
  expect(l.headlineWeight).toBe('400');
}

// The loop has played and the dialog has finished rising: Play again shows.
const rested = (dialog: Locator) =>
  expect(dialog.getByRole('button', { name: 'Play again' })).toBeVisible({
    timeout: 15000,
  });

// The panes run past the cover's bottom; scrolling to them must not slide the picture inside the cover.
async function expectCoverStaysPut(dialog: Locator) {
  const pane = dialog.locator('[data-hero-part="window"]');
  const before = await pane.boundingBox();
  await pane.scrollIntoViewIfNeeded();
  const after = await pane.boundingBox();
  expect(after?.y).toBe(before?.y);
}

// Play again: inside the gap between the panes, clear of both.
async function expectReplayInGap(dialog: Locator, l: Layout) {
  const replay = dialog.getByRole('button', { name: 'Play again' });
  const r = await replay.boundingBox();
  if (r === null) throw new Error('no Play again box');
  expect(r.x).toBeGreaterThanOrEqual(l.windowPane.right);
  expect(r.x + r.width).toBeLessThanOrEqual(l.appPane.left);
  expect(r.y).toBeGreaterThanOrEqual(l.cover.top);
  expect(r.y + r.height).toBeLessThanOrEqual(l.cover.bottom);
}

for (const [tag, size, inset] of [
  ['a full-view window', FULL, 24],
  ['a narrow window (420 px)', { width: 420, height: 800 }, 16],
] as const) {
  test(`the tour's Hello in ${tag}: the cover, then the name, the headline, the text and the buttons`, async ({
    context,
    extensionId,
  }) => {
    await seedSettings(context, { ...SETTLED, firstRun: FULL_AT_HELLO });
    const page = await context.newPage();
    await page.setViewportSize(size);
    await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
    const dialog = hello(page);
    await expect(dialog).toHaveAccessibleName(
      'Tab Keeper Manage tabs now. Keep them for later.'
    );
    await expect(dialog).toHaveAccessibleDescription(
      'Save every window in one click, and open it again any time.'
    );
    await rested(dialog);
    const l = await layoutOf(dialog);
    // KAN-1059. In place, Start alone: step 1 and Esc skip.
    expectS3c(l, inset, false);
    await expectReplayInGap(dialog, l);
    await expectCoverStaysPut(dialog);
  });
}

test('the first-install welcome: the cover, then the name, the headline, the text, the hint and the buttons', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  const dialog = welcome(page);
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleDescription(
    'Save every window in one click, and open it again any time.'
  );
  await rested(dialog);
  const l = await layoutOf(dialog);
  expectS3c(l, 24, true);
  // The hint sits 12 under the text.
  near(l.lastText.top - l.text.bottom, 12);
  await expectReplayInGap(dialog, l);
  await expectCoverStaysPut(dialog);
});
