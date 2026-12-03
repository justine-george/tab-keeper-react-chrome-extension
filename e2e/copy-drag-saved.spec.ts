// KAN-1062 part 1 on the real artifact: a saved tab, group or window carried with Option (Mac) or Ctrl held is copied, not moved.
// The key is the platform's: Option on the Mac a local run uses, Ctrl on CI's Linux.

import { type Page } from '@playwright/test';
import {
  CARD,
  W1_START,
  adoptPhantom,
  carryOutLeft,
  carryTargets,
  expectOneUndoRestores,
  layout,
  onto,
  openPopup,
  selected,
  sessionRow,
  sessionIds,
  sessionOf,
  toasts,
} from './fixtures/betweenSessions';
import {
  boxOf,
  groupHandle,
  pickUp,
  saveRowAim,
  stored,
  tabHandle,
  windowHandle,
} from './fixtures/sessionDrag';
import { expect, grantedTest as test } from './fixtures/grantedExtension';

const COPY_KEY = process.platform === 'darwin' ? 'Alt' : 'Control';
const D1_START = 'c0 c1 ga0* ga1* c2';
const S2_START = [D1_START, 'e0 e1'];
const S1_START = [W1_START, 'b0 b1'];

const BADGE = `${CARD} [data-carry-card-badge]`;
// A row in the detail on screen, drawn (not the drag card).
const shownRow = (page: Page, rowId: string) =>
  page.locator(`[data-pane="detail"] [data-drag-row-id="${rowId}"]`);

// Until nothing in the detail is moving.
const glidesDone = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(
        () =>
          document
            .getAnimations()
            .filter(
              (a) =>
                a.playState === 'running' &&
                a.effect instanceof KeyframeEffect &&
                a.effect.target?.closest('[data-pane="detail"]') != null
            ).length
      )
    )
    .toBe(0);

async function springOpen(page: Page, sessionId: string): Promise<void> {
  await onto(page, sessionId);
  await expect.poll(() => selected(page), { timeout: 3000 }).toBe(sessionId);
}

test.describe('held for the whole drag (KAN-1062)', () => {
  test('a tab on another session row: a copy as its first window, the source keeps it, Copied, and one undo takes it back', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const s2Seed = sessionOf(await stored(page), 'S2');
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await page.keyboard.down(COPY_KEY);
    await carryOutLeft(page, at);
    // The source still draws it while the key is held.
    await expect(shownRow(page, 'a1')).toBeVisible();
    await onto(page, 'S2');
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect.poll(() => layout(page, 'S2')).toEqual(['a1', ...S2_START]);
    expect(await layout(page, 'S1')).toEqual(S1_START);
    await expect
      .poll(() => toasts(page))
      .toEqual([{ text: 'Copied to “Target”.', show: true }]);
    await expect(page.locator(CARD)).toHaveCount(0);

    await expectOneUndoRestores(page, s2Seed);
    expect(await layout(page, 'S1')).toEqual(S1_START);
  });

  for (const c of [
    { kind: 'group', handle: groupHandle, id: 'alpha', lands: 'al0* al1*' },
    { kind: 'window', handle: windowHandle, id: 'w2', lands: 'b0 b1' },
  ] as const) {
    test(`a ${c.kind} on another session row: copied there, the source unchanged`, async ({
      context,
      extensionId,
    }) => {
      const page = await openPopup(context, extensionId);
      const at = await pickUp(page, c.handle(page, c.id));
      await page.keyboard.down(COPY_KEY);
      await carryOutLeft(page, at);
      await onto(page, 'S2');
      await page.mouse.up();
      await page.keyboard.up(COPY_KEY);

      await expect
        .poll(() => layout(page, 'S2'))
        .toEqual([c.lands, ...S2_START]);
      expect(await layout(page, 'S1')).toEqual(S1_START);
    });
  }

  test('on the New session row: a new session holding a copy', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const seeded = (await sessionIds(page)).length;
    const aim = await saveRowAim(page);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await page.keyboard.down(COPY_KEY);
    await carryOutLeft(page, at);
    await page.mouse.move(aim.x, aim.y, { steps: 8 });
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect
      .poll(async () => (await sessionIds(page)).length)
      .toBe(seeded + 1);
    const made = (await sessionIds(page))[0];
    expect(await layout(page, made)).toEqual(['a1']);
    expect(await layout(page, 'S1')).toEqual(S1_START);
  });

  test('at a spot in another session it opened: a copy there', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await page.keyboard.down(COPY_KEY);
    await carryOutLeft(page, at);
    await springOpen(page, 'S2');
    await adoptPhantom(page, 'carried:a1');
    await expect(page.locator(BADGE)).toBeVisible();
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    // Let go at the phantom's own place: a new last window.
    await expect.poll(() => layout(page, 'S2')).toEqual([...S2_START, 'a1']);
    expect(await layout(page, 'S1')).toEqual(S1_START);
  });

  test('its own session takes no copy: its row does not light, and letting go there changes nothing', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const before = await stored(page);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await page.keyboard.down(COPY_KEY);
    await carryOutLeft(page, at);
    const b = await boxOf(sessionRow(page, 'S1'));
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, {
      steps: 5,
    });
    // PREMISE: the pointer is on S1's row, a move target without the key.
    await page.keyboard.up(COPY_KEY);
    await expect.poll(() => carryTargets(page)).toEqual(['S1']);
    await page.keyboard.down(COPY_KEY);
    await expect.poll(() => carryTargets(page)).toEqual([]);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect(page.locator(CARD)).toHaveCount(0);
    expect((await stored(page)).tabGroups).toEqual(before.tabGroups);
  });
  test("back in its own session, the header's New window target does not light, and letting go there changes nothing", async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const before = await stored(page);
    const target = page.locator('[data-new-window-target="first"]');
    const open = await boxOf(
      page.getByRole('button', { name: 'Open session' })
    );
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await page.keyboard.down(COPY_KEY);
    await carryOutLeft(page, at);
    await expect(target).toBeVisible();
    await page.mouse.move(open.x + open.width / 2, open.y + open.height / 2, {
      steps: 8,
    });
    await expect(target).not.toHaveAttribute('data-landing', '');
    // PREMISE: without the key the same place is a target.
    await page.keyboard.up(COPY_KEY);
    await expect(target).toHaveAttribute('data-landing', '');
    await page.keyboard.down(COPY_KEY);
    await expect(target).not.toHaveAttribute('data-landing', '');
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect(page.locator(CARD)).toHaveCount(0);
    expect((await stored(page)).tabGroups).toEqual(before.tabGroups);
  });

  test('its own list, once it holds the carry, keeps it a move: the key waits until the carry leaves', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await carryOutLeft(page, at);
    await adoptPhantom(page, 'carried:a1');
    await page.keyboard.down(COPY_KEY);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    // Let go at the phantom's own place: a new last window of its own session.
    await expect
      .poll(() => layout(page, 'S1'))
      .toEqual(['a0 a2 al0* al1*', 'b0 b1', 'a1']);
  });
});

