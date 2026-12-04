import { afterEach, describe, expect, test } from 'vitest';
import { act, screen } from '@testing-library/react';

import SettingsDetailsContainer from '../../components/settings/rightpane/SettingsDetailsContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import {
  initialState,
  RAIL_GROUPS,
  selectCategory,
  SettingsCategory,
} from '../../redux/slices/settingsCategoryStateSlice';
import en from '../../../public/locales/en/translation.json';
import de from '../../../public/locales/de/translation.json';
import { testI18n } from '../setup/i18nForTests';

// KAN-253. Two of the five categories did not name their contents: "Sync &
// Privacy" held no privacy setting, and "Data Management" was a bucket for
// one capture setting and two file actions. Now "Sessions" holds what a save
// captures (Save Tab Groups), and "Sync & Backup" holds where the data lives
// and how to get it back (Auto Sync, status, Backup).

// Each settings section's label -- the first text a section draws.
const sectionLabels = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[data-settings-section]')].map(
    (section) => section.querySelector('span')?.textContent
  );

const renderOn = (category: SettingsCategory) =>
  renderWithProviders(<SettingsDetailsContainer />, {
    seedStore: (store) => {
      store.dispatch(selectCategory(category));
    },
  });

// The shared instance: a leaked locale would run later tests in it.
afterEach(async () => {
  if (testI18n.isInitialized) await testI18n.changeLanguage('en');
});

describe('the settings rail names what each pane holds (KAN-253)', () => {
  test('ten categories in three groups, in order', () => {
    expect(RAIL_GROUPS.map((g) => [g.heading, g.names])).toEqual([
      ['Tab Keeper', ['Display', 'Language', 'Quick access', 'Sessions']],
      ['Your data', ['Sync & Backup', 'Import', 'Recently deleted']],
      ['Help', ['Shortcuts & gestures', 'Tour & setup', 'About']],
    ]);
    expect(initialState.map((c) => c.name)).toEqual(
      RAIL_GROUPS.flatMap((g) => g.names)
    );
    expect(initialState.find((c) => c.isSelected)?.name).toBe('Display');
    // The headings and enum values are i18n keys; keyCoverage cannot see t(variable).
    for (const g of RAIL_GROUPS) expect(en).toHaveProperty(g.heading);
    for (const { name } of initialState) expect(en).toHaveProperty(name);
    expect(en).not.toHaveProperty('Sync & Privacy');
    expect(en).not.toHaveProperty('Data Management');
  });

  test('Sync & Backup holds Auto Sync, the status card, and the backup buttons', async () => {
    await renderOn(SettingsCategory.SYNC);
    expect(screen.getByRole('group', { name: 'Auto sync' })).toBeTruthy();
    expect(screen.getByTestId('sync-status')).toBeTruthy();
    expect(screen.getByText('Backup')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Save a backup' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Load a backup' })).toBeTruthy();
    // And not the capture setting.
    expect(screen.queryByRole('group', { name: 'Save tab groups' })).toBeNull();
  });

  // KAN-862. Import has its own pane now: Backup is followed by Cloud data.
  test('Sync & Backup holds no import: Backup, then Cloud data', async () => {
    const { container } = await renderOn(SettingsCategory.SYNC);
    expect(sectionLabels(container).slice(-2)).toEqual([
      'Backup',
      'Cloud data',
    ]);
    expect(
      screen.queryByRole('button', { name: 'Import from bookmarks' })
    ).toBeNull();
  });

  // KAN-862. One section per place to import from; bookmarks first, then where a backup file loads from.
  test('Import holds Bookmarks, with Import from bookmarks, then Tab Keeper backup', async () => {
    const { container } = await renderOn(SettingsCategory.IMPORT);
    expect(sectionLabels(container)).toEqual([
      'Bookmarks',
      'Tab Keeper backup',
    ]);
    expect(
      screen.getByRole('button', { name: 'Import from bookmarks' })
    ).toBeTruthy();
    expect(screen.getByText(/To load a backup file, go to/).textContent).toBe(
      'To load a backup file, go to Sync & backup.'
    );
  });

  test('the backup line links to Sync & backup, which the link then opens', async () => {
    const { store } = await renderOn(SettingsCategory.IMPORT);
    const link = screen.getByRole('button', { name: 'Sync & backup' });
    await act(async () => {
      link.click();
    });
    expect(
      store
        .getState()
        .settingsCategoryState.filter((c) => c.isSelected)
        .map((c) => c.name)
    ).toEqual([SettingsCategory.SYNC]);
  });

  // KAN-862. The rail names the pane with a noun; the dialog's button keeps the verb (Importieren).
  test('in German the Import pane and its section are named, not the verb', async () => {
    const { container } = await renderOn(SettingsCategory.IMPORT);
    testI18n.addResourceBundle('de', 'translation', de, true, true);
    await act(async () => {
      await testI18n.changeLanguage('de');
    });
    // From de's own file: the fallback is the key, which reads Import too.
    expect(
      testI18n.getResource('de', 'translation', SettingsCategory.IMPORT)
    ).toBe('Import');
    expect(sectionLabels(container)).toEqual([
      'Lesezeichen',
      'Tab-Keeper-Sicherung',
    ]);
  });

  // KAN-652. Sessions held six settings, three of them about how Tab Keeper
  // itself opens, which nobody looks for under "Sessions".
  test('Sessions holds what a save does and what a copy pastes; Quick access holds how Tab Keeper opens', async () => {
    const { container, unmount } = await renderOn(SettingsCategory.SESSIONS);
    // KAN-663: tab history is always on, so it has no row. KAN-859 added Copy links; KAN-892 Open saved windows; KAN-906 Skip duplicates when saving; KAN-910 Skip duplicates when opening, and the save rows before the open rows.
    expect(sectionLabels(container)).toEqual([
      'Default save',
      'Save tab groups',
      'Skip duplicates when saving',
      'Open saved windows',
      'Skip duplicates when opening',
      'Copy links',
    ]);
    unmount();

    const quick = await renderOn(SettingsCategory.QUICK_ACCESS);
    expect(sectionLabels(quick.container)).toEqual([
      'Default view',
      'Pin Tab Keeper in new windows',
      'Keyboard shortcuts',
    ]);
  });
});

