import { afterEach, describe, expect, test } from 'vitest';
import { screen, within } from '@testing-library/react';

import MainContainer from '../../components/MainContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import type { ChromeSeed } from '../setup/chrome.fake';
import { openWhatsNew } from '../../redux/slices/globalStateSlice';
import { releasesToShow } from '../../utils/functions/whatsNew';
import { WHATS_NEW_SINCE_KEY } from '../../utils/functions/whatsNewSince';

// KAN-1101. 2.7.0's entries name this platform's keys, and the view keys Chrome actually bound.

const bound = (compact: string, full: string): chrome.commands.Command[] => [
  { name: '_execute_action', shortcut: '', description: '' },
  { name: 'open-compact-view', shortcut: compact, description: '' },
  { name: 'open-full-view', shortcut: full, description: '' },
];

const render = (seed: Partial<ChromeSeed>) =>
  renderWithProviders(<MainContainer />, {
    seed: { localArea: { [WHATS_NEW_SINCE_KEY]: '2.6.0' }, ...seed },
    seedStore: (s) =>
      s.dispatch(openWhatsNew(releasesToShow('2.6.0', '2.7.0'))),
  });

const dialog = () =>
  screen.findByRole('dialog', {
    name: (n) => n === "What's new in Tab Keeper 2.7.0",
  });

afterEach(() => localStorage.clear());

describe("What's new 2.7.0 (KAN-1101)", () => {
  test('on a Mac it names ⌥⇧C, ⌥⇧F, ⌥⇧K and ⌥, in four entries', async () => {
    await render({ platformOs: 'mac', commands: bound('⌥⇧C', '⌥⇧F') });
    const d = within(await dialog());

    expect(d.getByText('New keys: ⌥⇧C and ⌥⇧F')).toBeTruthy();
    expect(
      d.getByText(
        'Press ⌥⇧C to open the compact view, or ⌥⇧F to open the full view. ⌥⇧K no longer opens Tab Keeper, but you can set it again in Chrome’s shortcut settings.'
      )
    ).toBeTruthy();
    expect(d.getByText('Sorting stays on')).toBeTruthy();
    expect(d.getByText('Hold ⌥ to copy instead of move')).toBeTruthy();
    expect(
      d.getByText(
        'Hold ⌥ when you start dragging a tab, group or window, and you get a copy while the original stays put. While you drag, a small + sits on the top corner of the card, so you can see it’s a copy.'
      )
    ).toBeTruthy();
    expect(d.getByText('A new guide in Settings')).toBeTruthy();
    expect(d.getAllByRole('listitem')).toHaveLength(4);
  });

  test('on Windows it names Alt+Shift+C, Alt+Shift+F, Alt+Shift+K and Ctrl', async () => {
    await render({
      platformOs: 'win',
      commands: bound('Alt+Shift+C', 'Alt+Shift+F'),
    });
    const d = within(await dialog());

    expect(d.getByText('New keys: Alt+Shift+C and Alt+Shift+F')).toBeTruthy();
    expect(
      d.getByText(
        /^Press Alt\+Shift\+C .* Alt\+Shift\+F .*Alt\+Shift\+K no longer/
      )
    ).toBeTruthy();
    expect(d.getByText('Hold Ctrl to copy instead of move')).toBeTruthy();
    expect(d.getByText(/^Hold Ctrl when you start dragging/)).toBeTruthy();
    expect(d.queryByText(/⌥|⇧/)).toBeNull();
  });

  // The keys a user rebound are the ones named, not the manifest's suggestion.
  test('it names the keys Chrome bound, not the suggested ones', async () => {
    await render({ platformOs: 'mac', commands: bound('⌘⇧1', '⌘⇧2') });
    const d = within(await dialog());

    expect(d.getByText('New keys: ⌘⇧1 and ⌘⇧2')).toBeTruthy();
  });

  // Worst path: another extension holds a key, so Chrome left it unset; no key is named that doesn't work.
  test.each([
    ['compact', bound('', '⌥⇧F')],
    ['full', bound('⌥⇧C', '')],
    ['both', bound('', '')],
  ])('with the %s view key unset it names no view key', async (_, commands) => {
    await render({ platformOs: 'mac', commands });
    const d = within(await dialog());

    expect(d.getByText('New shortcuts for each view')).toBeTruthy();
    expect(
      d.getByText(
        'The compact view and the full view can each have their own shortcut now. ⌥⇧K no longer opens Tab Keeper. You can set these shortcuts in Chrome’s shortcut settings.'
      )
    ).toBeTruthy();
    expect(d.queryByText(/New keys/)).toBeNull();
    expect(d.queryByText(/⌥⇧C|⌥⇧F/)).toBeNull();
  });

  test('no entry shows a raw {{placeholder}}', async () => {
    await render({
      platformOs: 'linux',
      commands: bound('Alt+Shift+C', 'Alt+Shift+F'),
    });
    expect((await dialog()).textContent).not.toMatch(/\{\{|\}\}/);
  });

  // Until Chrome answers, the dialog waits, so no key flashes in after it shows.
  test('it waits for Chrome’s bindings before it shows', async () => {
    await render({
      platformOs: 'mac',
      commandsAnswer: new Promise<chrome.commands.Command[]>(() => {}),
    });
    await Promise.resolve();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
