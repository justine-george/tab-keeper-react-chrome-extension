import type { BrowserContext } from '@playwright/test';

import type { tabContainerData } from '../src/redux/slices/tabContainerDataStateSlice';
import { test, expect } from './fixtures/extension';
import { previewFile } from './fixtures/previewFile';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-195. The clipboard carries HTML and plain text and the target picks one;
// only a real paste shows which. A contenteditable stands in for Gmail, Docs
// and Notion; a textarea takes plain text only. The copies here are With
// headings (KAN-859); copy-links-layout.spec.ts covers Links only.

const SESSION = buildSession({
  tabGroupId: 'session-copy',
  title: 'Weekend in Kyoto',
  isSelected: true,
  windowCount: 1,
  tabCount: 4,
  windows: [
    {
      windowId: 'w-1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 4,
      title: 'Trip planning',
      tabs: [
        {
          tabId: 't-1',
          favicon: '',
          title: '(3) Nozomi timetable',
          url: 'https://jr.example/nozomi',
        },
        {
          tabId: 't-2',
          favicon: '',
          title: 'Haruka',
          url: 'https://haruka.example/',
          chromeGroupId: 'g-1',
        },
        {
          tabId: 't-3',
          favicon: '',
          title: 'Extensions',
          url: 'chrome-extension://laameccjpleogmfhilmffpdbiibgbekf/suspended.html?title=Extensions&url=chrome%3A%2F%2Fextensions%2F&time=1',
          chromeGroupId: 'g-1',
        },
        {
          tabId: 't-4',
          favicon: '',
          title: 'Trap',
          url: 'javascript:alert(1)',
        },
      ],
      chromeTabGroups: [{ groupId: 'g-1', title: 'Flights', color: 'blue' }],
    },
  ],
});

const PASTE = process.platform === 'darwin' ? 'Meta+V' : 'Control+V';

