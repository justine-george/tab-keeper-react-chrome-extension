import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { buildContainer, buildSession } from './fixtures/seed';
import { stubToolbarPin } from './fixtures/toolbarPin';
import {
  FULL,
  FULL_VIEW_PATH,
  openFullView,
  openPage,
  openPopup,
  POPUP,
  storedSettings,
  waitForFullView,
} from './fixtures/onboarding';
import {
  card,
  cardAt,
  cardButton,
  compactViewCard,
  hello,
  nextTo,
  pastCompactViewCard,
  placed,
  replayNote,
  runCheck,
  runDrawn,
  seedRawSettingsIfAbsent,
  seedSessionsIfAbsent,
  startRunFromHelp,
  storedRun,
  storedTitles,
  watchRunDrawn,
} from './fixtures/run';

// §11 on the real build: every open resumes, reshows, or starts, and nothing is deleted on open.

test.use({ freshProfile: true });

const KEPT = buildContainer([
  buildSession({ tabGroupId: 'kept', title: 'Kept' }),
]);
const ANSWERED = {
  cloudConsent: 'granted',
  isAutoSync: false,
  isPinGuideDismissed: true,
  isFullViewCalloutSeen: true,
};
const running = (
  view: 'popup' | 'full',
  step: number,
  sessionId: string | null
) => ({
  view,
  step,
  sessionId,
  hello: 'welcome',
  welcomeShows: null,
  ended: null,
});

// The queue has decided every entry for this open.
const queueDone = (page: Page) =>
  expect(page.locator('html')).toHaveAttribute('data-first-open', /.+/);

async function popupRunAtStep(context: BrowserContext, step: number) {
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    isWhatsNew2Seen: true,
    setupState: 'pending',
    firstRun: running('popup', step, 'kept'),
  });
  await seedSessionsIfAbsent(context, KEPT);
}

async function fullRunAtStep4(context: BrowserContext) {
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    isWhatsNew2Seen: true,
    setupState: 'pending',
    firstRun: running('full', 4, 'kept'),
  });
  await seedSessionsIfAbsent(context, KEPT);
}

test('a popup run closed mid-step resumes at the same step on the next popup open', async ({
  context,
  extensionId,
}) => {
  await popupRunAtStep(context, 3);
  const first = await openPopup(context, extensionId);
  await runCheck(first, 'resumed');
  await expect(cardAt(first, 3)).toBeVisible();
  await nextTo(first, 4);
  await first.close();
  const again = await openPopup(context, extensionId);
  await runCheck(again, 'resumed');
  await expect(cardAt(again, 4)).toBeVisible();
});

test('a popup opened over a full view that runs the run shows nothing of it, and the full view runs on', async ({
  context,
  extensionId,
}) => {
  await fullRunAtStep4(context);
  await watchRunDrawn(context);
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'resumed');
  await expect(cardAt(full, 4)).toBeVisible();
  const popup = await openPopup(context, extensionId);
  await runCheck(popup, 'otherView');
  await queueDone(popup);
  expect(await runDrawn(popup)).toEqual([]);
  // CONTROL: the same observer saw the full view's card.
  expect(await runDrawn(full)).toEqual(['card']);
  await nextTo(full, 5);
});

test('Help pressed in the popup while the full view runs: the popup takes the run, the full view stops quietly, nothing is deleted (Review Focus 3)', async ({
  context,
  extensionId,
}) => {
  await fullRunAtStep4(context);
  const full = await openFullView(context, extensionId);
  await expect(cardAt(full, 4)).toBeVisible();
  const popup = await openPopup(context, extensionId);
  await startRunFromHelp(popup);
  await expect(cardAt(popup, 1)).toBeVisible();
  await expect(card(full)).toHaveCount(0);
  await expect(full.locator('[data-coach-dim]')).toHaveCount(0);
  expect(await storedRun(popup)).toMatchObject({
    view: 'popup',
    step: 1,
    ended: null,
  });
  expect(await storedTitles(popup)).toEqual(['Kept']);
});

test('a second full view leaves the run to the first (R1)', async ({
  context,
  extensionId,
}) => {
  await fullRunAtStep4(context);
  await watchRunDrawn(context);
  const first = await openFullView(context, extensionId);
  await expect(cardAt(first, 4)).toBeVisible();
  const second = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  await runCheck(second, 'elsewhere');
  await queueDone(second);
  expect(await runDrawn(second)).not.toContain('card');
  // CONTROL: closing the first frees the lock; a reload of the second resumes, and the same observer sees it.
  await first.close();
  await second.reload();
  await runCheck(second, 'resumed');
  await expect(cardAt(second, 4)).toBeVisible();
  expect(await runDrawn(second)).toContain('card');
});

