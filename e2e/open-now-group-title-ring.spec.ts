import { grantedTest as test, expect } from './fixtures/grantedExtension';
import { seedSettings } from './fixtures/seed';
import { standIn } from './fixtures/standInPages';

// KAN-722. The Open now group title's box ends at its text, so a ring inside
// the box crossed the last letter. Outside it must clear the text and not clip.
// KAN-1073: the ring is now the row's, round its fill; the same holds of it.

const LONG = 'A group title long enough to run out of room in the pane';

for (const title of ['Kyoto trip', 'Mail', LONG]) {
  test(`the ring on "${title}" clears its text and is not clipped`, async ({
    context,
    extensionId,
    serviceWorker,
  }) => {
    await serviceWorker.evaluate(
      async ({ urls, title }) => {
        const w = await chrome.windows.create({ focused: false, url: urls });
        const tabs = await chrome.tabs.query({ windowId: w!.id });
        const [first, ...rest] = tabs.map((t) => t.id!);
        const groupId = await chrome.tabs.group({
          tabIds: [first, ...rest],
          createProperties: { windowId: w!.id },
        });
        await chrome.tabGroups.update(Number(groupId), { title });
      },
      { urls: [standIn('Temple'), standIn('Bus')], title }
    );
    await seedSettings(context, { foldSavedSessionInTabView: false });
    const page = await context.newPage();
    await page.setViewportSize({ width: 1400, height: 800 });
    await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
    const button = page
      .locator('[data-pane="open-now"]')
      .getByRole('button', { name: `Rename group: ${title}`, exact: true });
    await button.waitFor();
    await button.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(button).toBeFocused();

    // KAN-1073. The title is its row's stop: the row draws the ring, on ::after.
    const ring = await button.evaluate((el) => {
      const own = getComputedStyle(el).outlineStyle;
      let row = el.parentElement;
      while (row && getComputedStyle(row, '::after').borderTopStyle === 'none')
        row = row.parentElement;
      if (!row) return null;
      const r = row.getBoundingClientRect();
      const rs = getComputedStyle(row);
      const a = getComputedStyle(row, '::after');
      const inset = parseFloat(a.top);
      const width = parseFloat(a.borderTopWidth);
      const outer = {
        left: r.left + parseFloat(rs.borderLeftWidth) + inset,
        top: r.top + parseFloat(rs.borderTopWidth) + inset,
        right: r.right - parseFloat(rs.borderRightWidth) - inset,
        bottom: r.bottom - parseFloat(rs.borderBottomWidth) - inset,
      };
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const ink = range.getBoundingClientRect();
      const clippedBy: string[] = [];
      for (let p = row.parentElement; p !== null; p = p.parentElement) {
        const s = getComputedStyle(p);
        if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
        const c = p.getBoundingClientRect();
        if (
          outer.left < c.left ||
          outer.top < c.top ||
          outer.right > c.right ||
          outer.bottom > c.bottom
        ) {
          clippedBy.push(p.tagName + '.' + p.className);
        }
      }
      return {
        own,
        style: `${a.borderTopStyle} ${width}px`,
        innerRight: outer.right - width,
        inkRight: Math.min(ink.right, box.right),
        clippedBy,
      };
    });
    expect(ring?.own).toBe('none');
    expect(ring?.style).toBe('solid 2px');
    expect(ring!.innerRight).toBeGreaterThanOrEqual(ring!.inkRight);
    expect(ring!.clippedBy).toEqual([]);
  });
}
