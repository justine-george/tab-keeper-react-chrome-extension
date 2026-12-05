import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { seedSettings } from './fixtures/seed';
import { setPin, stubToolbarPin } from './fixtures/toolbarPin';
import { FULL, openPage, storedSettings } from './fixtures/onboarding';
import {
  FULL_RUN,
  POPUP_RUN,
  cardAt,
  cardButton,
  nextTo,
  openFirstRunAt,
  openRunFromHelp,
  replayNote,
  walkFullRunToLastStep,
} from './fixtures/run';

// KAN-1075. Run setup again and Show me around, started from Help, end back on Settings › Tour & setup.

const SETUP_TOAST =
  "Setup's done. Your theme, language and sync choices are all in Settings.";
const KEPT_TOAST = 'Setup closed. Your changes are kept.';
const TOUR_TOAST =
  "That's the tour. Every shortcut and gesture is in Shortcuts & gestures.";

const setup = (page: Page) =>
  page.getByRole('dialog', { name: 'Make Tab Keeper yours', exact: true });
const guide = (page: Page) =>
  page.getByRole('dialog', {
    name: 'Pin Tab Keeper to your toolbar',
    exact: true,
  });
const toasts = (page: Page) =>
  page.locator('[role="status"] [data-toast]:not([aria-hidden="true"])');
const help = (page: Page) => page.locator('[data-help]');

// On Tour & setup with nothing over it, and these toasts showing.
async function expectBackOnTourAndSetup(
  page: Page,
  shown: string[]
): Promise<void> {
  await expect(help(page)).toBeVisible();
  await expect(
    help(page).getByRole('button', { name: 'Show me around', exact: true })
  ).toBeVisible();
  await expect(setup(page)).toHaveCount(0);
  await expect(guide(page)).toHaveCount(0);
  await expect(replayNote(page)).toHaveCount(0);
  if (shown.length === 0) {
    // Any toast would have shown by now: the page is already there.
    await page.waitForTimeout(500);
    await expect(toasts(page)).toHaveCount(0);
    return;
  }
  await expect(toasts(page)).toHaveText(shown);
}

// Setup's five Nexts to its last step, then Done (as onboarding-ending.spec does).
async function pressDone(page: Page): Promise<void> {
  for (let n = 0; n < 5; n++)
    await setup(page)
      .getByRole('button', { name: 'Next', exact: true })
      .click();
  await setup(page).getByRole('button', { name: 'Done', exact: true }).click();
}

async function runSetupAgain(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Tour & setup', exact: true }).click();
  await help(page)
    .getByRole('button', { name: 'Run setup again', exact: true })
    .click();
  await expect(setup(page)).toBeVisible();
}

test.describe('Run setup again', () => {
  test('Done lands on Tour & setup, with the setup toast', async ({
    context,
    extensionId,
  }) => {
    // Unpinned (after the open, whose own pin guide would cover the page) and never dismissed: no pin guide follows a replay all the same.
    await stubToolbarPin(context, { pinned: true });
    await seedSettings(context, { isPinGuideDismissed: false });
    const page = await openPage(context, extensionId, FULL_RUN.path, FULL);
    await setPin(page, false);
    await runSetupAgain(page);
    await pressDone(page);
    await expectBackOnTourAndSetup(page, [SETUP_TOAST]);
  });

  for (const way of ['Skip setup', 'Esc'] as const) {
    for (const picks of [false, true]) {
      // Each pick applies at once, so a skip after one keeps it, and says so.
      test(`${way} ${picks ? 'after a theme pick lands with the kept toast' : 'with nothing picked lands with no toast'}`, async ({
        context,
        extensionId,
      }) => {
        await stubToolbarPin(context, { pinned: true });
        const page = await openPage(context, extensionId, FULL_RUN.path, FULL);
        await runSetupAgain(page);
        if (picks) {
          await setup(page)
            .getByRole('button', { name: 'Graphite', exact: true })
            .click();
          // The pick lands inside a view transition's callback, a frame after the click.
          await expect
            .poll(async () => (await storedSettings(page)).theme)
            .toBe('Darkenheimer');
        }
        if (way === 'Esc') await page.keyboard.press('Escape');
        else
          await setup(page)
            .getByRole('button', { name: 'Skip setup', exact: true })
            .last()
            .click();
        await expectBackOnTourAndSetup(page, picks ? [KEPT_TOAST] : []);
      });
    }
  }
});

test.describe('Show me around', () => {
  for (const last of ['Not now', 'Pin this tab'] as const) {
    test(`full view, ${last} on the last card: Tour & setup, the tour toast, no note`, async ({
      context,
      extensionId,
    }) => {
      await stubToolbarPin(context, { pinned: true });
      await seedSettings(context, {
        setupState: 'done',
        isPinGuideDismissed: false,
      });
      const page = await openRunFromHelp(context, extensionId, FULL_RUN);
      await setPin(page, false);
      await walkFullRunToLastStep(page);
      await cardButton(page, last).click();
      await expectBackOnTourAndSetup(page, [TOUR_TOAST]);
    });
  }

  test('popup, Done on the last card: Tour & setup, the tour toast, no note', async ({
    context,
    extensionId,
  }) => {
    const page = await openRunFromHelp(context, extensionId, POPUP_RUN);
    await cardButton(page, 'Use an example').click();
    await expect(cardAt(page, 2)).toBeVisible();
    for (let step = 3; step <= 8; step++) await nextTo(page, step);
    await cardButton(page, 'Done').click();
    await expectBackOnTourAndSetup(page, [TOUR_TOAST]);
  });

  test('full view, Skip tutorial mid-way: Tour & setup, no note, no toast', async ({
    context,
    extensionId,
  }) => {
    await seedSettings(context, { setupState: 'done' });
    const page = await openRunFromHelp(context, extensionId, FULL_RUN);
    await nextTo(page, 2);
    await cardButton(page, 'Skip tutorial').click();
    await expectBackOnTourAndSetup(page, []);
  });

  test('full view, setup never done: setup follows with no note, and its Done lands with the setup toast', async ({
    context,
    extensionId,
  }) => {
    await stubToolbarPin(context, { pinned: true });
    await seedSettings(context, { isPinGuideDismissed: false });
    const page = await openRunFromHelp(context, extensionId, FULL_RUN);
    await setPin(page, false);
    await walkFullRunToLastStep(page);
    await cardButton(page, 'Not now').click();
    await expect(setup(page)).toBeVisible();
    await expect(replayNote(page)).toHaveCount(0);
    await pressDone(page);
    await expectBackOnTourAndSetup(page, [SETUP_TOAST]);
  });
});

// The note stays where it is news: after a first run.
test.describe('a first run, unchanged', () => {
  test('full view, Skip tutorial: the note, at home', async ({
    context,
    extensionId,
  }) => {
    const page = await openFirstRunAt(context, extensionId, FULL_RUN, 2);
    await cardButton(page, 'Skip tutorial').click();
    await expect(replayNote(page)).toBeVisible();
    await expect(help(page)).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
  });

  test('popup, Done on the last card: the note, at home', async ({
    context,
    extensionId,
  }) => {
    const page = await openFirstRunAt(context, extensionId, POPUP_RUN, 8);
    await cardButton(page, 'Done').click();
    await expect(replayNote(page)).toBeVisible();
    await expect(help(page)).toHaveCount(0);
    await expect(toasts(page)).toHaveCount(0);
  });
});