test.describe('pressed and let go mid-drag (KAN-1062)', () => {
  test('the original comes back and the + shows while it is down; let go, it leaves again and the drop moves', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await carryOutLeft(page, at);
    await expect(shownRow(page, 'a1')).toHaveCount(0);
    await onto(page, 'S2');
    await expect(page.locator(BADGE)).toHaveCount(0);

    await page.keyboard.down(COPY_KEY);
    await expect(shownRow(page, 'a1')).toBeVisible();
    await expect(page.locator(BADGE)).toBeVisible();
    await page.keyboard.up(COPY_KEY);
    await expect(shownRow(page, 'a1')).toHaveCount(0);
    await expect(page.locator(BADGE)).toHaveCount(0);
    await page.mouse.up();

    await expect.poll(() => layout(page, 'S2')).toEqual(['a1', ...S2_START]);
    expect(await layout(page, 'S1')).toEqual(['a0 a2 al0* al1*', 'b0 b1']);
  });

  test('the toggle moves: rows below glide as the original comes back, and again as it leaves', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await carryOutLeft(page, at);
    // Which rows of the detail start an animation, from now on.
    await page.evaluate(() => {
      const seen: string[] = [];
      Object.assign(window, { glided: seen });
      const animate = Element.prototype.animate;
      Element.prototype.animate = function (
        this: Element,
        ...args: Parameters<Element['animate']>
      ) {
        const id = this.getAttribute('data-drag-row-id');
        if (id !== null && this.closest('[data-pane="detail"]') !== null) {
          seen.push(id);
        }
        return animate.apply(this, args);
      };
    });
    const glided = () =>
      page.evaluate(() =>
        (window as unknown as { glided: string[] }).glided.splice(0)
      );
    await page.keyboard.down(COPY_KEY);
    await expect(shownRow(page, 'a1')).toBeVisible();
    await expect.poll(glided).toContain('tab:a2');
    await glidesDone(page);
    await page.keyboard.up(COPY_KEY);
    await expect(shownRow(page, 'a1')).toHaveCount(0);
    await expect.poll(glided).toContain('tab:a2');
    await page.keyboard.press('Escape');
    await page.mouse.up();
  });

  test('pressed only at the end, it still copies: the key at the release decides', async ({
    context,
    extensionId,
  }) => {
    const page = await openPopup(context, extensionId);
    const at = await pickUp(page, tabHandle(page, 'a1'));
    await carryOutLeft(page, at);
    await onto(page, 'S2');
    await page.keyboard.down(COPY_KEY);
    await page.mouse.up();
    await page.keyboard.up(COPY_KEY);

    await expect.poll(() => layout(page, 'S2')).toEqual(['a1', ...S2_START]);
    expect(await layout(page, 'S1')).toEqual(S1_START);
  });
});
