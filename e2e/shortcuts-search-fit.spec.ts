import { test, expect } from './fixtures/extension';
import { localeStrings } from './fixtures/locales';
import { buildContainer, seedSessions, seedSettings } from './fixtures/seed';

// KAN-1066. The Shortcuts & gestures search placeholder shows whole (no ellipsis) in all 13
// languages at the popup's largest text size.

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

for (const lang of LANGS) {
  test(`${lang}: the placeholder is whole at the popup's 24px root`, async ({
    context,
    extensionId,
  }) => {
    const L = localeStrings(lang);
    const label =
      L['Search shortcuts and gestures'] ?? 'Search shortcuts and gestures';
    await seedSessions(context, buildContainer());
    await seedSettings(context, lang === 'en' ? {} : { language: lang });
    const page = await context.newPage();
    await page.setViewportSize({ width: 790, height: 550 });
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await page.addStyleTag({ content: 'html{font-size:24px !important}' });
    await page
      .locator(`[aria-label="${L['Settings'] ?? 'Settings'}"]`)
      .first()
      .click();
    await page
      .locator(
        `button[aria-label="${L['Shortcuts & gestures'] ?? 'Shortcuts & gestures'}"]`
      )
      .click();
    const input = page.getByRole('textbox', { name: label });
    await expect(input).toBeVisible();
    const fit = await input.evaluate((el: HTMLInputElement) => {
      const style = getComputedStyle(el);
      const ctx = document.createElement('canvas').getContext('2d')!;
      ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const text = ctx.measureText(el.placeholder).width;
      const room =
        el.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight);
      return { text, room };
    });
    expect(fit.text).toBeLessThanOrEqual(fit.room);
  });
}
