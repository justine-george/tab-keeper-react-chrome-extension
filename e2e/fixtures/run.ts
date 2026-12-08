import type { BrowserContext, Locator, Page } from '@playwright/test';

import { expect } from './extension';
import {
  FULL,
  FULL_VIEW_PATH,
  POPUP,
  openPage,
  storedSettings,
  twoFrames,
} from './onboarding';
import { localeStrings } from './locales';
import { isValidTabMasterContainer } from '../../src/utils/functions/local';
import type { TabMasterContainer } from '../../src/redux/slices/tabContainerDataStateSlice';
import {
  newRun,
  type RunStep,
  type RunView,
} from '../../src/utils/functions/firstRun';
import { seedSettings } from './seed';

// The run's e2e helpers.

export async function storedTitles(page: Page): Promise<string[]> {
  const parsed: unknown = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('tabContainerData') ?? 'null')
  );
  return isValidTabMasterContainer(parsed)
    ? parsed.tabGroups.map((g) => g.title)
    : [];
}

export interface RunViewCase {
  name: string;
  path: string;
  viewport: { width: number; height: number };
  view: RunView;
  total: number;
}
export const POPUP_RUN: RunViewCase = {
  name: 'popup',
  path: 'index.html',
  viewport: POPUP,
  view: 'popup',
  total: 8,
};
export const FULL_RUN: RunViewCase = {
  name: 'full view',
  path: FULL_VIEW_PATH,
  viewport: FULL,
  view: 'full',
  total: 10,
};
export const RUN_VIEWS: readonly RunViewCase[] = [POPUP_RUN, FULL_RUN];

export const card = (page: Page) =>
  page.locator('[data-coach-mark]:not([aria-hidden])');
export const cardAt = (page: Page, step: number) =>
  page.locator(
    `[data-coach-mark][data-coach-step="${step}"]:not([aria-hidden])`
  );
export const cardButton = (page: Page, name: string) =>
  card(page).getByRole('button', { name, exact: true });
export const cardSide = (page: Page) =>
  card(page).getAttribute('data-coach-side');

// KAN-623. The card a run from the popup opens the full view on, before step 1.
export const compactViewCard = (page: Page) =>
  page.locator(
    '[data-coach-mark][data-coach-kind="compactView"]:not([aria-hidden])'
  );

export async function pastCompactViewCard(page: Page): Promise<void> {
  await expect(compactViewCard(page)).toBeVisible();
  await cardButton(page, 'Next').click();
  await expect(cardAt(page, 1)).toBeVisible();
}
export const hello = (page: Page) => page.locator('dialog[data-run-hello]');
// A full-view run recorded at Hello, as a fresh profile's first full-view open leaves it.
export const FULL_AT_HELLO = {
  view: 'full',
  step: 0,
  sessionId: null,
  hello: 'welcome',
  welcomeShows: null,
  ended: null,
};
export const runCheck = (page: Page, outcome: string) =>
  expect(page.locator('html')).toHaveAttribute('data-run-check', outcome);

export async function storedRun(page: Page): Promise<unknown> {
  return (await storedSettings(page)).firstRun ?? null;
}

// Settings → Tour & setup → Show me around, in whichever view this page is, in the language on screen.
export async function startRunFromHelp(
  page: Page,
  say: (key: string) => string = (key) => key
): Promise<void> {
  await page
    .getByRole('button', { name: say('Settings'), exact: true })
    .click();
  await page
    .getByRole('button', { name: say('Tour & setup'), exact: true })
    .click();
  await page
    .locator('[data-help]')
    .getByRole('button', { name: say('Show me around'), exact: true })
    .click();
}

// A run from Help, on its first card.
export async function openRunFromHelp(
  context: BrowserContext,
  extensionId: string,
  view: RunViewCase
): Promise<Page> {
  const page = await openPage(context, extensionId, view.path, view.viewport);
  await startRunFromHelp(page);
  await expect(cardAt(page, 1)).toBeVisible();
  return page;
}

export async function nextTo(page: Page, step: number): Promise<void> {
  await cardButton(page, 'Next').click();
  await expect(cardAt(page, step)).toBeVisible();
}

