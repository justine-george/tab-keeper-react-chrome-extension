import { describe, expect, test } from 'vitest';
import { screen } from '@testing-library/react';

import SettingsCategoryContainer from '../../components/settings/leftpane/SettingsCategoryContainer';
import { LIGHT_THEME } from '../../hooks/useThemeColors';
import { renderWithProviders } from '../setup/renderWithProviders';
import { classRulesFor, hoverRulesFor } from '../setup/hoverRules';
import { asWritten } from '../setup/asWritten';

// KAN-1067. A rail row's fill faded over 200ms, so a fast sweep left rows
// half-lit behind the pointer. It fills at once, as a session row does.
const FADES_FILL = /transition[^;}]*background/;

describe('a settings rail row fills at once (KAN-1067)', () => {
  test('no row fades its fill, selected or not', async () => {
    await renderWithProviders(<SettingsCategoryContainer />);

    const selected = screen.getByRole('button', { name: 'Display' });
    const unselected = screen.getByRole('button', { name: 'Sync & backup' });
    expect(classRulesFor(selected)).not.toMatch(FADES_FILL);
    expect(classRulesFor(unselected)).not.toMatch(FADES_FILL);
    // CONTROL: the rules were read; the row still fills on hover.
    expect(hoverRulesFor(unselected)).toMatch(
      asWritten(LIGHT_THEME.HOVER_COLOR)
    );
  });
});
