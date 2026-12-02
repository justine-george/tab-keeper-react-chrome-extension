import { test, expect } from './fixtures/extension';
import {
  FULL,
  FULL_VIEW_PATH,
  THEMES,
  openFullView,
  openPopup,
  pageGround,
  storedSettings,
  twoFrames,
  waitForFullView,
} from './fixtures/onboarding';
import { buildContainer, buildSession, seedSettings } from './fixtures/seed';
import { escapesPrevented, watchEscapes } from './fixtures/escapeProbe';
import { expectReadable } from './fixtures/textContrast';
import {
  cardAt,
  compactViewCard,
  hello,
  pastCompactViewCard,
  replayNote,
  runCheck,
  runDrawn,
  seedRawSettingsIfAbsent,
  seedSessionsIfAbsent,
  storedRun,
  watchRunDrawn,
} from './fixtures/run';

// §5 on the real build: a new install's welcome, whose Get started opens the
// full view (KAN-623).

test.use({ freshProfile: true });

const welcome = (page: import('@playwright/test').Page) =>
  page.getByRole('dialog', {
    name: 'Tab Keeper Manage tabs now. Keep them for later.',
    exact: true,
  });
const queueDone = (page: import('@playwright/test').Page) =>
  expect(page.locator('html')).toHaveAttribute('data-first-open', /.+/);

test('the welcome: hero, one line, the hint, Show me here and Get started (never Not now); the run recorded at the welcome', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  // The drawing is hidden from assistive tech; only Play again is not (KAN-464).
  await expect(
    welcome(page).locator('[data-hero-frame] > [aria-hidden="true"]')
  ).toHaveCount(1);
  await expect(welcome(page)).toContainText(
    'Get started opens the full view in a new tab.'
  );
  await expect(
    welcome(page).getByRole('button', { name: 'Show me here', exact: true })
  ).toBeVisible();
  await expect(
    welcome(page).getByText(
      'Save every window in one click, and open it again any time.',
      { exact: true }
    )
  ).toBeVisible();
  await expect(
    welcome(page).getByRole('button', { name: 'Get started', exact: true })
  ).toBeVisible();
  await expect(
    welcome(page).getByRole('button', { name: 'Not now', exact: true })
  ).toHaveCount(0);
  await expect
    .poll(() => storedRun(page))
    .toEqual({
      view: 'popup',
      step: 0,
      sessionId: null,
      hello: 'welcome',
      helloIn: 'popup',
      welcomeShows: 1,
      ended: null,
      onlyFullViewSteps: false,
      isReplay: false,
      isSessionNameTyped: false,
    });
  expect(await storedSettings(page)).toMatchObject({
    cloudConsent: 'declined',
    setupState: 'pending',
  });
});

test('Show me here: the popup run starts at its save card', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  await welcome(page)
    .getByRole('button', { name: 'Show me here', exact: true })
    .click();
  await expect(cardAt(page, 1)).toBeVisible();
});

test('Esc is Show me here: the popup tour at its first step, never a skip, and the popup keeps the key (KAN-516, KAN-426)', async ({
  context,
  extensionId,
}) => {
  await watchEscapes(context);
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(welcome(page)).toHaveCount(0);
  await expect(cardAt(page, 1)).toBeVisible();
  await expect(replayNote(page)).toHaveCount(0);
  expect(await storedRun(page)).toMatchObject({ view: 'popup', ended: null });
  expect(await escapesPrevented(page)).toEqual([true]);
});

// The race it once lost is cloudConsent.test's lock-then-record order; repeats belong to --repeat-each.
test('Get started opens the full view on the compact-view card, then step 1, never Hello (Review Focus 1, KAN-623)', async ({
  context,
  extensionId,
}) => {
  await watchRunDrawn(context);
  const page = await openPopup(context, extensionId);
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  const full = await waitForFullView(context);
  await runCheck(full, 'resumed');
  await expect(compactViewCard(full)).toBeVisible();
  expect(await storedRun(full)).toMatchObject({
    view: 'full',
    step: 0,
    helloIn: 'popup',
    ended: null,
  });
  await pastCompactViewCard(full);
  await queueDone(full);
  // The CONTROL that Hello is drawn is first-run-open's 'a fresh profile whose first open is the full view gets Hello'.
  expect(await runDrawn(full)).toEqual(['card', 'compactView']);
  expect(await storedRun(full)).toMatchObject({
    view: 'full',
    step: 1,
    ended: null,
  });
});

