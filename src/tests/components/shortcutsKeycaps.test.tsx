import { describe, expect, test } from 'vitest';

import en from '../../../public/locales/en/translation.json';
import {
  UNSET_WAY,
  wayParts,
  wayPlainText,
} from '../../components/settings/rightpane/shortcuts/keycaps';
import { WayLine } from '../../components/settings/rightpane/shortcuts/WayLine';
import { SHORTCUT_TASKS } from '../../components/settings/rightpane/shortcuts/shortcutsContent';
import type { CommandShortcuts } from '../../hooks/useCommandShortcuts';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1066. A way is an i18n key whose English may hold {token} keycaps, drawn per platform.

const cmds = (full: string, compact = ''): CommandShortcuts => ({
  _execute_action: '',
  'open-full-view': full,
  'open-compact-view': compact,
});

const allWays = SHORTCUT_TASKS.flatMap((task) =>
  task.items.flatMap((item) => item.ways)
);

describe('wayParts', () => {
  test('{copy} is Option on a Mac and Ctrl elsewhere', () => {
    const text = 'Hold {copy} as you start the drag';
    expect(wayParts(text, true, cmds(''))).toEqual([
      { text: 'Hold ' },
      { cap: '⌥' },
      { text: ' as you start the drag' },
    ]);
    expect(wayParts(text, false, cmds(''))).toEqual([
      { text: 'Hold ' },
      { cap: 'Ctrl' },
      { text: ' as you start the drag' },
    ]);
  });

  test('every named token has a Mac and an other form', () => {
    const caps = (isMac: boolean) =>
      wayParts('{mod}{copy}{alt}{shift}{backspace}{menu}', isMac, cmds(''));
    expect(caps(true)).toEqual(
      ['⌘', '⌥', '⌥', '⇧', '⌫', '⋮'].map((cap) => ({ cap }))
    );
    expect(caps(false)).toEqual(
      ['Ctrl', 'Ctrl', 'Alt', 'Shift', 'Backspace', '⋮'].map((cap) => ({ cap }))
    );
  });

  test('any other token draws as written', () => {
    expect(wayParts('{Enter} saves, {/} and {↓}', true, cmds(''))).toEqual([
      { cap: 'Enter' },
      { text: ' saves, ' },
      { cap: '/' },
      { text: ' and ' },
      { cap: '↓' },
    ]);
  });

  test('a Chrome command draws the binding Chrome has, one cap per key', () => {
    const text = '{cmd:open-full-view} anywhere in Chrome';
    expect(wayParts(text, true, cmds('⌥⇧G'))).toEqual([
      { cap: '⌥' },
      { cap: '⇧' },
      { cap: 'G' },
      { text: ' anywhere in Chrome' },
    ]);
    expect(wayParts(text, false, cmds('Alt+Shift+G'))).toEqual([
      { cap: 'Alt' },
      { cap: 'Shift' },
      { cap: 'G' },
      { text: ' anywhere in Chrome' },
    ]);
  });

  test('a cleared command turns the whole way into one unset part, words and all', () => {
    expect(
      wayParts('Press {cmd:open-full-view} anywhere in Chrome', true, cmds(''))
    ).toEqual([{ unset: true }]);
    // Any one cleared command is enough, even beside a bound one.
    expect(
      wayParts(
        '{cmd:open-full-view} or {cmd:open-compact-view}',
        true,
        cmds('Alt+F', '')
      )
    ).toEqual([{ unset: true }]);
  });

  test('a cleared command is unset, and the compact command reads its own binding', () => {
    expect(wayParts('{cmd:open-full-view}', true, cmds(''))).toEqual([
      { unset: true },
    ]);
    expect(
      wayParts('{cmd:open-compact-view}', true, cmds('', 'Alt+Shift+C'))
    ).toEqual([{ cap: 'Alt' }, { cap: 'Shift' }, { cap: 'C' }]);
  });

  test('before Chrome has answered a command token yields nothing, so Not set never flashes', () => {
    expect(
      wayParts('{cmd:open-full-view} anywhere in Chrome', true, undefined)
    ).toEqual([{ text: ' anywhere in Chrome' }]);
  });

  test('an unclosed brace stays plain text', () => {
    expect(wayParts('a { b', true, cmds(''))).toEqual([{ text: 'a { b' }]);
  });
});

