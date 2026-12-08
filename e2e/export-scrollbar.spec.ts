import { test, expect } from './fixtures/extension';
import { pixelsAt } from './fixtures/pixels';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';
import {
  CHALK_THEME,
  CHARCOAL_THEME,
} from '../src/utils/constants/themePalettes';

// KAN-1096. The export page loads no App.css, so its preview and, editing, the
// page scrolled with the system's bar: a 15px classic one here, and on macOS an
// overlay that widens under the pointer and fades. Both now wear the app's 10px
// pill in the page's scheme.
// Headless hides scrollbars, so this opts in; the bar's width is the control.
test.use({ showScrollbars: true });

const TABS = Array.from({ length: 60 }, (_, i) => ({
  tabId: `tab-${i}`,
  favicon: '',
  title: `Reading ${i + 1}`,
  url: `https://example.com/${i + 1}`,
}));
const BASE = buildSession();
const SESSION = buildSession({
  tabGroupId: 's-long',
  title: 'Long read',
  tabCount: TABS.length,
  windows: [{ ...BASE.windows[0], tabCount: TABS.length, tabs: TABS }],
});

const CASES = [
  ['Chalk', CHALK_THEME],
  ['Charcoal', CHARCOAL_THEME],
] as const;

for (const [theme, palette] of CASES) {
  test(`from ${theme}, the export page scrolls with the app's 10px bar in its colours`, async ({
    context,
    extensionId,
  }) => {
    await seedSettings(context, { theme });
    await seedSessions(context, {
      ...buildContainer([SESSION]),
      selectedTabGroupId: 's-long',
    });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(
      `chrome-extension://${extensionId}/export.html?session=s-long`
    );
    await expect(
      page.getByRole('button', { name: 'Edit', exact: true })
    ).toBeVisible();
    const frame = page.frameLocator('iframe');
    // CONTROL: the preview, the file in its own document, is long enough to scroll.
    await expect
      .poll(() =>
        frame
          .locator('html')
          .evaluate((el) => el.scrollHeight - el.clientHeight)
      )
      .toBeGreaterThan(200);
    expect(
      await frame
        .locator('html')
        .evaluate((el) => window.innerWidth - el.clientWidth)
    ).toBe(10);
    // The thumb sits at the track's top; mid-gutter, 40px down, is its fill.
    const box = (await page.locator('iframe').boundingBox())!;
    const [thumb] = await pixelsAt(page, [
      [box.x + box.width - 1 - 5, box.y + 40],
    ]);
    expect(thumb).toBe(palette.SCROLLBAR_THUMB.toUpperCase());
    // The bar is the preview's, never the file's: what prints carries none.
    expect(await page.locator('iframe').getAttribute('srcdoc')).not.toContain(
      'scrollbar'
    );

    // Editing, the page itself scrolls, with the same bar.
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            document.documentElement.scrollHeight -
            document.documentElement.clientHeight
        )
      )
      .toBeGreaterThan(200);
    expect(
      await page.evaluate(
        () => window.innerWidth - document.documentElement.clientWidth
      )
    ).toBe(10);
    const [pageThumb] = await pixelsAt(page, [[1280 - 5, 40]]);
    expect(pageThumb).toBe(palette.SCROLLBAR_THUMB.toUpperCase());
  });
}

test("pressing Dark recolours the preview's bar in place", async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { theme: 'Chalk' });
  await seedSessions(context, {
    ...buildContainer([SESSION]),
    selectedTabGroupId: 's-long',
  });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(
    `chrome-extension://${extensionId}/export.html?session=s-long`
  );
  const iframe = page.locator('iframe');
  await expect(iframe).toBeVisible();
  const thumbAt = async () => {
    const box = (await iframe.boundingBox())!;
    return (await pixelsAt(page, [[box.x + box.width - 1 - 5, box.y + 40]]))[0];
  };
  await expect.poll(thumbAt).toBe(CHALK_THEME.SCROLLBAR_THUMB.toUpperCase());
  await page.getByRole('button', { name: 'Dark' }).click();
  await expect.poll(thumbAt).toBe(CHARCOAL_THEME.SCROLLBAR_THUMB.toUpperCase());
});
