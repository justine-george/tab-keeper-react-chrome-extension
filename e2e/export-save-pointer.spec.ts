import type { BrowserContext, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { localeStrings } from './fixtures/locales';
import { rgb } from './fixtures/pixels';
import { motionsOf, recordMotionFromStart } from './fixtures/motionRecord';
import { CHALK_THEME, CHARCOAL_THEME } from '../src/hooks/useThemeColors';

// KAN-826. The preview is a sheet on the page's ground, and a pointer beside
// it shows Save as PDF… until this device first presses it.
// KAN-880: the toolbar is the sheet's width, so Save as PDF… ends on the
// sheet's edge and the tip may sit right of the button's middle (to 3/4 along).

const SESSION = buildSession({
  tabGroupId: 'session-pointer',
  title: 'Pointer session',
  isSelected: true,
});
const WIDE = { width: 1280, height: 760 };
const URL_PATH = 'export.html?session=session-pointer';

async function seed(context: BrowserContext, settings = {}) {
  await seedSessions(context, {
    ...buildContainer([SESSION]),
    selectedTabGroupId: 'session-pointer',
  });
  await seedSettings(context, { theme: 'Chalk', ...settings });
}

async function openExport(
  context: BrowserContext,
  extensionId: string,
  viewport = WIDE,
  { reducedMotion }: { reducedMotion?: 'reduce' } = {}
): Promise<Page> {
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  if (reducedMotion) await page.emulateMedia({ reducedMotion });
  await page.goto(`chrome-extension://${extensionId}/${URL_PATH}`);
  await expect(page.locator('[data-toolbar-row]')).toBeVisible();
  await expect(page.locator('iframe')).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const pointer = (page: Page) => page.locator('[data-save-pdf-pointer]');

/** The pointer's line in document coordinates, against the boxes it is measured from. */
const aim = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector('[data-save-pdf-pointer]');
    const line = svg?.querySelector('path');
    if (!(line instanceof SVGPathElement)) return null;
    const doc = (r: DOMRect) => ({
      left: r.left + scrollX,
      right: r.right + scrollX,
      top: r.top + scrollY,
      bottom: r.bottom + scrollY,
    });
    const sheet = doc(
      document.querySelector('iframe')!.getBoundingClientRect()
    );
    // Save as PDF… ends the row, in every language.
    const buttons = document.querySelectorAll('[data-toolbar-row] button');
    const button = doc(buttons[buttons.length - 1]!.getBoundingClientRect());
    const total = line.getTotalLength();
    const points = Array.from({ length: Math.ceil(total / 4) + 1 }, (_, i) =>
      line.getPointAtLength(Math.min(i * 4, total))
    );
    const tip = points[points.length - 1]!;
    const width = button.right - button.left;
    return {
      tip: { x: tip.x, y: tip.y },
      // From the button's middle to 3/4 along it (TIP_LAST_ALONG), 8px under it.
      target: {
        fromX: button.left + width / 2,
        toX: button.left + width * 0.75,
        y: button.bottom + 8,
      },
      // Off the file: right of the sheet, or above it.
      offSheet: points.every((p) => p.x > sheet.right || p.y < sheet.top),
      stroke: getComputedStyle(svg!).stroke,
      color: getComputedStyle(svg!).color,
    };
  });

type Aim = NonNullable<Awaited<ReturnType<typeof aim>>>;
const onTarget = (a: Aim) =>
  a.tip.x >= a.target.fromX - 2 &&
  a.tip.x <= a.target.toX + 2 &&
  Math.abs(a.tip.y - a.target.y) <= 2;

/** The aim once the tip rests on the button: the observer re-aims a frame after a box changes. */
async function settledAim(page: Page): Promise<Aim> {
  let last: Aim | null = null;
  await expect
    .poll(
      async () => {
        last = await aim(page);
        return last !== null && onTarget(last);
      },
      { message: 'the tip comes to rest under Save as PDF…' }
    )
    .toBe(true);
  return last!;
}

// KAN-1089. The pointer's push, held at its start as it begins, so a test can
// seek it: the push is over in 1140ms, often before the page is ready.
async function holdPush(context: BrowserContext) {
  await context.addInitScript(() => {
    const held: Animation[] = [];
    Object.defineProperty(window, '__push', { value: held });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      ...args: Parameters<Element['animate']>
    ) {
      const a = animate.apply(this, args);
      if (this.closest('[data-save-pdf-pointer]')) {
        a.pause();
        held.push(a);
      }
      return a;
    };
  });
}
const held = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __push: Animation[] }).__push.map((a) => {
      const timing = a.effect!.getTiming();
      return {
        on: (a.effect as KeyframeEffect).target!.matches('[data-pointer-line]')
          ? 'line'
          : 'head',
        state: a.playState,
        duration: timing.duration,
        delay: timing.delay,
      };
    })
  );