test('Q7: closed unanswered, it shows again up to five times; the sixth open ends it and the popup is plain; the first full-view visit starts at step 1', async ({
  context,
  extensionId,
}) => {
  await watchRunDrawn(context);
  const first = await openPopup(context, extensionId);
  await expect(welcome(first)).toBeVisible();
  // CONTROL for the sixth open: the same observer saw this one's welcome.
  expect(await runDrawn(first)).toEqual(['cloudConsent']);
  await first.close();
  for (let shows = 2; shows <= 5; shows++) {
    const again = await openPopup(context, extensionId);
    await runCheck(again, 'reshown');
    await expect(welcome(again)).toBeVisible();
    expect(await storedRun(again)).toMatchObject({
      step: 0,
      welcomeShows: shows,
    });
    await again.close();
  }
  const sixth = await openPopup(context, extensionId);
  await runCheck(sixth, 'unanswered');
  await queueDone(sixth);
  expect(await runDrawn(sixth)).toEqual([]);
  expect(await storedRun(sixth)).toMatchObject({
    welcomeShows: 5,
    ended: 'unanswered',
  });
  expect(await storedSettings(sixth)).toMatchObject({
    cloudConsent: 'declined',
    isFullViewCalloutSeen: true,
  });
  // The welcome was seen, so no Hello; the CONTROL that Hello is drawn is first-run-open's 'a fresh profile whose first open is the full view gets Hello'.
  const full = await openFullView(context, extensionId);
  await runCheck(full, 'started');
  await expect(cardAt(full, 1)).toBeVisible();
  await queueDone(full);
  expect(await runDrawn(full)).toEqual(['card']);
});

for (const [theme, palette] of THEMES) {
  test(`${theme}: the welcome reads at 4.5:1`, async ({
    context,
    extensionId,
  }) => {
    await seedSettings(context, { cloudConsent: '', theme });
    const page = await openPopup(context, extensionId);
    expect(await pageGround(page)).toBe(palette.PRIMARY_COLOR);
    await expectReadable(welcome(page), `${theme} Welcome`);
  });
}

interface Recorded {
  target: string;
  duration: number;
  delay: number;
  iterations: number;
}
const isRecorded = (value: unknown): value is Recorded =>
  typeof value === 'object' &&
  value !== null &&
  'target' in value &&
  typeof value.target === 'string' &&
  'duration' in value &&
  typeof value.duration === 'number' &&
  'delay' in value &&
  typeof value.delay === 'number' &&
  'iterations' in value &&
  typeof value.iterations === 'number';

// Records every animation started in this page from document start: its target and timing.
async function watchAnimations(
  context: import('@playwright/test').BrowserContext
) {
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const seen: {
      target: string;
      duration: number;
      delay: number;
      iterations: number;
    }[] = [];
    Object.defineProperty(globalThis, '__animations', { value: seen });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, keyframes, options) {
      const timing =
        typeof options === 'number' ? { duration: options } : (options ?? {});
      // The floppy beside the name is Get started's; the hero draws a floppy too, which must stay still.
      const markPart = this.getAttribute('data-mark-part');
      const markIn =
        this.closest('#cloud-consent-brand, #run-hello-brand') !== null
          ? 'title'
          : this.closest('[data-hero-frame]') !== null
            ? 'hero'
            : 'other';
      seen.push({
        target:
          this.getAttribute('data-hero-part') ??
          (markPart !== null
            ? `${markIn}-mark-${markPart}`
            : this.hasAttribute('data-run-hello')
              ? 'hello'
              : this.tagName.toLowerCase()),
        duration: Number(timing.duration ?? 0),
        delay: Number(timing.delay ?? 0),
        iterations: Number(timing.iterations ?? 1),
      });
      return animate.call(this, keyframes, options);
    };
  });
}
const animationsIn = async (page: import('@playwright/test').Page) => {
  const seen = await page.evaluate((): unknown =>
    Reflect.get(globalThis, '__animations')
  );
  return Array.isArray(seen) ? seen.filter(isRecorded) : [];
};
// Every animation on the hero's parts, as its play state.
const heroPlayStates = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(
        (a) =>
          a.effect instanceof KeyframeEffect &&
          a.effect.target?.closest('[data-hero-frame]') != null
      )
      .map((a) => a.playState)
  );