// KAN-253. The About pane puts 32px between its blocks (KAN-241); the other
// panes stacked their sections at 20px, and the Sync & Backup pane -- three
// sections, since Backup moved in -- read as crowded beside it. Sections
// after the first now sit 32px apart on every pane; the first keeps its 20px
// from the pane top, as About's nameplate does.
describe('sections within a pane sit 32px apart, as About blocks do', () => {
  test('Sync & Backup: first at 20px from the top, the rest at 32px', async () => {
    const { container } = await renderOn(SettingsCategory.SYNC);
    const margins = [
      ...container.querySelectorAll<HTMLElement>('[data-settings-section]'),
    ].map((el) => getComputedStyle(el).marginTop);
    expect(margins).toEqual(['20px', '32px', '32px', '32px']);
  });

  test('Import: first at 20px, the backup section at 32px', async () => {
    const { container } = await renderOn(SettingsCategory.IMPORT);
    const margins = [
      ...container.querySelectorAll<HTMLElement>('[data-settings-section]'),
    ].map((el) => getComputedStyle(el).marginTop);
    expect(margins).toEqual(['20px', '32px']);
  });

  test('Sessions: first at 20px, every later row at 32px', async () => {
    const { container } = await renderOn(SettingsCategory.SESSIONS);
    const margins = [
      ...container.querySelectorAll<HTMLElement>('[data-settings-section]'),
    ].map((el) => getComputedStyle(el).marginTop);
    expect(margins).toEqual(['20px', '32px', '32px', '32px', '32px', '32px']);
  });

  test('Quick access: first at 20px, every later row at 32px', async () => {
    const { container } = await renderOn(SettingsCategory.QUICK_ACCESS);
    const margins = [
      ...container.querySelectorAll<HTMLElement>('[data-settings-section]'),
    ].map((el) => getComputedStyle(el).marginTop);
    expect(margins).toEqual(['20px', '32px', '32px']);
  });
});
