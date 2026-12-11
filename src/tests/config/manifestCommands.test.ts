import { describe, expect, test } from 'vitest';

import manifest from '../../../public/manifest.json';

// KAN-1025. A key for each view: Chrome's shortcuts page shows each command's
// description, so it is localized, and it reuses the app's own button text.

type Messages = Record<string, { message: string; description?: string }>;

const messageFiles = import.meta.glob('/public/_locales/*/messages.json', {
  import: 'default',
  eager: true,
}) as Record<string, Messages>;
const translationFiles = import.meta.glob(
  '/public/locales/*/translation.json',
  {
    import: 'default',
    eager: true,
  }
) as Record<string, Record<string, string>>;

// Chrome's folder names against the app's (manifestLocales.test.ts).
const APP_CODE: Record<string, string> = {
  pt_BR: 'pt',
  zh_CN: 'zh',
  zh_TW: 'zh-TW',
};

const folderOf = (path: string) => path.split('/')[3];
const translations = new Map(
  Object.entries(translationFiles).map(([path, t]) => [folderOf(path), t])
);
const locales = Object.entries(messageFiles).map(
  ([path, messages]) => [folderOf(path), messages] as const
);

const commands: Record<
  string,
  {
    suggested_key?: { default: string; mac?: string; chromeos?: string };
    description?: string;
  }
> = manifest.commands;

describe('the shortcut commands (KAN-1025)', () => {
  // KAN-1109. Chrome keeps Alt+Shift+C for tab groups on Windows and Linux; ChromeOS keeps Alt+Shift+M for Files.
  test('open-compact-view suggests ⌥⇧C on Mac and ChromeOS, Alt+Shift+M elsewhere', () => {
    expect(commands['open-compact-view']).toEqual({
      suggested_key: {
        default: 'Alt+Shift+M',
        mac: 'Alt+Shift+C',
        chromeos: 'Alt+Shift+C',
      },
      description: '__MSG_cmdOpenCompactView__',
    });
  });

  test('open-full-view suggests ⌥⇧G', () => {
    expect(commands['open-full-view']).toEqual({
      suggested_key: { default: 'Alt+Shift+G' },
      description: '__MSG_cmdOpenFullView__',
    });
  });

  // Demo follow-up (his pick): no default key for the toolbar action; one key per view instead.
  test('_execute_action suggests no key', () => {
    expect(commands._execute_action).toBeDefined();
    expect(commands._execute_action?.suggested_key).toBeUndefined();
  });

  test('only the two view commands suggest a key', () => {
    const suggesting = Object.entries(commands)
      .filter(([, c]) => c.suggested_key)
      .map(([name]) => name)
      .sort();
    expect(suggesting).toEqual(['open-compact-view', 'open-full-view']);
  });

  // KAN-1108. Chrome takes our key before the page sees it, so a key an editor uses stops working there.
  // ⌥⇧F shipped in 2.7.0 and did that to Apps Script's Format document.
  test.each([
    ['Alt+Shift+F', 'Format document in Apps Script and VS Code for the Web'],
    [
      'Alt+Shift+I',
      'cursors at line ends in Apps Script and VS Code for the Web',
    ],
    ['Alt+Shift+A', 'block comment in Apps Script and VS Code for the Web'],
    [
      'Alt+Shift+K',
      'the list of sheets in Google Sheets, small caps in Google Docs',
    ],
    ['Alt+Shift+S', 'the sheet menu in Google Sheets'],
    ['Alt+Shift+Q', 'quicksum in Google Sheets'],
  ])('no command suggests %s: %s', (key) => {
    const keys = Object.values(commands).map((c) => c.suggested_key?.default);
    expect(keys).not.toContain(key);
  });

  // KAN-1109. Chrome never gives out its own keys (accelerator_table.cc, 156); `default` is Windows' and Linux's.
  test('no default key is one of Chrome’s own on Windows or Linux', () => {
    const chromes = 'ABCINPRTWXZ'.split('').map((k) => `Alt+Shift+${k}`);
    for (const { suggested_key } of Object.values(commands))
      expect(chromes).not.toContain(suggested_key?.default);
  });

  // Chrome refuses more than four suggested keys.
  test('at most four commands suggest a key', () => {
    const suggesting = Object.values(commands).filter((c) => c.suggested_key);
    expect(suggesting.length).toBeLessThanOrEqual(4);
  });

  test('all 13 locales are checked', () => {
    expect(locales).toHaveLength(13);
  });

  test.each(locales)(
    '%s names both commands as the app names its buttons',
    (folder, messages) => {
      const app = translations.get(APP_CODE[folder] ?? folder);
      expect(app, `no app translation for ${folder}`).toBeDefined();
      const compact = app?.['Open compact view'] ?? '';
      const full = app?.['Open full view'] ?? '';
      expect(compact.trim()).not.toBe('');
      expect(full.trim()).not.toBe('');
      expect(messages.cmdOpenCompactView?.message).toBe(compact);
      expect(messages.cmdOpenFullView?.message).toBe(full);
    }
  );
});