/** A path's numbers, to 2 places: the computed style writes them shorter. */
const numbersOf = (d: string | null) =>
  (d ?? '')
    .match(/-?\d+(\.\d+)?/g)!
    .map((n) => Math.round(Number(n) * 100) / 100);
// Live: not cancelled. As the page opens, the web font widens Save as PDF…
// within its 300ms wait, so the first push stops unseen and the new place pushes.
const live = async (page: Page) =>
  (await held(page)).filter((h) => h.state !== 'idle');
/** The held push at `ms` from its start, its 300ms wait included. */
async function seekPush(page: Page, ms: number) {
  await page.evaluate((ms) => {
    for (const a of (window as unknown as { __push: Animation[] }).__push)
      if (a.playState === 'paused') a.currentTime = ms;
  }, ms);
}
/** The pointer as drawn now, the push's pose included, in document coordinates. */
const pose = (page: Page) =>
  page.evaluate(() => {
    const svg = document.querySelector('[data-save-pdf-pointer]')!;
    const line = svg.querySelector('[data-pointer-line]')!;
    const head = svg.querySelector('[data-pointer-head]')!;
    // The animated path is in the computed style, not the attribute.
    const d = /^path\("(.*)"\)$/.exec(
      getComputedStyle(line).getPropertyValue('d')
    )![1]!;
    const probe = document.createElementNS(
      'http://www.w3.org/2000/svg',
      'path'
    );
    probe.setAttribute('d', d);
    svg.append(probe);
    const total = probe.getTotalLength();
    // Every half pixel: the still line grazes the corner by under one.
    const points = Array.from({ length: Math.ceil(total / 0.5) + 1 }, (_, i) =>
      probe.getPointAtLength(Math.min(i * 0.5, total))
    );
    probe.remove();
    const s = document.querySelector('iframe')!.getBoundingClientRect();
    const sheet = { right: s.right + scrollX, top: s.top + scrollY };
    const tip = points[points.length - 1]!;
    return {
      d,
      tip: { x: tip.x, y: tip.y },
      // How far right the line bulges.
      right: Math.max(...points.map((p) => p.x)),
      headTop: head.getBoundingClientRect().top + scrollY,
      // How far onto the sheet's corner, at most: 0 when off it.
      onto: Math.max(
        0,
        ...points.map((p) => Math.min(sheet.right - p.x, p.y - sheet.top))
      ),
    };
  });

// Print stubbed in the frame that has the icons; it counts presses.
async function stubPrint(page: Page) {
  await expect(
    page.frameLocator('iframe').locator('[data-icons="ready"]')
  ).toHaveCount(1);
  await page.evaluate(() => {
    const w = window as unknown as { printed: number };
    w.printed = 0;
    document.querySelector('iframe')!.contentWindow!.print = () => {
      w.printed++;
    };
  });
}
const printed = (page: Page) =>
  page.evaluate(() => (window as unknown as { printed: number }).printed);

for (const [theme, colors] of [
  ['Chalk', CHALK_THEME],
  ['Charcoal', CHARCOAL_THEME],
] as const) {
  test(`at 1280px the preview is an 816px sheet 36px under the toolbar, on the SECONDARY ground (${theme})`, async ({
    context,
    extensionId,
  }) => {
    await seed(context, { theme });
    const page = await openExport(context, extensionId);

    const g = await page.evaluate(() => {
      const row = document.querySelector('[data-toolbar-row]')!;
      const header = row.parentElement!;
      const label = header.nextElementSibling!;
      const sheet = document.querySelector('iframe')!.getBoundingClientRect();
      return {
        width: sheet.width,
        gap: sheet.top - row.getBoundingClientRect().bottom,
        underLabel: sheet.top - label.getBoundingClientRect().bottom,
        label: label.textContent,
        header: getComputedStyle(header).backgroundColor,
        ground: getComputedStyle(
          document.querySelector('iframe')!.parentElement!
        ).backgroundColor,
        body: getComputedStyle(document.body).backgroundColor,
        root: getComputedStyle(document.documentElement).backgroundColor,
      };
    });
    expect(g.width).toBe(816);
    // KAN-880. The mode label sits between them, 4px over the sheet.
    expect(g.gap).toBeCloseTo(36, 0);
    expect(g.label).toBe('Preview');
    expect(g.underLabel).toBeCloseTo(4, 0);
    // No band (KAN-880): the header lies on the ground, out to the overscroll gutter.
    expect(g.header).toBe('rgba(0, 0, 0, 0)');
    expect(g.ground).toBe(rgb(colors.SECONDARY_COLOR));
    expect(g.body).toBe(g.ground);
    expect(g.root).toBe(g.ground);
  });
}

