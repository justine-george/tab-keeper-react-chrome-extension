import type { Locator, Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import { documentLanded } from './fixtures/landed';
import { FULL, FULL_VIEW_PATH, POPUP, openPage } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';
import { stubToolbarPin } from './fixtures/toolbarPin';

// KAN-1082. The default view cards are one switch: a knob under the picked half's name slides to the other half. Its
// gaps are measured on the real build after a real press, which dips the frame to 98.5% while the knob is measured.

interface Knob {
  side: number;
  bottom: number;
  line: number;
  top: number;
  corner: number;
  layerIsPaddingBox: boolean;
}

const pairIn = (scope: Page | Locator) =>
  scope.locator('[data-picture-card-pair]');

// The knob's clip, in screen px, against the frame's inner border edge, the line between the halves and the strip.
const knobOf = (pair: Locator): Promise<Knob> =>
  pair.evaluate((frame) => {
    const layer = frame.querySelector<HTMLElement>('[data-picture-knob]');
    if (!layer) throw new Error('no knob');
    const on = layer.getAttribute('data-picture-knob') === 'full' ? 1 : 0;
    const d = layer.style.clipPath.replace(/^path\("/, '').replace(/"\)$/, '');
    if (!d.startsWith('M')) throw new Error(`no traced clip: ${d}`);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    svg.appendChild(path);
    document.body.appendChild(svg);
    const b = path.getBBox();
    svg.remove();
    const f = frame.getBoundingClientRect();
    const l = layer.getBoundingClientRect();
    const border = parseFloat(getComputedStyle(frame).borderTopWidth);
    const inner = {
      left: f.left + border,
      right: f.right - border,
      bottom: f.bottom - border,
    };
    // The line is the first pixel of the second half's column.
    const line = {
      left: inner.left + (inner.right - inner.left) / 2,
      right: inner.left + (inner.right - inner.left) / 2 + 1,
    };
    const knob = {
      left: l.left + b.x,
      right: l.left + b.x + b.width,
      top: l.top + b.y,
      bottom: l.top + b.y + b.height,
    };
    const strip = frame
      .querySelectorAll('button')
      [on].querySelector('[data-card-label]');
    if (!strip) throw new Error('no strip');
    const start = /^M\s*([\d.]+)/.exec(d);
    if (!start) throw new Error('no start');
    return {
      side: on === 0 ? knob.left - inner.left : inner.right - knob.right,
      bottom: inner.bottom - knob.bottom,
      line: on === 0 ? line.left - knob.right : knob.left - line.right,
      top: knob.top - strip.getBoundingClientRect().top,
      // The path starts where the top edge's straight run begins: one corner in from the box's left.
      corner: parseFloat(start[1]) - b.x,
      layerIsPaddingBox:
        Math.abs(l.left - inner.left) < 0.05 &&
        Math.abs(l.right - inner.right) < 0.05 &&
        Math.abs(l.bottom - inner.bottom) < 0.05,
    };
  });

const expectEvenGaps = (knob: Knob, at: string) => {
  expect(knob.layerIsPaddingBox, at).toBe(true);
  expect(knob.side, `${at}: frame side`).toBeCloseTo(2, 1);
  expect(knob.bottom, `${at}: frame bottom`).toBeCloseTo(2, 1);
  expect(knob.line, `${at}: line`).toBeCloseTo(2, 1);
  expect(knob.top, `${at}: strip top`).toBeCloseTo(0, 1);
  expect(knob.corner, `${at}: corner`).toBeCloseTo(13, 1);
};

// A real press: down, held through the dip, up; then the slide is let finish.
async function pressAndHold(page: Page, half: Locator) {
  const box = await half.boundingBox();
  if (!box) throw new Error('no half');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  // PREMISE: the frame is dipped while the knob is measured.
  await expect
    .poll(() =>
      half.evaluate((el) => {
        const frame = el.closest('[data-picture-card-pair]');
        return frame ? getComputedStyle(frame).transform : 'no frame';
      })
    )
    .toMatch(/^matrix\(0\.98/);
  await page.mouse.up();
  await page.mouse.move(1, 1);
  await documentLanded(page);
}

async function toSettingsDefaultView(page: Page) {
  await page.locator('[aria-label="Settings"]').first().click();
  await page.locator('button[aria-label="Quick access"]').click();
  await pairIn(page).waitFor();
  await page.mouse.move(1, 1);
  await documentLanded(page);
}

for (const view of [
  { name: 'popup', path: 'index.html', size: POPUP },
  { name: 'full view', path: FULL_VIEW_PATH, size: FULL },
]) {
  test(`Settings, ${view.name}: the knob keeps a 2px gap on every side, before and after each press`, async ({
    context,
    extensionId,
  }) => {
    await seedSessions(context, buildContainer());
    await seedSettings(context, {});
    const page = await openPage(context, extensionId, view.path, view.size);
    await toSettingsDefaultView(page);
    const pair = pairIn(page);
    expectEvenGaps(await knobOf(pair), 'at rest on Compact');

    const half = (name: string) =>
      pair.getByRole('button', { name, exact: true });
    await pressAndHold(page, half('Full view'));
    await expect(half('Full view')).toHaveAttribute('aria-pressed', 'true');
    expectEvenGaps(await knobOf(pair), 'after the press on Full');

    await pressAndHold(page, half('Compact view'));
    await expect(half('Compact view')).toHaveAttribute('aria-pressed', 'true');
    expectEvenGaps(await knobOf(pair), 'after the press back on Compact');

    // At 24px text the strip is taller and the picture wider: still measured, still even.
    await page.evaluate(() => {
      document.documentElement.style.fontSize = '24px';
    });
    // The re-measure runs on the next ResizeObserver delivery.
    await expect(async () =>
      expectEvenGaps(await knobOf(pair), 'at 24px')
    ).toPass();
  });
}

test('Setup: the knob keeps a 2px gap after a press, and nothing carries a ✓', async ({
  context,
  extensionId,
}) => {
  await stubToolbarPin(context, { pinned: true });
  await seedSettings(context, { setupState: 'pending' });
  const page = await openPage(context, extensionId, FULL_VIEW_PATH, FULL);
  const setup = page.getByRole('dialog', {
    name: 'Make Tab Keeper yours',
    exact: true,
  });
  for (let i = 0; i < 2; i++) {
    await setup.getByRole('button', { name: 'Next', exact: true }).click();
    await documentLanded(page);
  }
  const pair = pairIn(setup);
  await expect(pair).toBeVisible();
  expectEvenGaps(await knobOf(pair), 'setup at rest');
  await pressAndHold(
    page,
    pair.getByRole('button', { name: 'Full view', exact: true })
  );
  expectEvenGaps(await knobOf(pair), 'setup after the press');
  await expect(pair.locator('.material-symbols-outlined')).toHaveCount(0);
});

test('Reduce motion: the knob jumps and the frame does not dip', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await toSettingsDefaultView(page);
  const pair = pairIn(page);
  const full = pair.getByRole('button', { name: 'Full view', exact: true });
  const box = await full.boundingBox();
  if (!box) throw new Error('no half');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  expect(
    await pair.evaluate((el) => {
      const knob = el.querySelector('[data-picture-knob]');
      return {
        transform: getComputedStyle(el).transform,
        transition: knob ? getComputedStyle(knob).transitionDuration : 'none',
      };
    })
  ).toEqual({ transform: 'none', transition: '0s' });
  await page.mouse.up();
  await expect(full).toHaveAttribute('aria-pressed', 'true');
  // No slide runs: the clip is at Full the frame after the click.
  expect(
    await pair.evaluate(
      (el) =>
        el
          .querySelector('[data-picture-knob]')
          ?.getAnimations()
          .filter((a) => a.playState === 'running').length
    )
  ).toBe(0);
  expectEvenGaps(await knobOf(pair), 'reduce motion');
});

test('the knob slides: a press runs a clip-path transition on it', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await toSettingsDefaultView(page);
  const pair = pairIn(page);
  await pair.getByRole('button', { name: 'Full view', exact: true }).click();
  const running = await pair.evaluate((el) =>
    (el.querySelector('[data-picture-knob]')?.getAnimations() ?? []).map((a) =>
      a instanceof CSSTransition ? a.transitionProperty : 'other'
    )
  );
  expect(running).toContain('clip-path');
});

test('a click on the picked half flips the switch; Enter on it does not', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer());
  await seedSettings(context, {});
  const page = await openPage(context, extensionId, 'index.html', POPUP);
  await toSettingsDefaultView(page);
  const pair = pairIn(page);
  const half = (name: string) =>
    pair.getByRole('button', { name, exact: true });
  await expect(half('Compact view')).toHaveAttribute('aria-pressed', 'true');
  await pressAndHold(page, half('Compact view'));
  await expect(half('Full view')).toHaveAttribute('aria-pressed', 'true');
  expectEvenGaps(await knobOf(pair), 'flipped to Full by a click on Compact');

  await half('Full view').focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Space');
  await expect(half('Full view')).toHaveAttribute('aria-pressed', 'true');
});
