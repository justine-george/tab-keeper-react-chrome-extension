import { test, expect } from './fixtures/extension';
import { localeStrings } from './fixtures/locales';
import { POPUP, FULL, FULL_VIEW_PATH } from './fixtures/onboarding';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1079. The pinned bar (search, "Ways for" switch) and the task pills show
// every word whole in all 13 languages, popup and full view, at 16px and 24px.

const LANGS = [
  'en',
  'de',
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
];

const VIEWS = [
  { name: 'popup', path: 'index.html', size: POPUP },
  { name: 'full view', path: FULL_VIEW_PATH, size: FULL },
];

for (const lang of LANGS) {
  for (const { name, path, size } of VIEWS) {
    for (const rootPx of [16, 24]) {
      test(`${lang}, ${name}, ${rootPx}px: the bar and pills show every word whole`, async ({
        context,
        extensionId,
      }) => {
        const L = localeStrings(lang);
        const tr = (key: string) => L[key] ?? key;
        await seedSessions(context, buildContainer());
        await seedSettings(context, lang === 'en' ? {} : { language: lang });
        const page = await context.newPage();
        await page.setViewportSize(size);
        await page.goto(`chrome-extension://${extensionId}/${path}`);
        await page.addStyleTag({
          content: `html{font-size:${rootPx}px !important}`,
        });
        await page
          .locator(`[aria-label="${tr('Settings')}"]`)
          .first()
          .click();
        await page
          .locator(`button[aria-label="${tr('Shortcuts & gestures')}"]`)
          .click();
        // PREMISE: the page is in this language.
        await expect(
          page.getByRole('button', { name: tr('AllTasks'), exact: true })
        ).toBeVisible();
        await expect(
          page
            .getByRole('group', { name: tr('Ways for') })
            .getByRole('button', { name: tr('Full view'), exact: true })
        ).toBeVisible();

        const bad = await page.evaluate(() => {
          const pane = document
            .querySelector('[data-panel="settings-details"]')!
            .getBoundingClientRect();
          const roots = [
            document.querySelector('[data-shortcuts-bar]')!,
            document.querySelector('[data-shortcuts-pills]')!,
          ];
          const out: string[] = [];
          for (const root of roots) {
            for (const el of root.querySelectorAll<HTMLElement>('*')) {
              const hasText = [...el.childNodes].some(
                (n) => n.nodeType === Node.TEXT_NODE && n.textContent!.trim()
              );
              if (!hasText) continue;
              const r = el.getBoundingClientRect();
              const name = el.textContent!.trim();
              // Cut off inside its own box: ellipsis or overflow hidden.
              if (el.scrollWidth > el.clientWidth + 1)
                out.push(`${name}: ${el.scrollWidth} > ${el.clientWidth}`);
              // Past the pane's sides.
              if (r.left < pane.left - 0.5 || r.right > pane.right + 0.5)
                out.push(`${name}: ${r.left}..${r.right} outside the pane`);
              // Cut by a parent that hides its overflow.
              for (
                let p = el.parentElement;
                p && p !== root;
                p = p.parentElement
              ) {
                const s = getComputedStyle(p);
                if (s.overflow === 'visible') continue;
                const pr = p.getBoundingClientRect();
                if (r.right > pr.right + 0.5 || r.bottom > pr.bottom + 0.5)
                  out.push(`${name}: cut by ${p.tagName}`);
              }
            }
          }
          return out;
        });
        expect(bad).toEqual([]);
      });
    }
  }
}
