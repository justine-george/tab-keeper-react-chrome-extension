import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { FULL, FULL_VIEW_PATH, POPUP } from './fixtures/onboarding';

// KAN-1038 (his reports 11-29): a drag or ⌘A across the home page selects nothing
// and drags nothing of the browser's own; a field still selects its own text. Every
// visible text run outside a field is user-select: none, in each layout, empty or
// not, and with a search that matches nothing.

// Each visible text run a drag could select: where it is, its tag and its text.
const selectableText = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    const walker = document.createTreeWalker(
      document.body,
      NodeFilter.SHOW_TEXT
    );
    let runs = 0;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const text = (n.textContent ?? '').trim();
      const el = n.parentElement;
      if (!text || !el) continue;
      if (el.closest('input, textarea, [contenteditable="true"]')) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.visibility === 'hidden') continue;
      runs += 1;
      if (style.userSelect !== 'none') {
        const pane =
          el.closest('[data-pane]')?.getAttribute('data-pane') ?? 'no pane';
        found.push(`${pane} ${el.tagName.toLowerCase()}: ${text.slice(0, 40)}`);
      }
    }
    // The scan must have read the page: a home page has dozens of text runs.
    if (runs < 10) throw new Error(`only ${runs} text runs on the page`);
    return [...new Set(found)];
  });

const KEPT = [buildSession({ title: 'Kept' })];
const CASES = [
  {
    name: 'compact, empty',
    path: 'index.html',
    viewport: POPUP,
    sessions: [],
    settings: {},
  },
  {
    name: 'full side by side, empty',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    sessions: [],
    settings: { foldSavedSessionInTabView: false },
  },
  {
    name: 'full folded, empty',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    sessions: [],
    settings: {},
  },
  {
    name: 'compact, a session',
    path: 'index.html',
    viewport: POPUP,
    sessions: KEPT,
    settings: {},
  },
  {
    name: 'full side by side, a session',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    sessions: KEPT,
    settings: { foldSavedSessionInTabView: false },
  },
  {
    name: 'full folded, a session',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    sessions: KEPT,
    settings: {},
  },
  {
    name: 'full, Currently open folded to its rail',
    path: FULL_VIEW_PATH,
    viewport: FULL,
    sessions: KEPT,
    settings: { foldSavedSessionInTabView: false, foldOpenNowInTabView: true },
  },
] as const;

// In a field, select all and a drag still pick its own text.
test('in a field, select all and a drag still select its text', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, buildContainer([]));
  const page = await context.newPage();
  await page.setViewportSize(POPUP);
  await page.goto(`chrome-extension://${extensionId}/index.html`);
  const field = page.getByPlaceholder('Name the new session');
  await field.fill('Trip to Kyoto');
  await field.focus();
  await page.keyboard.press('ControlOrMeta+a');
  expect(
    await field.evaluate((f: HTMLInputElement) => [
      f.selectionStart,
      f.selectionEnd,
    ])
  ).toEqual([0, 13]);
  await field.evaluate((f: HTMLInputElement) => f.setSelectionRange(0, 0));
  const box = await field.boundingBox();
  if (!box) throw new Error('no field');
  await page.mouse.move(box.x + 12, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 120, box.y + box.height / 2, { steps: 5 });
  await page.mouse.up();
  const [start, end] = await field.evaluate((f: HTMLInputElement) => [
    f.selectionStart ?? 0,
    f.selectionEnd ?? 0,
  ]);
  expect(end - start).toBeGreaterThan(3);
});

