import { describe, expect, test } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SettingsDetailsContainer from '../../components/settings/rightpane/SettingsDetailsContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import { setDefaultView } from '../../redux/slices/settingsDataStateSlice';
import {
  selectCategory,
  SettingsCategory,
} from '../../redux/slices/settingsCategoryStateSlice';

// KAN-256. The popup gained a keyboard shortcut (manifest `_execute_action`)
// and Settings a row (in Quick access since KAN-652) that shows the binding
// Chrome actually assigned -- never the manifest's suggestion, which Chrome
// honours only if the key is free -- with a button to the one place a user
// can change it.

// windows: the "Change" button's chrome.tabs.create() rejects a windowId no
// window carries, as Chrome does.
const renderQuickAccess = (commands?: chrome.commands.Command[]) =>
  renderWithProviders(<SettingsDetailsContainer />, {
    seed: { commands, windows: [{ id: 1 }] },
    seedStore: (store) => {
      store.dispatch(selectCategory(SettingsCategory.QUICK_ACCESS));
    },
  });

// KAN-1025 (pick 4-A). Three keys, as a list: keycaps, then what each does.
const ALL: chrome.commands.Command[] = [
  { name: '_execute_action', shortcut: 'Alt+Shift+K' },
  { name: 'open-compact-view', shortcut: 'Alt+Shift+C' },
  { name: 'open-full-view', shortcut: 'Alt+Shift+F' },
];
const rows = async () =>
  [
    ...(await screen.findByTestId('shortcut-list')).querySelectorAll(
      '[data-shortcut-row]'
    ),
  ].map((row) => ({
    caps: [...row.querySelectorAll('kbd')].map((k) => k.textContent),
    text: row.textContent,
  }));

describe('the Quick access pane lists the shortcuts (KAN-256, KAN-652, KAN-1025)', () => {
  test('every key in order, one keycap per key, then what it does', async () => {
    await renderQuickAccess(ALL);
    expect(screen.getByText('Keyboard shortcuts')).toBeTruthy();
    expect(await rows()).toEqual([
      {
        caps: ['Alt', 'Shift', 'K'],
        text: 'AltShiftKOpen your default view (compact)',
      },
      { caps: ['Alt', 'Shift', 'C'], text: 'AltShiftCOpen the compact view' },
      {
        caps: ['Alt', 'Shift', 'F'],
        text: 'AltShiftFSwitch between your tab and the full view',
      },
    ]);
  });

  test('under Default view Full, ⌥⇧K names the full view', async () => {
    await renderWithProviders(<SettingsDetailsContainer />, {
      seed: { commands: ALL, windows: [{ id: 1 }] },
      seedStore: (store) => {
        store.dispatch(setDefaultView('full'));
        store.dispatch(selectCategory(SettingsCategory.QUICK_ACCESS));
      },
    });
    expect((await rows())[0]?.text).toBe(
      'AltShiftKOpen your default view (full)'
    );
  });

  test('the Mac form gets one cap per glyph', async () => {
    await renderQuickAccess([{ name: '_execute_action', shortcut: '⌥⇧K' }]);
    expect((await rows())[0]?.caps).toEqual(['⌥', '⇧', 'K']);
  });

  test('a key Chrome left unset says Not set, with no empty caps', async () => {
    await renderQuickAccess([
      { name: '_execute_action', shortcut: 'Alt+Shift+K' },
      { name: 'open-compact-view', shortcut: '' },
    ]);
    const [, compact, full] = await rows();
    expect(compact).toEqual({ caps: [], text: 'Not setOpen the compact view' });
    expect(full?.caps).toEqual([]);
  });

  test('Change opens the Chrome shortcuts page in a tab', async () => {
    const user = userEvent.setup();
    const { chrome } = await renderQuickAccess([
      { name: '_execute_action', shortcut: 'Alt+Shift+K' },
    ]);
    await user.click(
      screen.getByRole('button', { name: 'Change or remove shortcuts' })
    );
    expect(chrome.createdTabs).toEqual([
      { url: 'chrome://extensions/shortcuts' },
    ]);
  });

  test('Change opens the shortcuts page beside the tab view, as its child (KAN-423)', async () => {
    const user = userEvent.setup();
    const { chrome } = await renderWithProviders(<SettingsDetailsContainer />, {
      seed: {
        commands: [{ name: '_execute_action', shortcut: 'Alt+Shift+K' }],
        windows: [{ id: 1, tabs: [{ id: 10 }, { id: 11 }] }],
        currentTabId: 10,
      },
      seedStore: (store) => {
        store.dispatch(selectCategory(SettingsCategory.QUICK_ACCESS));
      },
    });
    await user.click(
      screen.getByRole('button', { name: 'Change or remove shortcuts' })
    );
    await waitFor(() =>
      expect(chrome.createdTabs).toEqual([
        {
          url: 'chrome://extensions/shortcuts',
          index: 1,
          openerTabId: 10,
          windowId: 1,
        },
      ])
    );
  });
});