test('the pointer starts right of the sheet and ends under Save as PDF…', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId);

  await expect(pointer(page)).toHaveCount(1);
  const a = await settledAim(page);
  expect(a.offSheet, JSON.stringify(a)).toBe(true);
  await expect(pointer(page)).toHaveAttribute('aria-hidden', 'true');
  await expect(pointer(page)).toHaveCSS('pointer-events', 'none');
});

// Save as PDF… ends on the sheet's edge at every width, so a language whose
// longer label pushed every tip over the file would never get the pointer:
// it must be drawn in every one (spec call 13: it never quietly disappears).
for (const language of [
  'de',
  'en',
  'es',
  'fr',
  'hi',
  'it',
  'ja',
  'ko',
  'pt',
  'ru',
  'sv',
  'zh',
  'zh-TW',
]) {
  test(`at 1280px the pointer shows off the sheet, on Save as PDF… (${language})`, async ({
    context,
    extensionId,
  }) => {
    await holdPush(context);
    await seed(context, { language });
    const page = await openExport(context, extensionId);
    await expect(pointer(page), 'the pointer is drawn').toHaveCount(1);
    const a = await settledAim(page);
    expect(a.offSheet, JSON.stringify(a)).toBe(true);
    // KAN-1089. It pushes here too, and at no moment further onto the sheet.
    await expect.poll(async () => (await live(page)).length).toBe(2);
    // The still line's centre grazes the sheet's corner by under a pixel
    // (0.12 to 0.53 measured): the push may go no further onto it.
    await seekPush(page, 0);
    const still = (await pose(page)).onto;
    expect(still).toBeLessThan(1);
    const further: string[] = [];
    for (let ms = 10; ms <= 1140; ms += 10) {
      await seekPush(page, ms);
      const { onto } = await pose(page);
      if (onto > still + 0.05) further.push(`${ms}ms: ${onto}`);
    }
    expect(further).toEqual([]);
  });
}

// KAN-1089 (pick P1).
test('300ms after it shows, the tip is pushed 6px up at Save as PDF… and the line pulls taut; let go, it gives once and rests where it was', async ({
  context,
  extensionId,
}) => {
  await holdPush(context);
  await seed(context);
  const page = await openExport(context, extensionId);
  await settledAim(page);
  await expect.poll(async () => (await live(page)).length).toBe(2);
  expect(await live(page)).toEqual([
    { on: 'line', state: 'paused', duration: 840, delay: 300 },
    { on: 'head', state: 'paused', duration: 840, delay: 300 },
  ]);

  await seekPush(page, 0);
  const rest = await pose(page);
  const drawn = await page.locator('[data-pointer-line]').getAttribute('d');
  expect(numbersOf(rest.d)).toEqual(numbersOf(drawn));

  // Pushed: 300ms in.
  await seekPush(page, 600);
  const pushed = await pose(page);
  expect(pushed.tip.x).toBeCloseTo(rest.tip.x, 0);
  expect(pushed.tip.y).toBeCloseTo(rest.tip.y - 6, 0);
  expect(pushed.headTop).toBeCloseTo(rest.headTop - 6, 0);
  expect(pushed.right, 'taut: the bulge pulls in').toBeLessThan(rest.right - 2);
  expect(pushed.onto).toBeLessThanOrEqual(rest.onto);

  // The give: the tip back at rest, the bulge a little past it.
  await seekPush(page, 780);
  const give = await pose(page);
  expect(give.tip.y).toBeCloseTo(rest.tip.y, 0);
  expect(give.right).toBeGreaterThan(rest.right);

  // Ended: exactly the still pointer.
  await seekPush(page, 1140);
  expect(numbersOf((await pose(page)).d)).toEqual(numbersOf(drawn));
});

