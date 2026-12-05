import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { storedSettings, waitForFullView } from './fixtures/onboarding';
import { escapesPrevented, watchEscapes } from './fixtures/escapeProbe';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import {
  POPUP_RUN,
  card,
  cardAt,
  cardButton,
  cardSide,
  centreOf,
  backOnTourAndSetup,
  leaveSettings,
  hitAt,
  landedAt,
  nextTo,
  openRunFromHelp,
  openRunFromHelpIn,
  storedRun,
  storedTitles,
} from './fixtures/run';
import { COACH } from '../src/components/tour/coachMarkPlacement';

// §4 on the real build, from Help: 8 cards in the popup, ending on ⤢.

async function toStepTwo(page: Page) {
  await expect.poll(() => cardSide(page)).toBe('right');
  await expect(cardButton(page, 'Back')).toHaveCount(0);
  await cardButton(page, 'Use an example').click();
  await expect(cardAt(page, 2)).toBeVisible();
}

// A row's Open as drawn: its filter, and whether it says it is unavailable.
const openLook = (page: Page, id: string) =>
  page
    .locator(
      `[data-pane="sessions"] [data-drag-row-id="${id}"] [data-tour-anchor="row-open"]`
    )
    .evaluate((el) => [
      getComputedStyle(el).filter,
      el.getAttribute('aria-disabled'),
    ]);

test('the eight cards in their places, then Done; the callout is marked seen; nothing opens after', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  for (const [step, side] of [
    [2, 'below'],
    [3, 'below'],
    [4, 'below'],
    [5, 'below'],
    [6, 'below'],
    [7, 'left'],
    [8, 'below'],
  ] as const) {
    if (step > 2) await nextTo(page, step);
    await expect.poll(() => cardSide(page)).toBe(side);
    // Step 7 sits in the left pane, 40px in as the popup mock places it (A2),
    // or further left where that keeps its 28px from the anchor (KAN-747:
    // the saved pane's content starts 9px nearer the list).
    if (step === 7) {
      const expected = async () => {
        const c = await card(page).boundingBox();
        const ring = await page.locator('[data-coach-ring]').boundingBox();
        if (c === null || ring === null) return null;
        const anchorLeft = ring.x + COACH.RING_INSET;
        return [
          c.x,
          Math.min(COACH.POPUP_LEFT, anchorLeft - COACH.GAP_SIDE - c.width),
        ];
      };
      await expect
        .poll(async () => {
          const e = await expected();
          return e !== null && Math.abs(e[0] - e[1]) <= 0.5;
        })
        .toBe(true);
      expect((await card(page).boundingBox())!.x).toBeLessThanOrEqual(
        COACH.POPUP_LEFT
      );
    }
  }
  await expect(cardButton(page, 'Skip tutorial')).toHaveCount(0);
  await cardButton(page, 'Done').click();
  // KAN-1075. Help's tour ends on Tour & setup, with no note.
  await backOnTourAndSetup(page);
  await expect(card(page)).toHaveCount(0);
  await expect
    .poll(() => storedRun(page))
    .toMatchObject({ view: 'popup', ended: 'finished' });
  expect((await storedSettings(page)).isFullViewCalloutSeen).toBe(true);
  await expect(page.locator('dialog:modal')).toHaveCount(0);
  await expect.poll(() => storedTitles(page)).toEqual([]);
});

// KAN-735. The popup has no saved-sessions card, so step 2 keeps the full sentence; step 6 names the header's right-click.
test('step 2 names the list, and step 6 says right-clicking the title opens the same menu', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  await expect(card(page).locator('p').first()).toHaveText(
    'Here are your saved sessions. The selected one shows its windows and tabs on the right.'
  );
  for (let step = 3; step <= 6; step++) await nextTo(page, step);
  await expect(card(page)).toContainText(
    'Copy all links, save as PDF, or delete'
  );
  await expect(card(page)).toContainText(
    'Right-click a session, window, group or tab to open its menu.'
  );
});

// KAN-1021. The popup's right pane is the one step 2's card points to: lit with the row, look-only.
test('step 2 lights the right pane with the row, look-only; the list around the row stays dimmed', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  await landedAt(page, 2);
  const detail = page.locator('[data-pane="detail"]');
  for (const part of [
    detail.locator('[data-tour-anchor="windows"]'),
    detail.locator('[data-tour-anchor="session-menu"]'),
  ])
    expect(await hitAt(page, ...(await centreOf(part)))).toBe('still');
  // CONTROL: the list under the card's row stays dimmed.
  const sessions = (await page
    .locator('[data-pane="sessions"]')
    .boundingBox())!;
  expect(
    await hitAt(page, sessions.x + 20, sessions.y + sessions.height - 10)
  ).toBe('dim');
});

