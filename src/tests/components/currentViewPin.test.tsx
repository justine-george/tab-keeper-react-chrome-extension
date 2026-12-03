import { afterEach, describe, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';

import DefaultViewCards from '../../components/common/DefaultViewCards';
import { VIEW_IN_PICTURE } from '../../components/modals/defaultViewArtGeometry';
import { setDefaultView } from '../../redux/slices/settingsDataStateSlice';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1061. The Default view card of the view you are in carries a "You’re here" pin, whatever the default.

afterEach(() => history.replaceState(null, '', '/'));

const card = (name: 'Compact view' | 'Full view') =>
  screen.getByRole('button', { name });
const pinOn = (name: 'Compact view' | 'Full view') =>
  card(name).querySelector<HTMLElement>('[data-current-view-pin]');

describe('the You’re here pin (KAN-1061)', () => {
  test('in the compact view, on the Compact card only, under the drawn popup', async () => {
    await renderWithProviders(<DefaultViewCards />);
    const pin = pinOn('Compact view');
    if (pin === null) throw new Error('no pin');
    expect(pin).toHaveTextContent('You’re here');
    expect(pinOn('Full view')).toBeNull();
    // On the view's bottom edge.
    const row = pin.parentElement;
    if (row === null) throw new Error('no row');
    expect(getComputedStyle(row).top).toBe(
      `${VIEW_IN_PICTURE.compact.bottom * 100}%`
    );
    // Where along that edge is the browser's layout: e2e default-view-cards measures it.
    expect(card('Compact view')).toHaveAccessibleDescription(
      'Opens under the toolbar icon You’re here'
    );
    expect(card('Full view')).toHaveAccessibleDescription(
      'Opens in its own tab'
    );
  });

  test('in the full view, on the Full card, even with Compact as the default', async () => {
    history.replaceState(null, '', '?view=tab');
    await renderWithProviders(<DefaultViewCards />, {
      seedStore: (store) => store.dispatch(setDefaultView('compact')),
    });
    expect(card('Compact view')).toHaveAttribute('aria-pressed', 'true');
    expect(pinOn('Compact view')).toBeNull();
    expect(pinOn('Full view')).toHaveTextContent('You’re here');
    expect(card('Full view')).toHaveAttribute('aria-pressed', 'false');
    expect(card('Full view')).toHaveAccessibleDescription(
      'Opens in its own tab You’re here'
    );
  });

  test('the pin is part of the hidden picture: it adds no button, link or name of its own', async () => {
    await renderWithProviders(<DefaultViewCards />);
    const pin = pinOn('Compact view');
    if (pin === null) throw new Error('no pin');
    expect(pin.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(within(card('Compact view')).queryAllByRole('img')).toEqual([]);
    expect(card('Compact view')).toHaveAccessibleName('Compact view');
  });
});