test('it pushes once: re-aimed after the push, it stays still', async ({
  context,
  extensionId,
}) => {
  await recordMotionFromStart(context);
  await seed(context);
  const page = await openExport(context, extensionId);
  await settledAim(page);
  await expect
    .poll(async () => (await motionsOf(page, '[data-pointer-')).length)
    .toBeGreaterThanOrEqual(2);
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          document.querySelector('[data-save-pdf-pointer]')!.getAnimations({
            subtree: true,
          }).length
      )
    )
    .toBe(0);
  const before = await page.locator('[data-pointer-line]').getAttribute('d');
  const pushes = (await motionsOf(page, '[data-pointer-')).length;

  await page.setViewportSize({ width: 1300, height: 760 });
  // PREMISE: it really moved, so a new place was drawn.
  await expect
    .poll(() => page.locator('[data-pointer-line]').getAttribute('d'))
    .not.toBe(before);
  await settledAim(page);
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
  expect(await motionsOf(page, '[data-pointer-')).toHaveLength(pushes);
});

test('moved before the push ends, it stops and pushes afresh from the new place', async ({
  context,
  extensionId,
}) => {
  await holdPush(context);
  await seed(context);
  const page = await openExport(context, extensionId);
  await settledAim(page);
  await expect.poll(async () => (await live(page)).length).toBe(2);
  const started = (await held(page)).length;
  await seekPush(page, 600);

  await page.setViewportSize({ width: 1300, height: 760 });
  await expect.poll(async () => (await held(page)).length).toBe(started + 2);
  expect((await held(page)).slice(-4).map((h) => h.state)).toEqual([
    'idle',
    'idle',
    'paused',
    'paused',
  ]);
  // The new push starts and ends on the pointer as now drawn.
  const drawn = await page.locator('[data-pointer-line]').getAttribute('d');
  await seekPush(page, 0);
  expect(numbersOf((await pose(page)).d)).toEqual(numbersOf(drawn));
  await seekPush(page, 1140);
  expect(numbersOf((await pose(page)).d)).toEqual(numbersOf(drawn));
});

test('asked for less motion, the pointer never pushes', async ({
  context,
  extensionId,
}) => {
  await recordMotionFromStart(context);
  await seed(context);
  const page = await openExport(context, extensionId, WIDE, {
    reducedMotion: 'reduce',
  });
  await settledAim(page);
  // It would start as the pointer is drawn; the recorder reads each frame.
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );
  expect(await motionsOf(page, '[data-pointer-')).toEqual([]);
});

test('below 90px of room there is no pointer, and it comes back with room', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId, {
    width: 900,
    height: 760,
  });
  await expect(page.locator('iframe')).toBeVisible();
  await expect(pointer(page)).toHaveCount(0);

  // CONTROL: the same page with room draws it.
  await page.setViewportSize(WIDE);
  await expect(pointer(page)).toHaveCount(1);
  await settledAim(page);
});

// KAN-911. One look-and-cancel no longer retires it: the second press does.
test('pressing Save as PDF… twice ends the pointer here for good', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId);
  // CONTROL: before any press, a second export tab shows it too.
  const before = await openExport(context, extensionId);
  await expect(pointer(before)).toHaveCount(1);
  await before.close();

  await stubPrint(page);
  const save = page.getByRole('button', { name: 'Save as PDF…' });
  await save.click();
  await expect.poll(() => printed(page)).toBe(1);
  await expect(pointer(page), 'after one press it still shows').toHaveCount(1);
  const again = await openExport(context, extensionId);
  await expect(pointer(again), 'and on the next visit').toHaveCount(1);
  await again.close();

  await page.bringToFront();
  await save.click();
  await expect.poll(() => printed(page)).toBe(2);
  await expect(pointer(page)).toHaveCount(0);

  const after = await openExport(context, extensionId);
  await expect(after.locator('iframe')).toBeVisible();
  await expect(pointer(after)).toHaveCount(0);
});

test('a second press in one export tab ends the pointer in the other', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const first = await openExport(context, extensionId);
  const second = await openExport(context, extensionId);
  await expect(pointer(second)).toHaveCount(1);

  await first.bringToFront();
  await stubPrint(first);
  const save = first.getByRole('button', { name: 'Save as PDF…' });
  await save.click();
  await expect.poll(() => printed(first)).toBe(1);
  await expect(pointer(second), 'one press: still there').toHaveCount(1);
  await save.click();

  await expect(pointer(second)).toHaveCount(0);
});