test('⤢ at step 8 ends the run, then opens the full view', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  for (let step = 3; step <= 8; step++) await nextTo(page, step);
  await page.locator('[data-tour-anchor="expand"] [role="button"]').click();
  const full = await waitForFullView(context);
  await expect
    .poll(() => storedRun(full))
    .toMatchObject({ view: 'popup', ended: 'finished' });
});

test('in German, Use an example adds the sample under its German name', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { language: 'de' });
  const page = await openRunFromHelpIn(context, extensionId, POPUP_RUN, 'de');
  await cardButton(page, 'Beispiel verwenden').click();
  await expect(cardAt(page, 2)).toBeVisible();
  await expect
    .poll(() => storedTitles(page))
    .toEqual(['Beispiel: Wochenendreise']);
});

test('Esc on a card is Skip tutorial, and is prevented so the popup stays (KAN-403)', async ({
  context,
  extensionId,
}) => {
  await watchEscapes(context);
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  await page.keyboard.press('Escape');
  await expect.poll(() => storedRun(page)).toMatchObject({ ended: 'skipped' });
  expect(await escapesPrevented(page)).toEqual([true]);
  await expect.poll(() => storedTitles(page)).toEqual([]);
});

test('the user’s own session’s Open is undimmed after the run', async ({
  context,
  extensionId,
}) => {
  await seedSessions(
    context,
    buildContainer([buildSession({ tabGroupId: 'kept', title: 'Kept' })])
  );
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await toStepTwo(page);
  const run = await storedRun(page);
  const sample =
    typeof run === 'object' && run !== null
      ? Reflect.get(run, 'sessionId')
      : null;
  if (typeof sample !== 'string') throw new Error('the run has no session');
  // CONTROL: the run's own session's Open is dimmed and blocked at step 2.
  expect(await openLook(page, sample)).toEqual(['opacity(0.3)', 'true']);
  for (let step = 3; step <= 8; step++) await nextTo(page, step);
  await cardButton(page, 'Done').click();
  // KAN-1075. Help's tour ends on Tour & setup; back to the sessions.
  await backOnTourAndSetup(page);
  await leaveSettings(page);
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => storedTitles(page)).toEqual(['Kept']);
  expect(await openLook(page, 'kept')).toEqual(['none', null]);
});

test('the user’s own save is the run’s session: its Open is dimmed during the run and undimmed after Done', async ({
  context,
  extensionId,
}) => {
  const gmail = 'https://mail.google.com/mail/u/0/';
  await context.route(gmail, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<title>Inbox – Gmail</title>',
    })
  );
  await (await context.newPage()).goto(gmail);
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  await page
    .locator('[data-tour-anchor="save"]')
    .getByRole('button', {
      name: 'Save all open windows as a session',
      exact: true,
    })
    .click();
  await expect(cardAt(page, 2)).toBeVisible();
  await expect.poll(() => storedTitles(page)).toEqual(['Inbox – Gmail']);
  const run = await storedRun(page);
  const own =
    typeof run === 'object' && run !== null
      ? Reflect.get(run, 'sessionId')
      : null;
  if (typeof own !== 'string') throw new Error('the run has no session');
  // CONTROL: the run's session's Open is dimmed and blocked while the run points at it.
  expect(await openLook(page, own)).toEqual(['opacity(0.3)', 'true']);
  for (let step = 3; step <= 8; step++) await nextTo(page, step);
  await cardButton(page, 'Done').click();
  // KAN-1075. Help's tour ends on Tour & setup; back to the sessions.
  await backOnTourAndSetup(page);
  await leaveSettings(page);
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => openLook(page, own)).toEqual(['none', null]);
  expect(await storedTitles(page)).toEqual(['Inbox – Gmail']);
});

// KAN-505. A second save on the "Saved." card put another session on screen,
// and every card after it hid: the tour looked stopped. KAN-876: that save is the run's now.
test('save, Back, save again: the next card shows, on the second save', async ({
  context,
  extensionId,
}) => {
  const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
  const save = page.locator('[data-tour-anchor="save"]').getByRole('button', {
    name: 'Save all open windows as a session',
    exact: true,
  });
  await save.click();
  await expect(cardAt(page, 2)).toBeVisible();
  const runSession = async () => {
    const run = await storedRun(page);
    return typeof run === 'object' && run !== null
      ? Reflect.get(run, 'sessionId')
      : null;
  };
  const first = await runSession();
  await cardButton(page, 'Back').click();
  await expect(cardAt(page, 1)).toContainText('Saved.');
  await save.click();
  await expect(cardAt(page, 2)).toBeVisible();
  await expect.poll(async () => (await storedTitles(page)).length).toBe(2);
  const second = await runSession();
  if (typeof second !== 'string') throw new Error('the run has no session');
  expect(second).not.toBe(first);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          JSON.parse(localStorage.getItem('tabContainerData') ?? '{}')
            .selectedTabGroupId
      )
    )
    .toBe(second);
  // And the tour goes on.
  await nextTo(page, 3);
});
