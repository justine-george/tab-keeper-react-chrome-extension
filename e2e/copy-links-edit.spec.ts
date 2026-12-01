import type { Page } from '@playwright/test';

import { expect, grantedTest as test } from './fixtures/grantedExtension';
import { sessionHeaderMenu } from './fixtures/menus';
import {
  buildContainer,
  buildSession,
  seedSessions,
  seedSettings,
} from './fixtures/seed';

// KAN-1051. Edit on the links-copied toast opens the copied text; Copy reads
// it back, so the paste has the kept links as links and a note as text.
// Read back off the real clipboard by pasting, as the other copy specs do.

const PASTE = process.platform === 'darwin' ? 'Meta+V' : 'Control+V';

const tab = (tabId: string, title: string, url: string) => ({
  tabId,
  favicon: '',
  title,
  url,
});

const SAVED = buildSession({
  tabGroupId: 'S1',
  title: 'Kyoto trip',
  windowCount: 1,
  tabCount: 4,
  isSelected: true,
  windows: [
    {
      windowId: 'w1',
      windowHeight: 1080,
      windowWidth: 1920,
      windowOffsetTop: 0,
      windowOffsetLeft: 0,
      tabCount: 4,
      title: 'Hotels',
      tabs: [
        tab('t1', 'Ryokan near Gion', 'https://ryokan.example/gion'),
        tab('t2', 'Kyoto bus pass', 'https://bus.example/pass'),
        tab('t3', 'Best ramen in Kyoto', 'https://ramen.example/kyoto'),
        tab('t4', 'Extensions', 'chrome://extensions/'),
      ],
    },
  ],
});

const LINES = [
  'https://ryokan.example/gion | Ryokan near Gion',
  'https://bus.example/pass | Kyoto bus pass',
  'https://ramen.example/kyoto | Best ramen in Kyoto',
  'chrome://extensions/ | Extensions',
];

const readClipboard = (page: Page) =>
  page.evaluate(() => navigator.clipboard.readText());

// Copy all links from the session's ⋮, and wait for this copy to land.
async function copyAll(page: Page) {
  await page.evaluate(() => navigator.clipboard.writeText('(not yet)'));
  await sessionHeaderMenu(page).click();
  await page.getByRole('menuitem', { name: 'Copy all links' }).click();
  await expect.poll(() => readClipboard(page)).not.toBe('(not yet)');
}

// Pastes into a rich and a plain box on a page of its own.
async function paste(page: Page) {
  const target = await page.context().newPage();
  await target.goto(
    'data:text/html,<div id="rich" contenteditable="true"></div><textarea id="plain" rows="30" cols="80"></textarea>'
  );
  await target.locator('#rich').click();
  await target.keyboard.press(PASTE);
  const rich = await target.locator('#rich').evaluate((el) => ({
    anchors: [...el.querySelectorAll('a')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]),
    text: (el as HTMLElement).innerText,
  }));
  await target.locator('#plain').click();
  await target.keyboard.press(PASTE);
  const plain = await target.locator('#plain').inputValue();
  await target.close();
  return { plain, rich };
}

const toasts = (page: Page) => page.locator('[data-toast]:not([aria-hidden])');
const dialog = (page: Page) =>
  page.getByRole('dialog', { name: 'Edit copied links' });

// The text view, behind Edit as text (KAN-1051 C2: the dialog opens on a list).
// The dialog takes no pointer while it rises (dialogRiseCss): wait it out before a press.
async function risen(page: Page) {
  await expect(dialog(page)).toBeVisible();
  await page.waitForFunction(() =>
    document.getAnimations().every((a) => a.playState !== 'running')
  );
}

async function asText(page: Page) {
  await dialog(page).getByRole('button', { name: 'Edit as text' }).click();
}

const titles = (page: Page) =>
  dialog(page).getByRole('textbox', { name: 'Link title' });

async function openApp(page: Page, extensionId: string) {
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(page.getByText('Ryokan near Gion').first()).toBeVisible();
}

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await seedSessions(context, {
    ...buildContainer([SAVED]),
    selectedTabGroupId: 'S1',
  });
});