// Review Focus 1. Chrome's font size Large: the toolbar grows and may wrap.
test('at a 20px root the tip is under Save as PDF…, or there is no pointer', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId);
  // PREMISE: at the default size it is there, so "no pointer" below is the root's doing.
  await expect(pointer(page)).toHaveCount(1);
  await page.addStyleTag({ content: 'html{font-size:20px}' });
  expect(
    await page.evaluate(
      () => getComputedStyle(document.documentElement).fontSize
    )
  ).toBe('20px');
  // Let the observers deliver the new boxes.
  await page.evaluate(
    () =>
      new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  );

  const a = await aim(page);
  console.log(`20px root: ${a ? 'pointer' : 'no pointer'}`);
  if (a) {
    expect((await settledAim(page)).offSheet, JSON.stringify(a)).toBe(true);
  }
});

// Review Focus 2. A short window where the page scrolls. The sheet grows to
// fill the window, so only below ~280px high is there anything to scroll.
test('measured while the page is scrolled, the tip stays under Save as PDF…', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId, {
    width: 1280,
    height: 240,
  });
  await expect(pointer(page)).toHaveCount(1);
  await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
  // A resize while scrolled makes the pointer measure again, at this scroll.
  await page.setViewportSize({ width: 1300, height: 240 });
  // PREMISE: the page really is scrolled as it measures.
  expect(await page.evaluate(() => scrollY)).toBeGreaterThan(0);

  await settledAim(page);
});

// Review Focus 3. Language and colour changed from elsewhere while open.
test('a language change from another page re-aims it, and Dark recolours it', async ({
  context,
  extensionId,
}) => {
  await seed(context);
  const page = await openExport(context, extensionId);
  const english = await settledAim(page);

  // Another extension page writes the setting, as Settings in the popup does.
  const other = await context.newPage();
  await other.goto(`chrome-extension://${extensionId}/manifest.json`);
  await other.evaluate(() => {
    const settings = JSON.parse(localStorage.getItem('settingsData') ?? '{}');
    localStorage.setItem(
      'settingsData',
      JSON.stringify({ ...settings, language: 'ru' })
    );
  });
  await expect
    .poll(() => page.evaluate(() => document.documentElement.lang))
    .toBe('ru');
  // The button widens first; the observer re-aims in the frame after.
  await expect
    .poll(async () => {
      const a = await aim(page);
      return (
        a !== null &&
        Math.abs(a.target.fromX - english.target.fromX) > 1 &&
        onTarget(a)
      );
    })
    .toBe(true);

  await page
    .getByRole('button', { name: localeStrings('ru')['Dark'], exact: true })
    .click();
  await expect(pointer(page)).toHaveCSS(
    'color',
    rgb(CHARCOAL_THEME.LABEL_L1_COLOR)
  );
});

// CDP keys never reach Chrome's own shortcuts, so this proves the page's side:
// the press prints and is prevented. What a real ⌘P does was measured headed
// with OS keys (KAN-826 Task 1).
for (const where of ['the page', 'the preview'] as const) {
  test(`ControlOrMeta+P with focus in ${where} runs Save as PDF… and keeps the browser away`, async ({
    context,
    extensionId,
  }) => {
    await seed(context);
    const page = await openExport(context, extensionId);
    await stubPrint(page);
    if (where === 'the preview') {
      const box = (await page.locator('iframe').boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + 200);
      expect(
        await page.evaluate(
          () => document.activeElement === document.querySelector('iframe')
        )
      ).toBe(true);
    }
    // Added after the app's listeners, so it reads what they did.
    await page.evaluate((where) => {
      const w = window as unknown as { prevented: boolean[] };
      w.prevented = [];
      const target =
        where === 'the page'
          ? window
          : document.querySelector('iframe')!.contentDocument!;
      // The modifier's own keydown comes first and is left alone.
      target.addEventListener('keydown', (e) => {
        // Not instanceof: the frame's events come from the frame's realm.
        if ('code' in e && e.code === 'KeyP') {
          w.prevented.push(e.defaultPrevented);
        }
      });
    }, where);

    await page.keyboard.press('ControlOrMeta+P');

    await expect.poll(() => printed(page)).toBe(1);
    expect(
      await page.evaluate(
        () => (window as unknown as { prevented: boolean[] }).prevented
      )
    ).toEqual([true]);
    // KAN-911. It counts as a press: one press leaves the pointer up.
    await expect(pointer(page)).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+P');
    await expect.poll(() => printed(page)).toBe(2);
    await expect(pointer(page)).toHaveCount(0);
  });
}