// Past the drag step untried: its button reads Skip until a drag ticks.
export async function skipTo(page: Page, step: number): Promise<void> {
  await cardButton(page, 'Skip').click();
  await expect(cardAt(page, step)).toBeVisible();
}

// Until the card has landed at `step` (KAN-558). It shows the step at once, but is
// placed for it in the next frame, committed in the task after that frame (React's
// scheduler posts a message), and then glides there.
export async function landedAt(page: Page, step: number): Promise<void> {
  await expect(cardAt(page, step)).toBeVisible();
  await placed(page);
}

// Until the card stands where the page's next placement read puts it: read in the next
// frame, committed in the task after it, then any glide done. KAN-1056: a resize too.
export async function placed(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise((resolve) => requestAnimationFrame(resolve));
    await new Promise((resolve) => {
      const channel = new MessageChannel();
      channel.port1.onmessage = resolve;
      channel.port2.postMessage(null);
    });
  });
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector('[data-coach-mark]')?.getAnimations().length ??
          -1
      )
    )
    .toBe(0);
}

// From the full-view run's first card to its last, with an example as its session.
export async function walkFullRunToLastStep(page: Page): Promise<void> {
  for (let step = 2; step <= 3; step++) await nextTo(page, step);
  await cardButton(page, 'Use an example').click();
  for (let step = 5; step <= 9; step++) await nextTo(page, step);
  await skipTo(page, 10);
}

// KAN-499. The note after the run: a card with no step and no run kind, at Settings.
export const replayNote = (page: Page) =>
  page.locator(
    '[data-coach-mark]:not([data-coach-step]):not([data-coach-kind]):not([aria-hidden])'
  );

// KAN-1075. Where a Help tour ends: Settings › Tour & setup, with no note. In the full view
// a setup never done comes first, as a replay (KAN-879); Skip setup leaves it for the same place.
export async function backOnTourAndSetup(page: Page): Promise<void> {
  const help = page.locator('[data-help]');
  const setup = page.getByRole('dialog', {
    name: 'Make Tab Keeper yours',
    exact: true,
  });
  await expect(help.or(setup)).toBeVisible();
  await expect(replayNote(page)).toHaveCount(0);
  if (await setup.isVisible()) {
    await setup
      .getByRole('button', { name: 'Skip setup', exact: true })
      .last()
      .click();
  }
  await expect(help).toBeVisible();
  await expect(replayNote(page)).toHaveCount(0);
}

// Settings' Go back, to the sessions.
export async function leaveSettings(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Go back', exact: true }).click();
  await expect(page.locator('[data-help]')).toHaveCount(0);
}

// A first run, not Help's replay, resumed at `step`: its end still shows the note (KAN-499).
export async function openFirstRunAt(
  context: BrowserContext,
  extensionId: string,
  view: RunViewCase,
  step: RunStep = 1,
  settings: Record<string, unknown> = {}
): Promise<Page> {
  await seedSettings(context, {
    firstRun: newRun(view.view, step),
    ...settings,
  });
  const page = await openPage(context, extensionId, view.path, view.viewport);
  await expect(cardAt(page, step)).toBeVisible();
  return page;
}

// KAN-879. The onboarding's last card, after setup or the popup tour's note.
export const endingCard = (page: Page) =>
  page.locator(
    '[data-coach-mark][data-coach-kind="ending"]:not([aria-hidden])'
  );

// The note after a skip or the last card; Got it closes it, and setup follows a finished full-view run.
export async function closeReplayNote(
  page: Page,
  gotIt = 'Got it'
): Promise<void> {
  await expect(replayNote(page)).toBeVisible();
  await replayNote(page)
    .getByRole('button', { name: gotIt, exact: true })
    .click();
  await expect(replayNote(page)).toHaveCount(0);
}

// A full-view run from its first card to Not now at its end, then the note, which goes on to setup.
export async function finishFullRun(page: Page): Promise<void> {
  await expect(cardAt(page, 1)).toBeVisible();
  await walkFullRunToLastStep(page);
  await cardButton(page, 'Not now').click();
  await closeReplayNote(page);
}

