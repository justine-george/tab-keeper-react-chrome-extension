import { afterEach, describe, expect, test } from 'vitest';
import { act, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ShortcutsPage } from '../../components/settings/rightpane/shortcuts/ShortcutsPage';
import {
  visibleTasks,
  visibleWays,
} from '../../components/settings/rightpane/shortcuts/visibleWays';
import type { CaptureScope } from '../../utils/functions/capture';
import {
  SHORTCUT_TASKS,
  type ShortcutItem,
  type Way,
} from '../../components/settings/rightpane/shortcuts/shortcutsContent';
import { setDefaultSaveScope } from '../../redux/slices/settingsDataStateSlice';
import en from '../../../public/locales/en/translation.json';
import zh from '../../../public/locales/zh/translation.json';
import { UNSET_WAY } from '../../components/settings/rightpane/shortcuts/keycaps';
import { testI18n } from '../setup/i18nForTests';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1066. The page lists every way, task by task, for the view and platform it is in.

const w = (
  text: string,
  view: Way['view'] = 'both',
  platform: Way['platform'] = 'both',
  defaultSave?: Way['defaultSave']
): Way =>
  defaultSave
    ? { text, view, platform, defaultSave }
    : { text, view, platform };
const itemOf = (what: string, ...ways: Way[]): ShortcutItem => ({ what, ways });
const texts = (
  item: ShortcutItem,
  full: boolean,
  mac = false,
  save: CaptureScope = 'all-windows'
) => visibleWays(item, full, mac, save).map((v) => v.way.text);
const itemNamed = (what: string): ShortcutItem => {
  const found = SHORTCUT_TASKS.flatMap((t) => t.items).find(
    (i) => i.what === what
  );
  if (!found) throw new Error(`no item ${what}`);
  return found;
};

// Lets getPlatformInfo's answer land; the page draws nothing before it.
const settlePlatform = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 0));
  });

afterEach(() => history.replaceState(null, '', '?'));

describe('visibleWays', () => {
  const item = itemOf('x', w('both'), w('f', 'full'), w('c', 'compact'));

  test('in the compact view a full-view way is tagged Full view and a compact way Compact view', () => {
    expect(
      visibleWays(item, false, false, 'all-windows').map((v) => [
        v.way.text,
        v.tag,
      ])
    ).toEqual([
      ['both', null],
      ['f', 'Full view'],
      ['c', 'Compact view'],
    ]);
  });

  test('in the full view a full-view way has no tag and a compact way is gone', () => {
    expect(
      visibleWays(item, true, false, 'all-windows').map((v) => [
        v.way.text,
        v.tag,
      ])
    ).toEqual([
      ['both', null],
      ['f', null],
    ]);
  });

  test('other-platform ways are gone on a Mac and Mac ways are gone elsewhere', () => {
    const it = itemOf(
      'x',
      w('any'),
      w('m', 'both', 'mac'),
      w('o', 'both', 'other')
    );
    expect(texts(it, true, true)).toEqual(['any', 'm']);
    expect(texts(it, true, false)).toEqual(['any', 'o']);
  });

  test('a way tied to Default save shows only while it is that setting', () => {
    const it = itemOf(
      'x',
      w('a', 'both', 'both', 'all-windows'),
      w('c', 'both', 'both', 'current-window'),
      w('n')
    );
    expect(texts(it, true, false, 'all-windows')).toEqual(['a', 'n']);
    expect(texts(it, true, false, 'current-window')).toEqual(['c', 'n']);
  });

  const firstWay = (what: string, save: 'all-windows' | 'current-window') =>
    visibleWays(itemNamed(what), true, false, save)[0].way.text;

  test('Shift+F10 shows on Windows, Linux and ChromeOS only: a Mac has no such key', () => {
    const menus = itemNamed('Menus from the keyboard');
    expect(texts(menus, true, true)).toEqual([]);
    expect(texts(menus, false, true)).toEqual([]);
    expect(texts(menus, true, false)).toEqual([
      '{shift}{F10} opens a row’s menu. Arrows move, {Esc} closes.',
    ]);
  });

  test('the Share task lists sharing only; backup has its own Settings page', () => {
    const share = SHORTCUT_TASKS.find((t) => t.heading === 'Share');
    expect(share?.items.map((i) => i.what)).toEqual([
      'Copy links',
      'Change what you copied',
      'Make a PDF',
    ]);
  });

  test('the Save items swap their first way with Default save', () => {
    expect(firstWay('All open windows', 'all-windows')).toBe(
      'Save, or {Enter} in the name field'
    );
    expect(firstWay('The current window', 'all-windows')).toMatch(/^\{menu\}/);
    expect(firstWay('All open windows', 'current-window')).toMatch(/^\{menu\}/);
    expect(firstWay('The current window', 'current-window')).toBe(
      'Save, or {Enter} in the name field'
    );
  });
});