// Each tab's offset from the window, in the drawing's own px (its fit undone), where the end frame draws it.
const tabsHome = (dialog: import('@playwright/test').Locator) =>
  dialog.evaluate((el) => {
    const drawing = el.querySelector<HTMLElement>('[data-hero-drawing]');
    const window = el
      .querySelector('[data-hero-part="window"]')
      ?.getBoundingClientRect();
    if (drawing === null || window === undefined)
      throw new Error('no drawing or window');
    const scale = drawing.getBoundingClientRect().width / drawing.offsetWidth;
    return [...el.querySelectorAll('[data-hero-part="tab"]')].map((tab) => {
      const r = tab.getBoundingClientRect();
      return [(r.left - window.left) / scale, (r.top - window.top) / scale];
    });
  });
// KAN-1053. Each tab back in the window's strip: 8px in and 3px down, one every 64px.
const HOME = [
  [8, 3],
  [72, 3],
  [136, 3],
];

const expectHome = (home: number[][]) =>
  home.forEach(([x, y], i) => {
    expect(Math.abs(x - HOME[i][0])).toBeLessThan(0.5);
    expect(Math.abs(y - HOME[i][1])).toBeLessThan(0.5);
  });

// KAN-1053. B2's beats: Save's flash, three tabs out and back, two rows making room, the new row, the window
// closing and coming back, and Open's flash.
const LOOP_PARTS = [
  'row',
  'row-new',
  'row-new-flash',
  'save-flash',
  'tab',
  'window',
];

test('the loop plays its beats once, all done by 3.4s', async ({
  context,
  extensionId,
}) => {
  await watchAnimations(context);
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  const loop = (await animationsIn(page)).filter(
    (a) => a.target !== 'button' && a.target !== 'dialog'
  );
  expect([...new Set(loop.map((a) => a.target))].sort()).toEqual(LOOP_PARTS);
  expect(loop.length).toBe(13);
  expect(
    Math.max(...loop.map((a) => a.delay + a.duration))
  ).toBeLessThanOrEqual(3400);
  expect(loop.every((a) => a.iterations === 1)).toBe(true);
  // CONTROL: it is playing now, so "finished" below is not the page never having animated.
  expect(await heroPlayStates(page)).toContain('running');
  // Finished fill-forwards animations stay listed, so "nothing loops forever" is every one finished.
  await expect
    .poll(
      () =>
        page.evaluate(() =>
          document.getAnimations().every((a) => a.playState === 'finished')
        ),
      { timeout: 5000 }
    )
    .toBe(true);
  expectHome(await tabsHome(welcome(page)));
});

test('Get started: the loop ends at once, the title’s shutter slides and the exit plays, and the full view opens on the compact-view card', async ({
  context,
  extensionId,
}) => {
  await watchAnimations(context);
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  // Click inside the page so the states are read in the same task as the press.
  const states = await page.evaluate(() => {
    const hero = () =>
      document
        .getAnimations()
        .filter(
          (a) =>
            a.effect instanceof KeyframeEffect &&
            a.effect.target?.closest('[data-hero-frame]') != null
        )
        .map((a) => a.playState);
    const before = hero();
    const button = [...document.querySelectorAll('dialog button')].find(
      // Its ⤢ is a hidden glyph, so the text ends with the label (KAN-623).
      (b) => b.textContent?.endsWith('Get started') === true
    );
    if (!(button instanceof HTMLElement)) throw new Error('no Get started');
    button.click();
    return { before, after: hero() };
  });
  expect(states.before).toContain('running');
  // The dips have no fill, so finishing them drops them from the list.
  expect(states.after.length).toBeGreaterThan(0);
  expect(states.after.every((s) => s === 'finished')).toBe(true);
  await expect
    .poll(async () => {
      const seen = await animationsIn(page);
      return [
        seen.some(
          (a) => a.target === 'title-mark-shutter' && a.duration === 250
        ),
        seen.some((a) => a.target === 'dialog' && a.duration === 150),
      ];
    })
    .toEqual([true, true]);
  // The hero's own floppy stays still: the beat is the title's.
  expect(
    (await animationsIn(page)).filter((a) => a.target.startsWith('hero-mark'))
  ).toEqual([]);
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
});

test('Esc during the beat completes Get started (R12)', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  await page.keyboard.press('Escape');
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
});

