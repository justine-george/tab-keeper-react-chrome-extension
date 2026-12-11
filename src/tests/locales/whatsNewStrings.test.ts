import { describe, expect, test } from 'vitest';

import { WHATS_NEW } from '../../utils/constants/whatsNew';
import { localeDicts } from '../setup/localeT';

// KAN-861. What's new's words in every locale; each body names the labels on screen.

const locales = localeDicts;
const en = locales.find(([lang]) => lang === 'en')![1];

const KEYED = [
  'WhatsNewViewKeysTitle',
  'WhatsNewViewKeysBody',
  'WhatsNewViewKeysUnsetBody',
  'WhatsNewCopyDragTitle',
  'WhatsNewCopyDragBody',
  'WhatsNewFullViewKeyTitle',
  'WhatsNewFullViewKeyBody',
];
const placeholders = (text: string) =>
  [...text.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();

const VERSION_TITLE = "What's new in Tab Keeper {{version}}";
const KEYS = [
  VERSION_TITLE,
  "What's new in Tab Keeper",
  'Open Settings',
  ...WHATS_NEW.flatMap((r) =>
    r.entries.flatMap((e) => [
      e.titleKey,
      e.bodyKey,
      ...(e.ifViewKeyUnset
        ? [e.ifViewKeyUnset.titleKey, e.ifViewKeyUnset.bodyKey]
        : []),
    ])
  ),
];

describe.each(locales)('%s', (_, dict) => {
  test.each(KEYS)('has %s, non-empty', (key) => {
    expect(dict[key]?.trim()).toBeTruthy();
    expect(key.endsWith(':')).toBe(false);
  });

  test('the version title keeps {{version}}', () => {
    expect(dict[VERSION_TITLE]).toContain('{{version}}');
  });

  test('the Copy links body names With headings and Settings › Sessions as shown', () => {
    const body = dict.WhatsNewCopyLinksBody;
    expect(body).toContain(dict['With headings']);
    expect(body).toContain(`${dict.Settings} › ${dict.Sessions}`);
  });

  test('the Replace body names Replace with current window as shown', () => {
    expect(dict.WhatsNewReplaceWindowBody).toContain(
      dict['Replace with current window']
    );
  });

  test('the duplicates body names the Currently open pane as shown', () => {
    expect(dict.WhatsNewOpenDuplicatesBody).toContain(dict['Open now']);
  });

  test('the open-in-this-window body names This window, Open saved windows and Settings › Sessions as shown', () => {
    const body = dict.WhatsNewOpenInThisWindowBody;
    expect(body).toContain(dict['This window']);
    expect(body).toContain(dict['Open saved windows']);
    expect(body).toContain(`${dict.Settings} › ${dict.Sessions}`);
  });

  test('the skip body names both Skip settings and Settings › Sessions as shown', () => {
    const body = dict.WhatsNewSkipTabsBody;
    expect(body).toContain(dict['Skip duplicates when saving']);
    expect(body).toContain(dict['Skip duplicates when opening']);
    expect(body).toContain(`${dict.Settings} › ${dict.Sessions}`);
  });

  test('the switch body names the Ctrl key as shown', () => {
    expect(dict.WhatsNewSwitchToOpenTabBody).toContain(dict.Ctrl);
  });

  test('the toolbar body names Color, Monochrome and Settings › Display as shown', () => {
    const body = dict.WhatsNewToolbarIconBody;
    expect(body).toContain(dict.ToolbarIconColour);
    expect(body).toContain(dict.ToolbarIconMonochrome);
    expect(body).toContain(`${dict.Settings} › ${dict.Display}`);
  });

  test('the group color body names Currently open as shown', () => {
    expect(dict.WhatsNewGroupColorBody).toContain(dict['Open now']);
  });

  test('the new window body names Open in new window as shown', () => {
    expect(dict.WhatsNewOpenNewWindowBody).toContain(
      dict['Open in new window']
    );
  });

  test('the split view body names Currently open and End split view as shown', () => {
    const body = dict.WhatsNewSplitViewBody;
    expect(body).toContain(dict['Open now']);
    expect(body).toContain(dict['End split view']);
  });

  test('the live new window body names Currently open and New window as shown', () => {
    const body = dict.WhatsNewLiveNewWindowBody;
    expect(body).toContain(dict['Open now']);
    expect(body).toContain(dict.CarryNewWindowTarget);
  });

  test('the undo drop title and body name Currently open, and the body Undo, as shown', () => {
    expect(dict.WhatsNewUndoDropTitle).toContain(dict['Open now']);
    const body = dict.WhatsNewUndoDropBody;
    expect(body).toContain(dict['Open now']);
    expect(body).toContain(dict.Undo);
  });

  test('the bookmarks body names Settings › Import as shown', () => {
    expect(dict.WhatsNewImportBookmarksBody).toContain(
      `${dict.Settings} › ${dict.Import}`
    );
  });

  // KAN-1101. Named as the rail shows them; the sentence puts the page inside Settings, not a path.
  test('the guide body names Settings and Shortcuts & gestures as shown', () => {
    expect(dict.WhatsNewShortcutsBody).toContain(dict.Settings);
    expect(dict.WhatsNewShortcutsBody).toContain(dict['Shortcuts & gestures']);
  });

  test('the full view key body names Change shortcuts as shown', () => {
    expect(dict.WhatsNewFullViewKeyBody).toContain(dict['Change shortcuts']);
  });

  test('the sort body names Your order as shown', () => {
    expect(dict.WhatsNewLiveSortBody).toContain(dict['Your order']);
  });

  // KAN-1101. The dialog fills these with the platform's keys; a dropped or translated one shows raw braces or no key.
  test.each(KEYED)('%s keeps English’s {{keys}}', (key) => {
    expect(placeholders(dict[key] ?? '')).toEqual(placeholders(en[key]));
  });

  test('the fold body names Currently open as shown', () => {
    expect(dict.WhatsNewFoldGroupBody).toContain(dict['Open now']);
  });
});