// §12, controller ruling: setup and the guide come after the run, which only the lock holder shows.
for (const elsewhere of [true, false]) {
  test(
    elsewhere
      ? 'a second full view while the first runs the run draws no setup and no pin guide'
      : 'CONTROL: with no run running elsewhere, the same second full view draws setup',
    async ({ context, extensionId }) => {
      await stubToolbarPin(context, { pinned: false });
      await seedRawSettingsIfAbsent(context, {
        ...ANSWERED,
        isPinGuideDismissed: false,
        isWhatsNew2Seen: true,
        setupState: 'pending',
        firstRun: elsewhere
          ? running('full', 4, 'kept')
          : { ...running('full', 8, 'kept'), ended: 'finished' },
      });
      await seedSessionsIfAbsent(context, KEPT);
      await watchRunDrawn(context);
      const first = await openFullView(context, extensionId);
      await queueDone(first);
      const second = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
      await runCheck(second, elsewhere ? 'elsewhere' : 'ended');
      await queueDone(second);
      expect(await runDrawn(second)).toEqual(elsewhere ? [] : ['setup']);
    }
  );
}

test('a full view reloaded at Hello shows Hello again', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    setupState: 'pending',
    firstRun: running('full', 0, null),
  });
  const full = await openFullView(context, extensionId);
  await expect(hello(full)).toBeVisible();
  await full.reload();
  await runCheck(full, 'resumed');
  await expect(hello(full)).toBeVisible();
});

test('R13: a Show me here user’s first full-view visit starts the run at step 1, never Hello; a later visit does not', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    setupState: 'pending',
    firstRun: { ...running('popup', 7, null), ended: 'finished' },
  });
  await watchRunDrawn(context);
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'started');
  await expect(cardAt(full, 1)).toBeVisible();
  await queueDone(full);
  // No Hello; the CONTROL that Hello is drawn is the test 'a fresh profile whose first open is the full view gets Hello', and the card is the CONTROL for the later visit.
  expect(await runDrawn(full)).toEqual(['card']);
  expect(await storedRun(full)).toMatchObject({
    view: 'full',
    step: 1,
    ended: null,
  });
  await cardButton(full, 'Skip tutorial').click();
  await expect.poll(() => storedRun(full)).toMatchObject({ ended: 'skipped' });
  await full.reload();
  await runCheck(full, 'ended');
  await queueDone(full);
  expect(await runDrawn(full)).not.toContain('card');
});

const WHATS_NEW = "Tab Keeper What's new in 2.0";

test('KAN-623: an upgrader’s popup says What’s new; Start opens the full view on the compact-view card under ⤡, then step 1, with no second Hello', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  await watchRunDrawn(context);
  const popup = await openPopup(context, extensionId);
  await runCheck(popup, 'started');
  await expect(hello(popup)).toHaveAccessibleName(WHATS_NEW);
  expect(await storedRun(popup)).toMatchObject({
    view: 'popup',
    step: 0,
    hello: 'whatsNew',
    welcomeShows: 1,
  });
  expect((await storedSettings(popup)).isWhatsNew2Seen).not.toBe(true);
  expect(await runDrawn(popup)).toEqual(['hello']);
  await hello(popup)
    .getByRole('button', { name: 'Start', exact: true })
    .click();
  const full = await waitForFullView(context);
  await runCheck(full, 'resumed');
  const compact = compactViewCard(full);
  await expect(compact).toBeVisible();
  await expect(compact).toContainText('Your compact view is still here.');
  await expect(compact.getByRole('progressbar')).toHaveCount(0);
  // Under ⤡: the ring is drawn around the Open compact view button.
  const ring = await full.locator('[data-coach-ring]').boundingBox();
  const button = await full
    .getByRole('button', { name: 'Open compact view' })
    .boundingBox();
  if (ring === null || button === null) throw new Error('not drawn');
  expect(ring.x).toBeLessThanOrEqual(button.x);
  expect(ring.x + ring.width).toBeGreaterThanOrEqual(button.x + button.width);
  expect(ring.y).toBeLessThanOrEqual(button.y);
  expect(ring.y + ring.height).toBeGreaterThanOrEqual(button.y + button.height);
  expect(await storedRun(full)).toMatchObject({
    view: 'full',
    step: 0,
    hello: 'whatsNew',
    helloIn: 'popup',
    ended: null,
  });
  expect((await storedSettings(full)).isWhatsNew2Seen).toBe(true);
  await pastCompactViewCard(full);
  // CONTROL: the same observer, in the full view, saw the cards and no Hello.
  const drawn = await runDrawn(full);
  expect(drawn).toContain('card');
  expect(drawn).toContain('compactView');
  expect(drawn).not.toContain('hello');
});