test('as text: delete a line, add a note, Copy: the note pastes as text and the kept links as links', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page)).toBeVisible();
  await asText(page);
  const box = dialog(page).getByRole('textbox');
  await expect(box).toHaveValue(LINES.join('\n'));
  await expect(toasts(page)).toHaveCount(0);

  const edited = [
    "Reading for Friday's review:",
    LINES[0],
    LINES[2],
    LINES[3],
  ].join('\n');
  await box.fill(edited);
  await dialog(page).getByRole('button', { name: 'Copy 3 links' }).click();

  await expect(dialog(page)).toBeHidden();
  await expect(toasts(page).getByText('3 links copied.')).toBeVisible();
  await expect.poll(() => readClipboard(page)).toBe(edited);
  const { plain, rich } = await paste(page);
  expect(plain).toBe(edited);
  expect(rich.anchors).toEqual([
    ['Ryokan near Gion', 'https://ryokan.example/gion'],
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
  ]);
  expect(rich.text).toContain("Reading for Friday's review:");
  expect(rich.text).toContain('Extensions (chrome://extensions/)');
});

test('With headings: an unedited Copy pastes one link per web tab', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  const copied = await readClipboard(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await asText(page);
  await expect(dialog(page).getByRole('textbox')).toHaveValue(copied);
  await dialog(page).getByRole('button', { name: 'Copy 4 links' }).click();

  await expect(dialog(page)).toBeHidden();
  const { plain, rich } = await paste(page);
  expect(plain).toBe(copied);
  expect(rich.anchors).toEqual([
    ['Ryokan near Gion', 'https://ryokan.example/gion'],
    ['Kyoto bus pass', 'https://bus.example/pass'],
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
  ]);
  expect(rich.text.startsWith('Kyoto trip')).toBe(true);
});

test('Escape closes the dialog and leaves the other toast up', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await copyAll(page);
  await expect(toasts(page)).toHaveCount(2);
  await toasts(page).last().getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page)).toBeVisible();
  await expect(toasts(page)).toHaveCount(1);

  await page.keyboard.press('Escape');

  await expect(dialog(page)).toBeHidden();
  await expect(toasts(page)).toHaveCount(1);
});

test('Cancel leaves the clipboard as the copy left it', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await dialog(page)
    .getByRole('textbox', { name: 'Link title' })
    .first()
    .fill('Something else');
  await dialog(page).getByRole('button', { name: 'Cancel' }).click();

  await expect(dialog(page)).toBeHidden();
  expect(await readClipboard(page)).toBe(LINES.join('\n'));
});

test('the list: With headings, an untouched Copy writes exactly what was copied', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  const copied = await readClipboard(page);
  await page.evaluate(() => navigator.clipboard.writeText('(not yet)'));
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await dialog(page).getByRole('button', { name: 'Copy 4 links' }).click();
  await expect.poll(() => readClipboard(page)).toBe(copied);
});

// His note on the demo (11-30): switching to text must not resize the dialog.
test('Edit as text and Edit as list keep the dialog the same size', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  const size = async () => {
    const b = (await dialog(page).boundingBox())!;
    return [Math.round(b.width), Math.round(b.height)];
  };
  const list = await size();
  await asText(page);
  expect(await size()).toEqual(list);
  // Changed text hides the switch in place: the title row keeps its height.
  await dialog(page).getByRole('textbox').fill('changed');
  expect(await size()).toEqual(list);
  await dialog(page).getByRole('button', { name: 'Reset' }).click();
  await dialog(page).getByRole('button', { name: 'Edit as list' }).click();
  expect(await size()).toEqual(list);
});

// KAN-1051 H1. The list edits the copy: rename, remove, a note; the switch; text.
test('the list: rename, remove and a note, then Copy pastes them', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  await titles(page).nth(0).fill('Ryokan');
  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .click();
  await dialog(page).getByRole('button', { name: 'Add a note' }).click();
  await expect(
    dialog(page).getByRole('textbox', { name: 'Note' })
  ).toBeFocused();
  await page.keyboard.type('For Friday:');

  await dialog(page).getByRole('button', { name: 'Copy 3 links' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect
    .poll(() => readClipboard(page))
    .toBe(
      [
        'For Friday:',
        'https://ryokan.example/gion | Ryokan',
        'https://ramen.example/kyoto | Best ramen in Kyoto',
        'chrome://extensions/ | Extensions',
      ].join('\n')
    );
  const { rich } = await paste(page);
  expect(rich.anchors).toEqual([
    ['Ryokan', 'https://ryokan.example/gion'],
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
  ]);
  expect(rich.text).toContain('For Friday:');

  // The new toast's Edit reopens the edit: the note and the removal are there.
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await expect(dialog(page).getByRole('textbox', { name: 'Note' })).toHaveValue(
    'For Friday:'
  );
  await expect(titles(page)).toHaveCount(3);
});

test('the list: With headings counts follow a removal, in the list and in the paste', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  await expect(dialog(page).getByText('1 Window · 4 Tabs')).toBeVisible();
  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .click();
  await expect(dialog(page).getByText('1 Window · 3 Tabs')).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Copy 3 links' }).click();
  await expect.poll(() => readClipboard(page)).toContain('1 Window · 3 Tabs');
  expect(await readClipboard(page)).not.toContain('bus.example');
});