for (const c of CASES) {
  for (const search of ['', 'zzzz']) {
    test(`${c.name}${search ? ', no match' : ''}: no text selects`, async ({
      context,
      extensionId,
    }) => {
      await seedSessions(context, buildContainer([...c.sessions]));
      await seedSettings(context, c.settings);
      const page = await context.newPage();
      await page.setViewportSize(c.viewport);
      await page.goto(`chrome-extension://${extensionId}/${c.path}`);
      await page.locator('[data-save-row]').waitFor();
      if (search) {
        await page.locator('[data-saved-search] input').fill(search);
        await expect(page.locator('[data-no-match]').first()).toBeVisible();
      } else if (c.sessions.length === 0) {
        await page.locator('[data-saved-empty-state]').waitFor();
      } else {
        await expect(
          page.getByText('Kept', { exact: true }).first()
        ).toBeVisible();
      }
      expect(await selectableText(page)).toEqual([]);
      // Select all with no field focused selects nothing: no field's placeholder or text shows as picked.
      await page.evaluate(() => {
        if (document.activeElement instanceof HTMLElement)
          document.activeElement.blur();
      });
      await page.keyboard.press('ControlOrMeta+a');
      expect(
        await page.evaluate(() => {
          const s = getSelection();
          if (s === null || s.rangeCount === 0) return [];
          const range = s.getRangeAt(0);
          if (range.collapsed) return [];
          return [...document.querySelectorAll<HTMLElement>('input, textarea')]
            .filter((f) => range.intersectsNode(f))
            .map(
              (f) => f.getAttribute('placeholder') ?? f.outerHTML.slice(0, 40)
            )
            .concat(
              s.toString().trim()
                ? [`text: ${s.toString().trim().slice(0, 40)}`]
                : []
            );
        })
      ).toEqual([]);
      // Nor does a press pick up an image or a link as the browser's own drag.
      expect(
        await page.evaluate(() =>
          [...document.querySelectorAll<HTMLElement>('img, a[href]')]
            .filter(
              (el) => el.getBoundingClientRect().width > 0 && el.draggable
            )
            .map((el) => el.outerHTML.slice(0, 60))
        )
      ).toEqual([]);
    });
  }
}

// His pick 11-29 (sheet only): on the Save as PDF preview the bar never selects; the sheet stays a document.
test.describe('the Save as PDF preview', () => {
  async function openPreview(
    context: Parameters<typeof seedSessions>[0],
    extensionId: string
  ): Promise<Page> {
    await seedSessions(context, {
      ...buildContainer([
        buildSession({ tabGroupId: 's-kept', title: 'Kept' }),
      ]),
      selectedTabGroupId: 's-kept',
    });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1000, height: 900 });
    await page.goto(
      `chrome-extension://${extensionId}/export.html?session=s-kept`
    );
    await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();
    return page;
  }

  test('⌘A on the page selects nothing; the bar never selects', async ({
    context,
    extensionId,
  }) => {
    const page = await openPreview(context, extensionId);
    await page
      .locator('[data-preview-header]')
      .first()
      .click({ position: { x: 2, y: 2 } });
    await page.keyboard.press('ControlOrMeta+a');
    expect(
      await page.evaluate(() => (getSelection()?.toString() ?? '').trim())
    ).toBe('');
    expect(await selectableText(page)).toEqual([]);
  });

  test('a tooltip never selects', async ({ context, extensionId }) => {
    const page = await openPreview(context, extensionId);
    await page
      .getByRole('button', { name: 'Back to Tab Keeper', exact: true })
      .hover();
    await expect(page.locator('[data-tooltip-chip]')).toBeVisible();
    await page.keyboard.press('ControlOrMeta+a');
    expect(
      await page.evaluate(() => (getSelection()?.toString() ?? '').trim())
    ).toBe('');
    expect(await selectableText(page)).toEqual([]);
  });

  test('Edit: ⌘A selects nothing; a rename field selects its own text', async ({
    context,
    extensionId,
  }) => {
    const page = await openPreview(context, extensionId);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect(page.getByText('Editing', { exact: true })).toBeVisible();
    await page
      .locator('[data-preview-header]')
      .first()
      .click({ position: { x: 2, y: 2 } });
    await page.keyboard.press('ControlOrMeta+a');
    expect(
      await page.evaluate(() => (getSelection()?.toString() ?? '').trim())
    ).toBe('');
    expect(await selectableText(page)).toEqual([]);
    const field = page.locator('input[type="text"], input:not([type])').first();
    await field.focus();
    await page.keyboard.press('ControlOrMeta+a');
    const [start, end, length] = await field.evaluate((f: HTMLInputElement) => [
      f.selectionStart ?? 0,
      f.selectionEnd ?? 0,
      f.value.length,
    ]);
    expect(length).toBeGreaterThan(0);
    expect([start, end]).toEqual([0, length]);
  });

  test('the sheet stays a document: its text selects', async ({
    context,
    extensionId,
  }) => {
    const page = await openPreview(context, extensionId);
    const frame = page.frameLocator('iframe');
    await expect(frame.getByText('Kept').first()).toBeVisible();
    const picked = await frame.locator('body').evaluate((body) => {
      const range = document.createRange();
      range.selectNodeContents(body);
      const s = getSelection();
      s?.removeAllRanges();
      s?.addRange(range);
      return {
        userSelect: getComputedStyle(body).userSelect,
        text: (s?.toString() ?? '').includes('Kept'),
      };
    });
    expect(picked).toEqual({ userSelect: 'auto', text: true });
  });
});
