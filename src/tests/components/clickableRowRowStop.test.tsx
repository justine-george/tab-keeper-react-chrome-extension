import { describe, expect, test } from 'vitest';
import { screen } from '@testing-library/react';

import ClickableRow from '../../components/common/ClickableRow';
import { renderWithProviders } from '../setup/renderWithProviders';
import { classRulesFor } from '../setup/hoverRules';

// KAN-1073. A row's own stop leaves the ring to its row (rowFocusCss), which
// finds it by data-row-stop.
describe('ClickableRow rowStop', () => {
  test('marks the button and draws no ring of its own', async () => {
    await renderWithProviders(
      <ClickableRow
        ariaLabel="Rename window: Food"
        onClick={() => undefined}
        rowStop
      >
        Food
      </ClickableRow>
    );
    const stop = screen.getByRole('button', { name: 'Rename window: Food' });
    expect(stop).toHaveAttribute('data-row-stop');
    expect(classRulesFor(stop)).toMatch(/outline:\s*none/);
    expect(classRulesFor(stop)).not.toMatch(/outline:\s*2px/);
  });

  test('CONTROL: without it, the button keeps the app ring', async () => {
    await renderWithProviders(
      <ClickableRow ariaLabel="Back" onClick={() => undefined}>
        Back
      </ClickableRow>
    );
    const button = screen.getByRole('button', { name: 'Back' });
    expect(button).not.toHaveAttribute('data-row-stop');
    expect(classRulesFor(button)).toMatch(/outline:\s*2px solid/);
  });
});
