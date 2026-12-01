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

// KAN-1051 C2. The list: rename, remove, a note, a drag; what pastes follows it.
test('the list: rename, remove, add a note and drag, then Copy pastes them in that order', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  await expect(titles(page)).toHaveCount(4);

  await titles(page).nth(0).fill('Ryokan');
  await dialog(page)
    .getByRole('button', { name: 'Remove Kyoto bus pass' })
    .click();
  await dialog(page).getByRole('button', { name: 'Add a note' }).click();
  await expect(
    dialog(page).getByRole('textbox', { name: 'Note' })
  ).toBeFocused();
  await page.keyboard.type('For Friday:');

  // Drag the ramen row above the ryokan row: the app's drag card shows on the way.
  const handle = dialog(page).getByRole('button', {
    name: 'Move Best ramen in Kyoto',
    exact: true,
  });
  const from = (await handle.boundingBox())!;
  const to = (await titles(page).nth(0).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  for (let k = 1; k <= 8; k++)
    await page.mouse.move(
      from.x + from.width / 2,
      from.y + from.height / 2 + ((to.y - from.y) * k) / 8
    );
  await expect(page.locator('[data-copy-edit-card]')).toBeVisible();
  await expect(dialog(page).locator('[data-landing-slot]')).toBeVisible();
  await page.mouse.up();
  await expect(page.locator('[data-copy-edit-card]')).toHaveCount(0);

  const edited = [
    'For Friday:',
    'https://ramen.example/kyoto | Best ramen in Kyoto',
    'https://ryokan.example/gion | Ryokan',
    'chrome://extensions/ | Extensions',
  ].join('\n');
  await dialog(page).getByRole('button', { name: 'Copy 3 links' }).click();
  await expect(dialog(page)).toBeHidden();
  await expect.poll(() => readClipboard(page)).toBe(edited);
  const { rich } = await paste(page);
  expect(rich.anchors).toEqual([
    ['Best ramen in Kyoto', 'https://ramen.example/kyoto'],
    ['Ryokan', 'https://ryokan.example/gion'],
  ]);
  expect(rich.text).toContain('For Friday:');
});

test('the list: ⌥↓ moves a row, and the handle keeps the focus', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  const handle = dialog(page).getByRole('button', {
    name: 'Move Ryokan near Gion',
    exact: true,
  });
  await handle.focus();
  await page.keyboard.press('Alt+ArrowDown');
  await expect(titles(page).nth(1)).toHaveValue('Ryokan near Gion');
  await expect(handle).toBeFocused();
});

test('the list: Escape mid-drag puts the row back and keeps the dialog open', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  const from = (await dialog(page)
    .getByRole('button', { name: 'Move Ryokan near Gion', exact: true })
    .boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, from.y + 90, { steps: 6 });
  // The drag is on: its card is at the pointer.
  await expect(page.locator('[data-copy-edit-card]')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.mouse.up();

  await expect(dialog(page)).toBeVisible();
  await expect(titles(page).nth(0)).toHaveValue('Ryokan near Gion');
});

// KAN-1051 C2 review: the drag past the dialog, its card, the drop, a long list.
test('the list: a drag down past the dialog shows the whole card, lands last, and the rows do not jump', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  const page = await context.newPage();
  await openApp(page, extensionId);

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  const from = (await dialog(page)
    .getByRole('button', { name: 'Move Ryokan near Gion', exact: true })
    .boundingBox())!;
  const box = (await dialog(page).boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, box.y + box.height + 60, { steps: 10 });

  // The card is drawn whole below the dialog, and the dialog grew no scroll.
  const card = (await page.locator('[data-copy-edit-card]').boundingBox())!;
  expect(card.y).toBeGreaterThan(box.y + box.height);
  expect(
    await dialog(page).evaluate((d) => d.scrollHeight - d.clientHeight)
  ).toBe(0);

  await page.mouse.up();
  // Nothing animates after the drop: the rows already stood where they land.
  expect(
    await dialog(page).evaluate(
      (d) =>
        d
          .getAnimations({ subtree: true })
          .filter(
            (a) =>
              (a.effect as KeyframeEffect | null)?.target instanceof
              HTMLLIElement
          ).length
    )
  ).toBe(0);
  await expect(titles(page).nth(3)).toHaveValue('Ryokan near Gion');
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

test('the list: holding a drag at its bottom edge keeps scrolling it', async ({
  context,
  extensionId,
}) => {
  await seedSettings(context, { foldSavedSessionInTabView: false });
  await seedSessions(context, {
    ...buildContainer([
      buildSession({
        tabGroupId: 'L1',
        title: 'Long read',
        windowCount: 1,
        tabCount: 30,
        isSelected: true,
        windows: [
          {
            windowId: 'lw',
            windowHeight: 1080,
            windowWidth: 1920,
            windowOffsetTop: 0,
            windowOffsetLeft: 0,
            tabCount: 30,
            title: '',
            tabs: Array.from({ length: 30 }, (_, i) =>
              tab(`l${i}`, `Chapter ${i + 1}`, `https://book.example/${i + 1}`)
            ),
          },
        ],
      }),
    ]),
    selectedTabGroupId: 'L1',
  });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1500, height: 820 });
  await page.goto(`chrome-extension://${extensionId}/index.html?view=tab`);
  await expect(
    page.getByText('Chapter 1', { exact: true }).first()
  ).toBeVisible();

  await copyAll(page);
  await toasts(page).getByRole('button', { name: 'Edit' }).click();
  await risen(page);
  const list = dialog(page).getByRole('list');
  const edge = (await list.boundingBox())!;
  const from = (await dialog(page)
    .getByRole('button', { name: 'Move Chapter 1', exact: true })
    .boundingBox())!;
  await page.mouse.move(from.x + 4, from.y + 4);
  await page.mouse.down();
  await page.mouse.move(from.x + 4, edge.y + edge.height - 6, { steps: 8 });
  const before = await list.evaluate((el) => el.scrollTop);
  await page.waitForTimeout(600);
  // Held still: the list kept travelling.
  expect(await list.evaluate((el) => el.scrollTop)).toBeGreaterThan(
    before + 60
  );
  await page.keyboard.press('Escape');
  await page.mouse.up();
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
  await dialog(page).getByRole('button', { name: 'Edit as list' }).click();
  expect(await size()).toEqual(list);
});