test('reduced motion: a still hero at its end, nothing animates, and Get started goes straight on', async ({
  context,
  extensionId,
}) => {
  await watchAnimations(context);
  // Emulated before the app mounts: the hero's frame is decided once, at mount.
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 790, height: 550 });
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await expect(welcome(page).locator('[data-hero-frame="end"]')).toBeVisible();
  // The story's end: the window back with its tabs in the strip, the new row first in the list.
  expectHome(await tabsHome(welcome(page)));
  const end = await welcome(page).evaluate((el) => {
    const part = (name: string) =>
      [...el.querySelectorAll(`[data-hero-part="${name}"]`)].map((p) => ({
        opacity: getComputedStyle(p).opacity,
        top: p.getBoundingClientRect().top,
      }));
    const [window] = part('window');
    const [newRow] = part('row-new');
    if (window === undefined || newRow === undefined)
      throw new Error('no window or new row');
    return { window, newRow, rows: part('row') };
  });
  expect(end.window.opacity).toBe('1');
  expect(end.newRow.opacity).toBe('1');
  // The saved rows a row and two below the new one: they made room.
  expect(end.rows).toHaveLength(2);
  end.rows.forEach((row, i) =>
    expect(row.top - end.newRow.top).toBeCloseTo(30 * (i + 1), 1)
  );
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
  expect(await animationsIn(page)).toEqual([]);
});

test('Hello enters from 0.97 in 220ms; reduced motion shows it at once', async ({
  context,
  extensionId,
}) => {
  await watchAnimations(context);
  const full = await context.newPage();
  await full.emulateMedia({ reducedMotion: 'reduce' });
  await full.setViewportSize(FULL);
  await full.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
  await expect(hello(full)).toBeVisible();
  expect(await animationsIn(full)).toEqual([]);
  // CONTROL: the same page, reloaded without reduced motion, records Hello's entrance.
  await full.emulateMedia({ reducedMotion: 'no-preference' });
  await full.reload();
  await expect(hello(full)).toBeVisible();
  await expect
    .poll(async () =>
      (await animationsIn(full)).some(
        (a) => a.target === 'hello' && a.duration === 220
      )
    )
    .toBe(true);
});

// Every Web Audio source started in this page from document start, by the time it is scheduled for.
async function watchSounds(context: import('@playwright/test').BrowserContext) {
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const starts: number[] = [];
    Object.defineProperty(window, '__soundStarts', { value: starts });
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (
      when?: number,
      offset?: number,
      duration?: number
    ) {
      starts.push(when ?? 0);
      start.call(this, when, offset, duration);
    };
  });
}
// Read after the caller's barrier and two frames.
const soundStarts = async (page: import('@playwright/test').Page) => {
  await twoFrames(page);
  const starts = await page.evaluate((): unknown =>
    Reflect.get(window, '__soundStarts')
  );
  return Array.isArray(starts) ? starts.map(Number) : [];
};
// One shutter click: two ticks, the second 35ms after the first.
const expectOneClick = (starts: number[]) => {
  expect(starts).toHaveLength(2);
  expect(starts[1] - starts[0]).toBeCloseTo(0.035, 6);
};

test('the welcome opens with no sound; Get started plays the shutter click once', async ({
  context,
  extensionId,
}) => {
  await watchSounds(context);
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  await queueDone(page);
  expect(await soundStarts(page)).toEqual([]);
  // CONTROL: the same observer, on the same page, hears Get started's click.
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
  expectOneClick(await soundStarts(page));
});

// KAN-626. An upgrader: sessions kept, sync answered on 1.9, no 2.0 welcome yet.
async function seedUpgrader(
  context: import('@playwright/test').BrowserContext
) {
  await seedRawSettingsIfAbsent(context, {
    cloudConsent: 'granted',
    isAutoSync: false,
    isPinGuideDismissed: true,
    isFullViewCalloutSeen: true,
  });
  await seedSessionsIfAbsent(
    context,
    buildContainer([buildSession({ tabGroupId: 'kept', title: 'Kept' })])
  );
}