describe('visibleTasks', () => {
  test('an item with no way left, and a task with no item left, are dropped', () => {
    const tasks = [
      {
        heading: 'A',
        items: [itemOf('kept', w('x')), itemOf('gone', w('c', 'compact'))],
      },
      { heading: 'B', items: [itemOf('gone too', w('c', 'compact'))] },
    ];
    const shown = visibleTasks(tasks, true, false, 'all-windows');
    expect(shown.map((t) => t.heading)).toEqual(['A']);
    expect(shown[0].items.map((i) => i.item.what)).toEqual(['kept']);
  });
});

describe('ShortcutsPage', () => {
  const mac = { seed: { platformOs: 'mac' as const } };

  test('each task heading is a heading element and keys render as kbd', async () => {
    const { container } = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(screen.getByRole('heading', { name: 'Open' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading').length).toBeGreaterThan(5);
    expect(container.querySelectorAll('kbd').length).toBeGreaterThan(10);
  });

  test('shows no Mac glyph when the platform is not a Mac', async () => {
    const { container } = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(container.textContent).not.toMatch(/[⌘⌥⇧⌫]/);
  });

  test('draws nothing until Chrome answers the platform, then the Mac ways', async () => {
    let answer!: (info: chrome.runtime.PlatformInfo) => void;
    const held = new Promise<chrome.runtime.PlatformInfo>((resolve) => {
      answer = resolve;
    });
    const { container } = await renderWithProviders(<ShortcutsPage />, {
      seed: { platformAnswer: held },
    });
    expect(container.querySelectorAll('kbd')).toHaveLength(0);
    expect(container.querySelectorAll('li')).toHaveLength(0);
    expect(screen.getByRole('textbox')).toBeInTheDocument();
    await act(async () => {
      answer({ os: 'mac', arch: 'arm', nacl_arch: 'arm' });
    });
    expect(container.textContent).toMatch(/⌘/);
    expect(container.querySelectorAll('kbd').length).toBeGreaterThan(0);
  });

  test('on a Mac the glyphs are drawn', async () => {
    const { container } = await renderWithProviders(<ShortcutsPage />, mac);
    await settlePlatform();
    expect(container.textContent).toMatch(/⌘/);
  });

  test('off a Mac, Menus from the keyboard lists Shift+F10', async () => {
    const { container } = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(container.textContent).toContain(
      'Menus from the keyboardShiftF10 opens a row’s menu.'
    );
  });

  test('on a Mac, Menus from the keyboard is not listed', async () => {
    const { container } = await renderWithProviders(<ShortcutsPage />, mac);
    await settlePlatform();
    expect(container.textContent).toMatch(/⌘/);
    expect(container.textContent).not.toContain('Menus from the keyboard');
    expect(container.textContent).not.toContain('opens a row’s menu');
  });

  describe('a cleared Chrome command', () => {
    const wayOf = (what: string) =>
      screen
        .getAllByRole('listitem')
        .find((li) => li.firstElementChild?.textContent === what);

    test('en: the whole way reads Not set and points to Quick access, not "Not set anywhere"', async () => {
      history.replaceState(null, '', '?view=tab');
      const { container } = await renderWithProviders(<ShortcutsPage />);
      await settlePlatform();
      expect(wayOf('Open the full view')?.textContent).toContain(en[UNSET_WAY]);
      expect(wayOf('Open the compact view')?.textContent).toContain(
        en[UNSET_WAY]
      );
      expect(container.textContent).not.toContain('Not set anywhere');
      expect(container.textContent).not.toContain('Press it again');
    });

    test('zh: the same, in zh, with no key words left over', async () => {
      history.replaceState(null, '', '?view=tab');
      const { container } = await renderWithProviders(<ShortcutsPage />);
      testI18n.addResourceBundle('zh', 'translation', zh, true, true);
      await act(async () => {
        await testI18n.changeLanguage('zh');
      });
      expect(testI18n.language).toBe('zh');
      await settlePlatform();
      const zhLine = '未设置。请在 设置 › 快速访问 中设置。';
      expect(zh[UNSET_WAY]).toBe(zhLine);
      const li = wayOf(zh['Open the full view'])!;
      expect(li.textContent).toBe(zh['Open the full view'] + zhLine);
      expect(container.textContent).not.toContain('任意位置按');
      await act(async () => {
        await testI18n.changeLanguage('en');
      });
    });
  });

  test('the compact view tags full-view ways; the full view does not', async () => {
    const compact = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(
      within(compact.container).getAllByText('Full view').length
    ).toBeGreaterThan(0);
    compact.unmount();
    history.replaceState(null, '', '?view=tab');
    const full = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(within(full.container).queryAllByText('Full view')).toHaveLength(0);
    expect(within(full.container).queryAllByText('Compact view')).toHaveLength(
      0
    );
  });

  test('the full view does not draw a compact-only way', async () => {
    history.replaceState(null, '', '?view=tab');
    const { container } = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    expect(container.textContent).not.toContain('Switch closes your windows');
  });

  test('Default save swaps which Save item leads with the Save button', async () => {
    history.replaceState(null, '', '?view=tab');
    const { container, store } = await renderWithProviders(<ShortcutsPage />);
    await settlePlatform();
    // An item's ways, as the page reads them.
    const itemText = (what: string) => {
      const li = screen
        .getAllByRole('listitem')
        .find((row) => row.firstElementChild?.textContent === what);
      return li?.textContent ?? '';
    };
    const SAVE_LEADS = 'Save, or Enter in the name field';
    const MENU_LEADS = '⋮ next to Save › Save ';
    expect(container.textContent).toContain(SAVE_LEADS);

    expect(itemText('All open windows')).toContain(SAVE_LEADS);
    expect(itemText('The current window')).toContain(MENU_LEADS);
    expect(itemText('The current window')).not.toContain(SAVE_LEADS);

    act(() => {
      store.dispatch(setDefaultSaveScope('current-window'));
    });
    expect(itemText('The current window')).toContain(SAVE_LEADS);
    expect(itemText('All open windows')).toContain(MENU_LEADS);
    expect(itemText('All open windows')).not.toContain(SAVE_LEADS);

    act(() => {
      store.dispatch(setDefaultSaveScope('all-windows'));
    });
    expect(itemText('All open windows')).toContain(SAVE_LEADS);
  });

  describe('search', () => {
    const type = async (text: string) => {
      await renderWithProviders(<ShortcutsPage />);
      await settlePlatform();
      await userEvent.type(screen.getByRole('textbox'), text);
    };
    const names = () =>
      screen
        .queryAllByRole('listitem')
        .map((li) => li.firstElementChild?.textContent);

    test('typing keeps the items that match and drops the rest', async () => {
      await type('copy');
      expect(names().length).toBeGreaterThan(0);
      expect(screen.queryAllByRole('heading').length).toBeLessThan(
        SHORTCUT_TASKS.length
      );
    });

    test('text that matches nothing shows the shared no-match block, naming it', async () => {
      await type('zzqx');
      expect(
        screen.getByText('No shortcut matches "zzqx"')
      ).toBeInTheDocument();
      expect(
        screen.getByText('Search looks in task names and the ways to do them.')
      ).toBeInTheDocument();
      expect(document.querySelector('[data-no-match]')).not.toBeNull();
      expect(screen.queryAllByRole('heading')).toHaveLength(0);
    });

    test('a match on a way hidden in this view shows no item', async () => {
      history.replaceState(null, '', '?view=tab');
      await type('Switch closes your windows');
      expect(
        screen.getByText('No shortcut matches "Switch closes your windows"')
      ).toBeInTheDocument();
    });

    test('a cleared Chrome command is found by "not set"', async () => {
      await type('not set');
      expect(names()).toContain('Open the full view');
    });

    test('the field shows before Chrome answers the platform and the list waits', async () => {
      const held = new Promise<chrome.runtime.PlatformInfo>(() => {});
      await renderWithProviders(<ShortcutsPage />, {
        seed: { platformAnswer: held },
      });
      await userEvent.type(screen.getByRole('textbox'), 'zzqx');
      expect(screen.queryByText(/No shortcut matches/)).toBeNull();
    });
  });
});