test('KAN-623: the full view reloaded on the compact-view card shows it again', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  const popup = await openPopup(context, extensionId);
  await hello(popup)
    .getByRole('button', { name: 'Start', exact: true })
    .click();
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
  await full.reload();
  await runCheck(full, 'resumed');
  await expect(compactViewCard(full)).toBeVisible();
  await expect(hello(full)).toHaveCount(0);
});

test('KAN-623: at the narrowest full view the compact-view card stays on screen', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  const popup = await openPopup(context, extensionId);
  await hello(popup)
    .getByRole('button', { name: 'Start', exact: true })
    .click();
  const full = await waitForFullView(context);
  await full.setViewportSize({ width: 480, height: 640 });
  await expect(compactViewCard(full)).toBeVisible();
  await placed(full);
  const box = await compactViewCard(full).boundingBox();
  if (box === null) throw new Error('no card');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(480);
  expect(box.y + box.height).toBeLessThanOrEqual(640);
});

test('KAN-623: an upgrader who skips What’s new in the popup gets no Hello in the full view', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  await watchRunDrawn(context);
  const popup = await openPopup(context, extensionId);
  await expect(hello(popup)).toHaveAccessibleName(WHATS_NEW);
  await hello(popup)
    .getByRole('button', { name: 'Skip tutorial', exact: true })
    .click();
  await expect.poll(() => storedRun(popup)).toMatchObject({ ended: 'skipped' });
  await expect(replayNote(popup)).toBeVisible();
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'ended');
  await queueDone(full);
  expect(await runDrawn(full)).toEqual([]);
  // CONTROL: the popup, watched the same way, drew its Hello.
  expect(await runDrawn(popup)).toContain('hello');
});

test('KAN-623: What’s new closed unanswered in the popup shows again on the next open, counted', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  const first = await openPopup(context, extensionId);
  await expect(hello(first)).toHaveAccessibleName(WHATS_NEW);
  await first.close();
  const second = await openPopup(context, extensionId);
  await runCheck(second, 'reshown');
  await expect(hello(second)).toHaveAccessibleName(WHATS_NEW);
  expect(await storedRun(second)).toMatchObject({
    view: 'popup',
    step: 0,
    hello: 'whatsNew',
    welcomeShows: 2,
    ended: null,
  });
});

test('an upgrader who opens the full view first gets What’s new there, once', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, { ...ANSWERED });
  await seedSessionsIfAbsent(context, KEPT);
  await watchRunDrawn(context);
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'started');
  await expect(hello(full)).toHaveAccessibleName(
    "Tab Keeper What's new in 2.0"
  );
  // CONTROL: the same observer saw the full view's Hello.
  const drawn = await runDrawn(full);
  expect(drawn).toContain('hello');
  // KAN-623. The card is only for a run that began in the popup.
  expect(drawn).not.toContain('compactView');
  // KAN-1059. In place, the first card has no Skip tutorial: Esc skips.
  await expect(
    hello(full).getByRole('button', { name: 'Skip tutorial' })
  ).toHaveCount(0);
  await full.keyboard.press('Escape');
  await full.reload();
  await runCheck(full, 'ended');
});

test('Q8: a never-saved 1.9 user gets the 2.0 welcome in the popup, and their consent answer stays granted', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    cloudConsent: 'granted',
    isAutoSync: true,
  });
  const popup = await openPopup(context, extensionId);
  await expect(
    popup.getByRole('dialog', {
      name: 'Tab Keeper Manage tabs now. Keep them for later.',
      exact: true,
    })
  ).toBeVisible();
  await runCheck(popup, 'started');
  const stored: unknown = await popup.evaluate(() =>
    JSON.parse(localStorage.getItem('settingsData') ?? '{}')
  );
  expect(stored).toMatchObject({
    cloudConsent: 'granted',
    setupState: 'pending',
    firstRun: { view: 'popup', step: 0, welcomeShows: 1 },
  });
});

