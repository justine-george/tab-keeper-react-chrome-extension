import { afterEach, describe, expect, test, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SettingsDetailsContainer from '../../components/settings/rightpane/SettingsDetailsContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { ChromeSeed } from '../setup/chrome.fake';
import {
  SettingsCategory,
  selectCategory,
} from '../../redux/slices/settingsCategoryStateSlice';

// KAN-7 §7. Settings → Quick access → Default view: a pair whose choice is saved
// first, then mirrored for the worker, then applied with setPopup.

const renderQuickAccess = (seed: ChromeSeed = { action: {} }) =>
  renderWithProviders(<SettingsDetailsContainer />, {
    seed,
    seedStore: (store) => {
      store.dispatch(selectCategory(SettingsCategory.QUICK_ACCESS));
    },
  });

const pair = () => screen.getByRole('group', { name: 'Default view' });
const side = (name: 'Compact view' | 'Full view') =>
  within(pair()).getByRole('button', { name });
const savedSettings = (): unknown =>
  JSON.parse(localStorage.getItem('settingsData') ?? '{}');
const sectionLabels = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLElement>('[data-settings-section]')].map(
    (section) => section.querySelector('span')?.textContent
  );

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('the Default view row (KAN-7 §7)', () => {
  test('is the first row in Quick access (KAN-652), with Compact pressed', async () => {
    const { container } = await renderQuickAccess();
    expect(sectionLabels(container)).toEqual([
      'Default view',
      'Pin Tab Keeper in new windows',
      'Keyboard shortcuts',
    ]);
    expect(side('Compact view')).toHaveAttribute('aria-pressed', 'true');
    expect(side('Full view')).toHaveAttribute('aria-pressed', 'false');
  });

  // KAN-1025. The view keys ignore it, so its caption says what it does decide.
  test('says it decides what clicking Tab Keeper opens', async () => {
    await renderQuickAccess();
    const caption = 'What opens when you click Tab Keeper in the toolbar.';
    expect(screen.getByText(caption)).toBeInTheDocument();
    expect(
      screen.getByRole('group', { name: 'Default view' })
    ).toHaveAccessibleDescription(caption);
  });

  // KAN-749. Setup's picture cards, in place of the Compact | Full pair; one switch since KAN-1082.
  test("shows setup's cards: each has its drawing and says where it opens, the knob under the pressed one", async () => {
    await renderQuickAccess();
    expect(side('Compact view')).toHaveAccessibleDescription(
      // KAN-1061. The tests run as the compact view, so its card says so too.
      'Opens under the toolbar icon You’re here'
    );
    expect(side('Full view')).toHaveAccessibleDescription(
      'Opens in its own tab'
    );
    for (const name of ['Compact view', 'Full view'] as const) {
      expect(side(name).querySelector('svg')).not.toBeNull();
    }
    const knob = () => pair().querySelector('[data-picture-knob]');
    expect(knob()).toHaveAttribute('data-picture-knob', 'compact');
    // KAN-1082. The knob says which; no ✓ on either.
    expect(pair().querySelector('.material-symbols-outlined')).toBeNull();

    await userEvent.click(side('Full view'));
    expect(side('Full view')).toHaveAttribute('aria-pressed', 'true');
    expect(side('Compact view')).toHaveAttribute('aria-pressed', 'false');
    expect(knob()).toHaveAttribute('data-picture-knob', 'full');
    expect(pair().querySelector('.material-symbols-outlined')).toBeNull();
  });

  // KAN-1082. As the small switch: a pointer on the picked half flips it; a keyboard press there changes nothing.
  test('a click on the picked card picks the other; Enter or Space on it does not', async () => {
    const { store } = await renderQuickAccess();
    const view = () => store.getState().settingsDataState.defaultView;
    await userEvent.click(side('Compact view'));
    expect(view()).toBe('full');
    expect(side('Full view')).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(side('Full view'));
    expect(view()).toBe('compact');

    // Each key on its own: two flips would cancel out.
    side('Compact view').focus();
    await userEvent.keyboard('{Enter}');
    expect(view()).toBe('compact');
    await userEvent.keyboard(' ');
    expect(view()).toBe('compact');
    // The other card still takes a keyboard pick.
    side('Full view').focus();
    await userEvent.keyboard('{Enter}');
    expect(view()).toBe('full');
  });

  test('a refused setPopup still saves the choice, and says so in the console', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store } = await renderQuickAccess({
      action: { setPopupRejects: true },
    });
    await userEvent.click(side('Full view'));

    await waitFor(() => expect(warn).toHaveBeenCalledTimes(1));
    expect(store.getState().settingsDataState.defaultView).toBe('full');
    expect(savedSettings()).toMatchObject({ defaultView: 'full' });
  });

  // KAN-553. The manifest declares action, so this is only the worst case: logged, the choice kept.
  test('no chrome.action at all still saves the choice, and says so in the console', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { store } = await renderQuickAccess();
    Reflect.deleteProperty(chrome, 'action');
    await userEvent.click(side('Full view'));

    await waitFor(() =>
      expect(warn).toHaveBeenCalledWith(
        'Could not apply the default view:',
        expect.any(TypeError)
      )
    );
    expect(store.getState().settingsDataState.defaultView).toBe('full');
    expect(savedSettings()).toMatchObject({ defaultView: 'full' });
  });
});