async function copyFromExportPage(
  context: BrowserContext,
  extensionId: string,
  session: tabContainerData = SESSION
) {
  await seedSettings(context, { copyLinksLayout: 'with-headings' });
  await seedSessions(context, {
    ...buildContainer([session]),
    selectedTabGroupId: 'session-copy',
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.goto(
    `chrome-extension://${extensionId}/export.html?session=session-copy`
  );
  await page.getByRole('button', { name: 'Copy all links' }).click();
  await expect(page.getByText('4 links copied.')).toBeVisible();

  // The paste targets live on an ordinary page, as another site's would.
  const target = await context.newPage();
  await target.goto(
    'data:text/html,<div id="rich" contenteditable="true"></div><textarea id="plain" rows="20" cols="80"></textarea>'
  );
  return target;
}

// KAN-401. The export page loads none of the popup's CSS, so the toast must
// size itself: 300 x 52 as in the popup (48, and 4 for the front toast's
// time-left line, KAN-979), not padded and bordered past that.
test('the copy toast is as big as the popup toast: 300 wide, 52 tall', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, {
    ...buildContainer([SESSION]),
    selectedTabGroupId: 'session-copy',
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.goto(
    `chrome-extension://${extensionId}/export.html?session=session-copy`
  );
  await page.getByRole('button', { name: 'Copy all links' }).click();

  const toast = page.locator('[data-toast]', { hasText: '4 links copied.' });
  await expect(toast).toBeVisible();
  const box = await toast.boundingBox();
  if (box === null) throw new Error('the toast has no box');
  expect(box.width).toBe(300);
  expect(box.height).toBe(52);
});

// KAN-202. The clean-ups must reach the saved file, not just the clipboard.
test('the exported file carries neither a notification count nor a suspended wrapper', async ({
  context,
  extensionId,
}) => {
  await seedSessions(context, {
    ...buildContainer([SESSION]),
    selectedTabGroupId: 'session-copy',
  });
  const page = await context.newPage();
  await page.goto(
    `chrome-extension://${extensionId}/export.html?session=session-copy`
  );
  await expect(page.getByRole('button', { name: 'Edit' })).toBeVisible();

  const { html: file } = await previewFile(page, 'export-tidy-');

  expect(file).toContain('>Nozomi timetable</a>');
  expect(file).not.toContain('(3) Nozomi');
  expect(file).toContain('chrome://extensions/');
  expect(file).not.toContain('chrome-extension://');
  // CONTROL: the rest of the file is untouched.
  expect(file).toContain('https://haruka.example/');
});

test('pasted into a rich editor, the copy arrives as a document of real links', async ({
  context,
  extensionId,
}) => {
  const target = await copyFromExportPage(context, extensionId);

  await target.locator('#rich').click();
  await target.keyboard.press(PASTE);

  const pasted = await target.evaluate(() => {
    const rich = document.getElementById('rich')!;
    return {
      links: [...rich.querySelectorAll('a')].map((a) => [
        a.textContent,
        a.getAttribute('href'),
      ]),
      bold: [...rich.querySelectorAll('b')].map((b) => b.textContent),
      nestedLists: rich.querySelectorAll('ul ul').length,
      text: rich.textContent ?? '',
    };
  });

  expect(pasted.links).toEqual([
    ['Nozomi timetable', 'https://jr.example/nozomi'],
    ['Haruka', 'https://haruka.example/'],
  ]);
  expect(pasted.bold).toEqual(['Window 1 · Trip planning', 'Flights']);
  expect(pasted.nestedLists).toBe(1);
  // Neither the suspended nor the javascript: tab may arrive as a link.
  expect(pasted.text).toContain('Extensions (chrome://extensions/)');
  expect(pasted.text).toContain('Trap (javascript:alert(1))');
  expect(pasted.text).not.toContain('chrome-extension://');
});

test('pasted into a plain text box, the copy arrives in the plain layout', async ({
  context,
  extensionId,
}) => {
  const target = await copyFromExportPage(context, extensionId);

  await target.locator('#plain').click();
  await target.keyboard.press(PASTE);

  expect(await target.locator('#plain').inputValue()).toBe(
    [
      'Weekend in Kyoto',
      '1 Window · 4 Tabs',
      '',
      'WINDOW 1 · Trip planning (4 Tabs)',
      '- Nozomi timetable',
      '  https://jr.example/nozomi',
      '',
      '  Flights (2 Tabs)',
      '    - Haruka',
      '      https://haruka.example/',
      '    - Extensions',
      '      chrome://extensions/',
      '',
      '- Trap',
      '  javascript:alert(1)',
    ].join('\n')
  );
});

// KAN-394. A window with no stored name is "Window 1", never "Window 1 · ".
const UNNAMED = buildSession({
  ...SESSION,
  windows: [{ ...SESSION.windows[0], title: '' }],
});

test('an unnamed window reads "Window 1" in the exported file and in both copies', async ({
  context,
  extensionId,
}) => {
  const target = await copyFromExportPage(context, extensionId, UNNAMED);

  await target.locator('#rich').click();
  await target.keyboard.press(PASTE);
  const bold = await target.evaluate(() =>
    [...document.querySelectorAll('#rich b')].map((b) => b.textContent)
  );
  expect(bold).toEqual(['Window 1', 'Flights']);

  await target.locator('#plain').click();
  await target.keyboard.press(PASTE);
  const plain = await target.locator('#plain').inputValue();
  expect(plain.split('\n')).toContain('WINDOW 1 (4 Tabs)');
  expect(plain).not.toContain('·  ');
  expect(plain).not.toMatch(/WINDOW 1 ·/);

  const page = context.pages().find((p) => p.url().includes('export.html'));
  if (!page) throw new Error('the export page is gone');
  const { html: file } = await previewFile(page, 'export-unnamed-');

  expect(file).toMatch(/<h2>Window 1 <span>\(4 Tabs\)<\/span><\/h2>/);
  expect(file).not.toContain('Window 1 ·');
});

// KAN-1081. The page's own Edit changes the preview; the message's Edit opens what went to the clipboard, renames
// and hidden rows included, as every other Copy all links message does (KAN-1051).
test("the copy message's Edit opens what was copied: the rename in, the hidden row out", async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { copyLinksLayout: 'with-headings' });
  await seedSessions(context, {
    ...buildContainer([SESSION]),
    selectedTabGroupId: 'session-copy',
  });
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  const page = await context.newPage();
  await page.goto(
    `chrome-extension://${extensionId}/export.html?session=session-copy`
  );
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page
    .getByRole('textbox', { name: 'Rename tab: Haruka' })
    .fill('Airport train');
  await page
    .getByRole('button', { name: /^Hide: .*Nozomi timetable$/ })
    .click();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Copy all links' }).click();
  const toast = page.locator('[data-toast]:not([aria-hidden])', {
    hasText: '3 links copied.',
  });
  await expect(toast).toBeVisible();
  // Two Edits on one page, told apart by name: the page's for the preview, the message's for the copy.
  await expect(
    page.getByRole('button', { name: 'Edit', exact: true })
  ).toHaveCount(1);
  await toast
    .getByRole('button', { name: 'Edit copied links', exact: true })
    .click();

  const editor = page.getByRole('dialog', { name: 'Edit copied links' });
  await expect(editor).toBeVisible();
  await expect(editor.locator('input[value="Airport train"]')).toHaveCount(1);
  await expect(editor.locator('input[value="Haruka"]')).toHaveCount(0);
  await expect(editor.getByText(/Nozomi/)).toHaveCount(0);
  await expect(editor.locator('input[value*="Nozomi"]')).toHaveCount(0);
});
