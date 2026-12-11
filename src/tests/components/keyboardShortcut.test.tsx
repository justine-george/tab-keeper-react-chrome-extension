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

// KAN-1025. A key per view, as a list: keycaps, then what each does. The toolbar action has no key of its
// own any more; one a user set themselves is listed first, named for the Default view it opens.
const VIEWS: chrome.commands.Command[] = [
  { name: '_execute_action', shortcut: '' },
  { name: 'open-compact-view', shortcut: 'Alt+Shift+C' },
  { name: 'open-full-view', shortcut: 'Alt+Shift+G' },
];
const withActionKey = (shortcut: string): chrome.commands.Command[] => [
  { name: '_execute_action', shortcut },
  ...VIEWS.slice(1),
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
  test('a key per view, one keycap per key, then what it does', async () => {
    await renderQuickAccess(VIEWS);
    expect(screen.getByText('Keyboard shortcuts')).toBeTruthy();
    expect(await rows()).toEqual([
      {
        caps: ['Alt', 'Shift', 'C'],
        text: 'AltShiftCOpen or close the compact view',
      },
      {
        caps: ['Alt', 'Shift', 'G'],
        text: 'AltShiftGSwitch between your tab and the full view',
      },
    ]);
  });

  test('a key the user set for the toolbar action is listed first, named for the Default view', async () => {
    await renderWithProviders(<SettingsDetailsContainer />, {
      seed: { commands: withActionKey('Alt+Shift+K'), windows: [{ id: 1 }] },
      seedStore: (store) => {
        store.dispatch(setDefaultView('full'));
        store.dispatch(selectCategory(SettingsCategory.QUICK_ACCESS));
      },
    });
    expect((await rows()).map((r) => r.text)).toEqual([
      'AltShiftKOpen your default view (full)',
      'AltShiftCOpen or close the compact view',
      'AltShiftGSwitch between your tab and the full view',
    ]);
  });

  test('the Mac form gets one cap per glyph', async () => {
    await renderQuickAccess([{ name: 'open-compact-view', shortcut: '⌥⇧C' }]);
    expect((await rows())[0]?.caps).toEqual(['⌥', '⇧', 'C']);
  });

  test('a view key Chrome left unset says Not set, with no empty caps', async () => {
    await renderQuickAccess([{ name: 'open-compact-view', shortcut: '' }]);
    const [compact, full] = await rows();
    expect(compact).toEqual({
      caps: [],
      text: 'Not setOpen or close the compact view',
    });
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