test('unpinned and undismissed, a full view with a running run shows the run, never the pin guide', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: false });
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    isPinGuideDismissed: false,
    isWhatsNew2Seen: true,
    firstRun: running('full', 1, null),
  });
  await watchRunDrawn(context);
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'resumed');
  await expect(cardAt(full, 1)).toBeVisible();
  await queueDone(full);
  expect(await runDrawn(full)).toEqual(['card']);
  // CONTROL: once the run has ended, the same machine's next open draws the guide, and the same observer sees it.
  await cardButton(full, 'Skip tutorial').click();
  await expect.poll(() => storedRun(full)).toMatchObject({ ended: 'skipped' });
  await full.reload();
  await runCheck(full, 'ended');
  await expect(
    full.getByRole('dialog', {
      name: 'Pin Tab Keeper to your toolbar',
      exact: true,
    })
  ).toBeVisible();
  expect(await runDrawn(full)).toEqual(['pinGuide']);
});

test.describe('with no Web Locks', () => {
  test.beforeEach(async ({ context }) => {
    await context.addInitScript(() => {
      Reflect.deleteProperty(Navigator.prototype, 'locks');
    });
  });

  test('a recorded run is never resumed (R1)', async ({
    context,
    extensionId,
  }) => {
    await seedRawSettingsIfAbsent(context, {
      ...ANSWERED,
      isWhatsNew2Seen: true,
      firstRun: running('popup', 3, 'kept'),
    });
    await seedSessionsIfAbsent(context, KEPT);
    await watchRunDrawn(context);
    const popup = await openPopup(context, extensionId);
    await runCheck(popup, 'unknown');
    await queueDone(popup);
    expect(await runDrawn(popup)).toEqual([]);
    // CONTROL: the run still shows where it starts, and the same observer sees it.
    await startRunFromHelp(popup);
    await expect(cardAt(popup, 1)).toBeVisible();
    expect(await runDrawn(popup)).toEqual(['card']);
  });
});

test('no open deletes a session: a popup run on a sample, interrupted and reopened, keeps it (hard rule 4)', async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    ...ANSWERED,
    isWhatsNew2Seen: true,
  });
  const popup = await openPopup(context, extensionId);
  await startRunFromHelp(popup);
  await cardButton(popup, 'Use an example').click();
  await expect(cardAt(popup, 2)).toBeVisible();
  const titles = await storedTitles(popup);
  expect(titles).toHaveLength(1);
  await popup.close();
  const again = await openPage(context, extensionId, 'index.html', POPUP);
  await runCheck(again, 'resumed');
  await expect(cardAt(again, 2)).toBeVisible();
  expect(await storedRun(again)).toMatchObject({ step: 2 });
  expect(await storedTitles(again)).toEqual(titles);
});

// The full view greets a new install with the run's Hello: the welcome and setup are never drawn.
test('a fresh profile whose first open is the full view gets Hello, never the welcome or setup', async ({
  context,
  extensionId,
}) => {
  await watchRunDrawn(context);
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'started');
  await queueDone(full);
  await expect(hello(full)).toHaveAccessibleName(
    'Tab Keeper Manage tabs now. Keep them for later.'
  );
  expect(await runDrawn(full)).toEqual(['hello']);
  expect(await storedSettings(full)).toMatchObject({
    cloudConsent: 'declined',
    setupState: 'pending',
    firstRun: running('full', 0, null),
  });
  // Esc ends it as the welcome's Not now would have: skipped (KAN-1059: no Skip tutorial here).
  await full.keyboard.press('Escape');
  await expect.poll(() => storedRun(full)).toMatchObject({ ended: 'skipped' });
});

test('CONTROL: the same observer sees a fresh profile’s first popup open draw the welcome', async ({
  context,
  extensionId,
}) => {
  await watchRunDrawn(context);
  const popup = await openPopup(context, extensionId);
  await queueDone(popup);
  await expect(
    popup.getByRole('dialog', {
      name: 'Tab Keeper Manage tabs now. Keep them for later.',
      exact: true,
    })
  ).toBeVisible();
  expect(await runDrawn(popup)).toEqual(['cloudConsent']);
});