test('the switch: Links only and back keeps the edits, and Copy writes the switched layout', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, {
    foldSavedSessionInTabView: false,
    copyLinksLayout: 'with-headings',
  });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  await titles(page).nth(0).fill('Ryokan');
  await dialog(page)
    .getByRole('button', { name: 'Links only', exact: true })
    .click();
  await expect(dialog(page).getByText('Kyoto trip')).toHaveCount(0);
  await expect(titles(page).nth(0)).toHaveValue('Ryokan');
  await dialog(page).getByRole('button', { name: 'Copy 4 links' }).click();
  await expect
    .poll(() => readClipboard(page))
    .toBe(
      ['https://ryokan.example/gion | Ryokan', ...LINES.slice(1)].join('\n')
    );
});

test('as text: anything pasted over it is copied as typed, and that toast has no Edit', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  await asText(page);
  await dialog(page).getByRole('textbox').fill('groceries\nmilk, eggs');
  await expect(
    dialog(page).getByRole('button', { name: 'Edit as list' })
  ).toHaveCount(0);
  await dialog(page).getByRole('button', { name: 'Copy', exact: true }).click();
  await expect.poll(() => readClipboard(page)).toBe('groceries\nmilk, eggs');
  await expect(toasts(page).getByText('Text copied.')).toBeVisible();
  await expect(toasts(page).getByRole('button', { name: 'Edit' })).toHaveCount(
    0
  );
});

// KAN-1055. The dialog's own Undo and Redo, by button and by key.
test('undo: × then ↶ brings the link back, ↷ takes it away, and Copy writes what the list shows', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);
  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  const undoButton = dialog(page).getByRole('button', { name: 'Undo' });
  const redoButton = dialog(page).getByRole('button', { name: 'Redo' });
  await expect(undoButton).toHaveAttribute('aria-disabled', 'true');

  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .click();
  await expect(titles(page)).toHaveCount(3);
  await undoButton.click();
  await expect(titles(page)).toHaveCount(4);
  await expect(titles(page).nth(1)).toHaveValue('Kyoto bus pass');
  await redoButton.click();
  await expect(titles(page)).toHaveCount(3);
  await undoButton.click();

  await dialog(page).getByRole('button', { name: 'Copy 4 links' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => readClipboard(page)).toBe(LINES.join('\n'));
});

test('undo: ⌘Z and ⇧⌘Z take a removal back and forth; in a title they undo its typing only', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);
  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);

  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .click();
  await expect(titles(page)).toHaveCount(3);
  await page.keyboard.press('ControlOrMeta+z');
  await expect(titles(page)).toHaveCount(4);
  // The restored row's × has the focus, so the next key acts on the dialog again.
  await expect(
    dialog(page).getByRole('button', { name: 'Remove Kyoto bus pass' })
  ).toBeFocused();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await expect(titles(page)).toHaveCount(3);
  // The redo took the focused row away: focus stays in the dialog, so the next key still works.
  await page.keyboard.press('ControlOrMeta+z');
  await expect(titles(page)).toHaveCount(4);

  // In a field, ⌘Z is the field's: the typing goes, the rows stay.
  await titles(page).nth(0).click();
  await titles(page).nth(0).press('End');
  await page.keyboard.type('!!');
  await expect(titles(page).nth(0)).toHaveValue('Ryokan near Gion!!');
  await page.keyboard.press('ControlOrMeta+z');
  await expect(titles(page).nth(0)).toHaveValue('Ryokan near Gion');
  await expect(titles(page)).toHaveCount(4);
});
