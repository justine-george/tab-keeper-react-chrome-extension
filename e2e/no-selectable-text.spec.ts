import type { Page } from '@playwright/test';

import { test, expect } from './fixtures/extension';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import { FULL, FULL_VIEW_PATH, POPUP } from './fixtures/onboarding';

// KAN-1038 (his report 11-29): a drag across the home page selects nothing and
// drags nothing of the browser's own. Every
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