test('KAN-626: the popup’s What’s new opens with no sound; Start plays the shutter click once', async ({
  context,
  extensionId,
}) => {
  await watchSounds(context);
  await seedUpgrader(context);
  const page = await openPopup(context, extensionId);
  await expect(hello(page)).toHaveAccessibleName(
    "Tab Keeper What's new in 2.0"
  );
  await queueDone(page);
  expect(await soundStarts(page)).toEqual([]);
  await hello(page).getByRole('button', { name: 'Start', exact: true }).click();
  const full = await waitForFullView(context);
  await expect(compactViewCard(full)).toBeVisible();
  expectOneClick(await soundStarts(page));
});

test('KAN-626: the full view’s own What’s new Start opens no tab, and stays quiet', async ({
  context,
  extensionId,
}) => {
  await watchSounds(context);
  await seedUpgrader(context);
  const full = await openFullView(context, extensionId);
  await expect(hello(full)).toHaveAccessibleName(
    "Tab Keeper What's new in 2.0"
  );
  await hello(full).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(cardAt(full, 1)).toBeVisible();
  expect(await soundStarts(full)).toEqual([]);
});

// KAN-513. The click as the shutter shuts, then a 400ms hold before the welcome leaves, in real time.
test('Get started: the click comes as the title’s shutter shuts, and the welcome leaves about 400ms later', async ({
  context,
  extensionId,
}) => {
  await context.addInitScript(() => {
    if (window.top !== window) return;
    const log: {
      what: string;
      at: number;
      duration?: number;
      slide?: string;
    }[] = [];
    Object.defineProperty(window, '__beat', { value: log });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (keyframes, options) {
      const duration =
        typeof options === 'number' ? options : Number(options?.duration);
      // The floppy beside the welcome's name, never the hero's own.
      const what = this.matches(
        '#cloud-consent-brand [data-mark-part="shutter"]'
      )
        ? 'shutter'
        : this.tagName === 'DIALOG'
          ? 'dialog'
          : 'other';
      const slide = Array.isArray(keyframes)
        ? String(keyframes[1]?.transform ?? '')
        : '';
      log.push({ what, at: performance.now(), duration, slide });
      return animate.call(this, keyframes, options);
    };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (when, offset, duration) {
      log.push({ what: 'click', at: performance.now() });
      start.call(this, when, offset, duration);
    };
  });
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  await waitForFullView(context);
  const log = (await page.evaluate((): unknown =>
    Reflect.get(window, '__beat')
  )) as {
    what: string;
    at: number;
    duration?: number;
    slide?: string;
  }[];
  const shutter = log.find((e) => e.what === 'shutter' && e.duration === 250);
  const click = log.find((e) => e.what === 'click');
  const hold = log.find((e) => e.what === 'dialog' && e.duration === 400);
  const leave = log.find((e) => e.what === 'dialog' && e.duration === 150);
  // PREMISE: every step of the beat was seen.
  expect([shutter, click, hold, leave].every(Boolean)).toBe(true);
  if (!shutter || !click || !hold || !leave) throw new Error('a step unseen');
  // The title mark's shutter slides its full 16 units, in the mark's own space.
  expect(shutter.slide).toBe('translateX(-16px)');
  // The click once the shutter's 250ms slide is over, not as it starts.
  expect(click.at - shutter.at).toBeGreaterThanOrEqual(230);
  // The hold starts with the click, and the welcome leaves about 400ms after it.
  expect(hold.at - click.at).toBeLessThan(50);
  expect(leave.at - click.at).toBeGreaterThanOrEqual(380);
  expect(leave.at - click.at).toBeLessThan(520);
});

test('reduced motion: no beat is drawn, and Get started still plays the click once', async ({
  context,
  extensionId,
}) => {
  await watchSounds(context);
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 790, height: 550 });
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  await expect(welcome(page).locator('[data-hero-frame="end"]')).toBeVisible();
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  await waitForFullView(context);
  expectOneClick(await soundStarts(page));
});

test('a pre-release isUiSoundOn: false still clicks, and is dropped from storage (KAN-515)', async ({
  context,
  extensionId,
}) => {
  // Only it is stored: the profile is otherwise a new install, so the welcome opens.
  await seedRawSettingsIfAbsent(context, { isUiSoundOn: false });
  await watchSounds(context);
  const page = await openPopup(context, extensionId);
  expect(await storedSettings(page)).not.toHaveProperty('isUiSoundOn');
  await welcome(page)
    .getByRole('button', { name: 'Get started', exact: true })
    .click();
  await waitForFullView(context);
  expectOneClick(await soundStarts(page));
});