describe('wayPlainText', () => {
  test('puts a space between caps, no braces', () => {
    expect(wayPlainText('{mod}{Z}', true, cmds(''))).toBe('⌘ Z');
    expect(wayPlainText('{mod}{Z}', false, cmds(''))).toBe('Ctrl Z');
  });

  test('keeps the words around caps as they are', () => {
    expect(
      wayPlainText('Hold {copy} as you start the drag', false, cmds(''))
    ).toBe('Hold Ctrl as you start the drag');
  });

  test('a way with a cleared command reads as the label alone, not as a broken sentence', () => {
    const label = en[UNSET_WAY];
    const text = '{cmd:open-compact-view} anywhere in Chrome. Press it again.';
    expect(wayPlainText(text, true, cmds(''), label)).toBe(label);
    expect(wayPlainText(text, true, cmds(''), label)).not.toContain('anywhere');
  });

  test('a command with no answer yet adds nothing', () => {
    expect(
      wayPlainText('{cmd:open-full-view} anywhere in Chrome', true, undefined)
    ).toBe('anywhere in Chrome');
  });
});

describe('WayLine', () => {
  test('draws a way with a cleared command as the Not set line, no keys', async () => {
    await renderWithProviders(
      <WayLine
        text="Press {cmd:open-full-view} anywhere in Chrome"
        isMac
        commands={cmds('')}
      />
    );
    expect(document.body.textContent).toBe(en[UNSET_WAY]);
    expect(document.body.textContent).not.toContain('anywhere');
    expect(document.querySelectorAll('kbd')).toHaveLength(0);
  });

  test('draws one kbd per key of a bound command', async () => {
    await renderWithProviders(
      <WayLine
        text="Press {cmd:open-full-view} anywhere in Chrome"
        isMac
        commands={cmds('⌥⇧G')}
      />
    );
    expect(
      [...document.querySelectorAll('kbd')].map((k) => k.textContent)
    ).toEqual(['⌥', '⇧', 'G']);
  });
});

