import { describe, expect, test } from 'vitest';
import { screen } from '@testing-library/react';

import { ShortcutList } from '../../components/common/ShortcutList';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1025 (picks 3-A, 4-A). Keycaps, then what the key does; an unset key says so in the keycaps' place.

const rowsOf = () =>
  [
    ...screen
      .getByTestId('shortcut-list')
      .querySelectorAll('[data-shortcut-row]'),
  ].map((row) => ({
    caps: [...row.querySelectorAll('kbd')].map((k) => k.textContent),
    text: row.textContent,
  }));

describe('ShortcutList', () => {
  test('one row per key: a cap per key, then the label', async () => {
    await renderWithProviders(
      <ShortcutList
        rows={[
          { binding: '⌥⇧K', label: 'Open Tab Keeper' },
          { binding: 'Alt+Shift+P', label: 'Open the full view' },
        ]}
      />
    );
    expect(rowsOf()).toEqual([
      { caps: ['⌥', '⇧', 'K'], text: '⌥⇧KOpen Tab Keeper' },
      { caps: ['Alt', 'Shift', 'P'], text: 'AltShiftPOpen the full view' },
    ]);
  });

  test('an unset key shows Not set, and no caps', async () => {
    await renderWithProviders(
      <ShortcutList
        rows={[
          { binding: '⌥⇧K', label: 'Open Tab Keeper' },
          { binding: '', label: 'Open the compact view' },
        ]}
      />
    );
    expect(rowsOf()[1]).toEqual({
      caps: [],
      text: 'Not setOpen the compact view',
    });
  });
});