// KAN-456: the full view's Hello, either variant, carries the welcome's drawing.
const AT_HELLO = {
  cloudConsent: 'declined',
  isAutoSync: false,
  isWhatsNew2Seen: true,
  setupState: 'done',
  hasOpenedFullView: true,
  isPinGuideDismissed: true,
  isFullViewCalloutSeen: true,
};
for (const variant of ['welcome', 'whatsNew'] as const) {
  test(`the full view's ${variant} Hello: the loop plays once above the copy and rests with the tabs home`, async ({
    context,
    extensionId,
  }) => {
    await seedRawSettingsIfAbsent(context, {
      ...AT_HELLO,
      firstRun: {
        view: 'full',
        step: 0,
        sessionId: null,
        hello: variant,
        welcomeShows: null,
        ended: null,
      },
    });
    const page = await context.newPage();
    await page.setViewportSize(FULL);
    await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
    const dialog = hello(page);
    await expect(dialog.locator('[data-hero-frame="start"]')).toBeVisible();
    const order = await dialog.evaluate((el) =>
      [...el.children].map((c) =>
        c.hasAttribute('data-hero-frame') ? 'hero' : c.tagName.toLowerCase()
      )
    );
    // KAN-1059. The cover first, then the name line, the headline, the text and the buttons.
    expect(order).toEqual(['hero', 'p', 'h2', 'p', 'div']);
    expect(await heroPlayStates(page)).toContain('running');
    await expect
      .poll(
        () =>
          page.evaluate(() =>
            document.getAnimations().every((a) => a.playState === 'finished')
          ),
        { timeout: 5000 }
      )
      .toBe(true);
    expectHome(await tabsHome(dialog));
  });
}

test("reduced motion: the full view's Hello shows a still hero at its end, tabs home", async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    ...AT_HELLO,
    firstRun: {
      view: 'full',
      step: 0,
      sessionId: null,
      hello: 'welcome',
      welcomeShows: null,
      ended: null,
    },
  });
  const page = await context.newPage();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize(FULL);
  await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
  const dialog = hello(page);
  await expect(dialog.locator('[data-hero-frame="end"]')).toBeVisible();
  expect(await heroPlayStates(page)).toEqual([]);
  expectHome(await tabsHome(dialog));
  await expect(
    dialog.getByRole('button', { name: 'Play again', includeHidden: true })
  ).toHaveCount(0);
});

// KAN-464: Play again, hidden while the loop plays, replays it once it rests.
const allFinished = (page: import('@playwright/test').Page) =>
  expect
    .poll(
      () =>
        page.evaluate(() =>
          document.getAnimations().every((a) => a.playState === 'finished')
        ),
      { timeout: 5000 }
    )
    .toBe(true);

async function expectReplay(
  page: import('@playwright/test').Page,
  dialog: import('@playwright/test').Locator
) {
  const button = dialog.getByRole('button', {
    name: 'Play again',
    exact: true,
  });
  await expect(button).toBeHidden();
  await allFinished(page);
  await expect(button).toBeVisible();
  // A glyph, not its ligature name drawn as text.
  const glyph = await button
    .locator('.material-symbols-outlined')
    .evaluate((el) => el.getBoundingClientRect().width);
  expect(glyph).toBeLessThan(24);
  await button.click();
  expect(await heroPlayStates(page)).toContain('running');
  await expect(button).toBeHidden();
  await allFinished(page);
  await expect(button).toBeVisible();
  expectHome(await tabsHome(dialog));
}

test("the full view's Hello: Play again appears when the loop rests and replays it", async ({
  context,
  extensionId,
}) => {
  await seedRawSettingsIfAbsent(context, {
    ...AT_HELLO,
    firstRun: {
      view: 'full',
      step: 0,
      sessionId: null,
      hello: 'whatsNew',
      welcomeShows: null,
      ended: null,
    },
  });
  const page = await context.newPage();
  await page.setViewportSize(FULL);
  await page.goto(`chrome-extension://${extensionId}/${FULL_VIEW_PATH}`);
  await expectReplay(page, hello(page));
});

test('the popup welcome: Play again appears when the loop rests and replays it', async ({
  context,
  extensionId,
}) => {
  const page = await openPopup(context, extensionId);
  await expect(welcome(page)).toBeVisible();
  await expectReplay(page, welcome(page));
});