// KAN-830. After a started popup tour: Currently open, Find & fit, Two views, Not now, then the note.
export async function finishShortFullRun(page: Page): Promise<void> {
  await expect(cardAt(page, 1)).toBeVisible();
  await nextTo(page, 2);
  await nextTo(page, 10);
  await cardButton(page, 'Not now').click();
  await closeReplayNote(page);
}

// openRunFromHelp in another language: every name is read from the locale on screen.
export async function openRunFromHelpIn(
  context: BrowserContext,
  extensionId: string,
  view: RunViewCase,
  lang: string
): Promise<Page> {
  const say = (key: string) => localeStrings(lang)[key] ?? key;
  const page = await context.newPage();
  await page.setViewportSize(view.viewport);
  await page.goto(`chrome-extension://${extensionId}/${view.path}`);
  // Not the English "Sort sessions" label openPage waits for.
  await page.locator('[data-pane="sessions"]').waitFor();
  await startRunFromHelp(page, say);
  await expect(cardAt(page, 1)).toBeVisible();
  return page;
}

// What a pointer at (x, y) lands on first: the dim, the still box, or the element's own markup.
export const hitAt = (page: Page, x: number, y: number) =>
  page.evaluate(
    ([x, y]) => {
      const top = document.elementFromPoint(x, y);
      if (top === null) return 'nothing';
      if (top.hasAttribute('data-coach-dim')) return 'dim';
      if (top.hasAttribute('data-coach-still')) return 'still';
      return top.outerHTML.slice(0, 120);
    },
    [x, y]
  );

export async function centreOf(locator: Locator): Promise<[number, number]> {
  const box = await locator.boundingBox();
  if (box === null) throw new Error('not drawn');
  return [box.x + box.width / 2, box.y + box.height / 2];
}

// Written only while nothing is stored, in the top frame: a reload keeps what the page wrote.
export async function seedSessionsIfAbsent(
  context: BrowserContext,
  container: TabMasterContainer
): Promise<void> {
  await context.addInitScript((value: string) => {
    if (window.top !== window) return;
    try {
      if (localStorage.getItem('tabContainerData') === null) {
        localStorage.setItem('tabContainerData', value);
      }
    } catch {
      // Storage blocked; the specs' own assertions say so more clearly.
    }
  }, JSON.stringify(container));
}

// A persona's settings as given, nothing merged: use with test.use({ freshProfile: true }).
export async function seedRawSettingsIfAbsent(
  context: BrowserContext,
  settings: Record<string, unknown>
): Promise<void> {
  await context.addInitScript((value: string) => {
    if (window.top !== window) return;
    try {
      if (localStorage.getItem('settingsData') === null) {
        localStorage.setItem('settingsData', value);
      }
    } catch {
      // Storage blocked; the specs' own assertions say so more clearly.
    }
  }, JSON.stringify(settings));
}

// What the observer names: the run's card, its Hello, and the cloud dialog (a new install's welcome), setup and pin guide it must win over.
const RUN_PARTS = {
  card: '[data-coach-mark]:not([aria-hidden])',
  compactView: '[data-coach-kind="compactView"]:not([aria-hidden])',
  hello: 'dialog[data-run-hello]',
  cloudConsent: 'dialog[open][aria-labelledby~="cloud-consent-title"]',
  setup: 'dialog[open][aria-labelledby="setup-title"]',
  pinGuide: 'dialog[open]:has([data-pin-why])',
};

// Installed before any page loads, so a part drawn for one frame at mount is still seen.
export async function watchRunDrawn(context: BrowserContext): Promise<void> {
  await context.addInitScript((parts: Record<string, string>) => {
    if (window.top !== window) return;
    const drawn = new Set<string>();
    Object.defineProperty(window, '__runDrawn', { value: drawn });
    new MutationObserver(() => {
      for (const [name, selector] of Object.entries(parts)) {
        if (document.querySelector(selector) !== null) drawn.add(name);
      }
    }).observe(document, { subtree: true, childList: true, attributes: true });
  }, RUN_PARTS);
}

// Read after the caller's barrier and two frames.
export async function runDrawn(page: Page): Promise<string[]> {
  await twoFrames(page);
  return page.evaluate(() => {
    const drawn: unknown = Reflect.get(window, '__runDrawn');
    return drawn instanceof Set ? [...drawn].map(String).sort() : [];
  });
}