describe('SHORTCUT_TASKS', () => {
  test('every heading, item and way is an en key spelled as its value', () => {
    const strings = SHORTCUT_TASKS.flatMap((task) => [
      task.heading,
      ...task.items.flatMap((item) => [
        item.what,
        ...item.ways.map((way) => way.text),
      ]),
    ]);
    const wrong = strings.filter(
      (s) => (en as Record<string, string>)[s] !== s
    );
    expect(wrong).toEqual([]);
  });

  test('redo is one cap set on a Mac and Ctrl+Y or Ctrl+Shift+Z elsewhere', () => {
    const redo = allWays.filter((w) => w.text.includes('{shift}{Z}'));
    expect(redo).toEqual([
      { text: '{mod}{shift}{Z}', view: 'both', platform: 'mac' },
      {
        text: '{mod}{Y} or {mod}{shift}{Z}',
        view: 'both',
        platform: 'other',
      },
    ]);
  });

  test('the first save way of each scope item exists once per Default save', () => {
    const save = SHORTCUT_TASKS.find((task) => task.heading === 'Save');
    for (const what of ['All open windows', 'The current window']) {
      const item = save?.items.find((i) => i.what === what);
      const scopes = item?.ways
        .filter((w) => w.defaultSave !== undefined)
        .map((w) => w.defaultSave)
        .sort();
      expect(scopes).toEqual(['all-windows', 'current-window']);
    }
  });

  // Each way that quotes a ⋮ menu item, with the t() keys the app's menu really uses
  // (read from the component that renders it). The quoted labels must be those keys' en values.
  const MENU_KEYS: Record<string, string[]> = {
    '{menu} › Open in new window': ['Open in new window'],
    '{menu} has the other choice: Open in this window, or Open in new window': [
      'Open in this window',
      'Open in new window',
    ],
    '{menu} next to Save › Save all open windows as a session': [
      'Save every open window as a session',
    ],
    '{menu} next to Save › Save current window as a session': [
      'Save current window as a session',
    ],
    '{menu} › Replace with current window': ['Replace with current window'],
    '{menu} › Rename': ['Rename'],
    '{menu} › Delete window or Delete tab group': [
      'Delete window',
      'Delete tab group',
    ],
    '{menu} › Delete session': ['Delete session'],
    'Click × on a tab, or {menu} › Close window or Close group': [
      'Close window',
      'Close group',
    ],
    '{menu} › Sort tabs by site': ['Sort tabs by site'],
    // Quote no fixed label: the item reads "Remove N duplicate tabs", and this one describes.
    '{menu} › Remove duplicate tabs': [],
    '{menu} has the other choice: Open session in this window, or in a new window':
      [],
    '{menu} › Copy all links': ['Copy all links'],
    '{menu} › Save as PDF…': ['Save session as PDF'],
  };

  test('every label quoted after the menu is an en value of a key the app uses', () => {
    const dict = en as Record<string, string>;
    const unchecked: string[] = [];
    const wrong: string[] = [];
    for (const { text } of allWays) {
      if (!text.includes('{menu}')) continue;
      const keys = MENU_KEYS[text];
      if (keys === undefined) {
        unchecked.push(text);
        continue;
      }
      const labels = keys.map((key) => dict[key]);
      const quoted = text.slice(text.lastIndexOf('›') + 1).trim();
      for (const label of labels) {
        if (!quoted.includes(label)) wrong.push(`${text} lacks "${label}"`);
      }
      // Nothing quoted beyond the real labels (joined by "or"), bar "× on a tab, or".
      const rest = labels.reduce((t, l) => t.replace(l, ''), quoted).trim();
      if (
        keys.length > 0 &&
        !/^(or\s*)*$/.test(
          rest
            .replace(
              /,|whichever Open doesn't do|\{menu\} has the other choice:/g,
              ''
            )
            .trim()
        )
      )
        wrong.push(`${text} quotes more than ${labels.join(' / ')}`);
    }
    expect({ unchecked, wrong }).toEqual({ unchecked: [], wrong: [] });
  });
});

// KAN-1079. Spaced keycaps.
describe('WayLine spacing', () => {
  test('a "-" right after a key reads as a space: ⌘ click', async () => {
    const { container } = await renderWithProviders(
      <WayLine text="{mod}-click it" isMac commands={cmds('')} />
    );
    expect(container.textContent).toBe('⌘ click it');
  });

  test('so does a "+": ⌘ clic, as es, fr, it, pt, ja, ko, ru, zh write it', async () => {
    const { container } = await renderWithProviders(
      <WayLine
        text="Clic central o {mod}+clic en ella"
        isMac
        commands={cmds('')}
      />
    );
    expect(container.textContent).toBe('Clic central o ⌘ clic en ella');
  });

  test('a "-" with no key before it stays', async () => {
    const { container } = await renderWithProviders(
      <WayLine text="Middle-click it" isMac commands={cmds('')} />
    );
    expect(container.textContent).toBe('Middle-click it');
  });

  test('each › is its own dimmed mark between spaces', async () => {
    const { container } = await renderWithProviders(
      <WayLine text="Settings › Sessions" isMac commands={cmds('')} />
    );
    expect(container.textContent).toBe('Settings › Sessions');
    const marks = [...container.querySelectorAll('span')].filter(
      (s) => s.textContent === '›'
    );
    expect(marks).toHaveLength(1);
    expect(getComputedStyle(marks[0]).opacity).toBe('0.7');
  });
});
