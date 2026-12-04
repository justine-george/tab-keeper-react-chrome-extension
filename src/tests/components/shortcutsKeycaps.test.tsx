import { describe, expect, test } from 'vitest';
import { screen } from '@testing-library/react';

import en from '../../../public/locales/en/translation.json';
import {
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
    expect(wayParts(text, true, cmds('⌥⇧F'))).toEqual([
      { cap: '⌥' },
      { cap: '⇧' },
      { cap: 'F' },
      { text: ' anywhere in Chrome' },
    ]);
    expect(wayParts(text, false, cmds('Alt+Shift+F'))).toEqual([
      { cap: 'Alt' },
      { cap: 'Shift' },
      { cap: 'F' },
      { text: ' anywhere in Chrome' },
    ]);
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

  test('a command with no answer yet adds nothing', () => {
    expect(
      wayPlainText('{cmd:open-full-view} anywhere in Chrome', true, undefined)
    ).toBe('anywhere in Chrome');
  });
});

describe('WayLine', () => {
  test('draws caps as kbd and a cleared command as Not set', async () => {
    await renderWithProviders(
      <WayLine
        text="{cmd:open-full-view} anywhere in Chrome"
        isMac
        commands={cmds('')}
      />
    );
    expect(screen.getByText('Not set')).toBeTruthy();
    expect(document.querySelectorAll('kbd')).toHaveLength(0);
  });

  test('draws one kbd per key of a bound command', async () => {
    await renderWithProviders(
      <WayLine
        text="{cmd:open-full-view} anywhere in Chrome"
        isMac
        commands={cmds('⌥⇧F')}
      />
    );
    expect(
      [...document.querySelectorAll('kbd')].map((k) => k.textContent)
    ).toEqual(['⌥', '⇧', 'F']);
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
        text: '{mod}{Y}, or {mod}{shift}{Z}',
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

  test('a menu way names the labels the app really has', () => {
    const texts = allWays.map((w) => w.text);
    expect(texts).toContain(
      '{menu} next to Save › Save all open windows as a session'
    );
    expect(texts).toContain(
      '{menu} next to Save › Save current window as a session'
    );
    expect(texts).toContain(
      "{menu} › Open in this window or Open in new window, whichever Open doesn't do"
    );
  });
});
