import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import SavedEmptyState from '../../components/home/emptystate/SavedEmptyState';
import { provideHeaderSave } from '../../components/home/leftpane/headerSave';
import { renderWithProviders } from '../setup/renderWithProviders';
import { installFakeLocks, type FakeLocks } from '../setup/fakeLocks';
import { setDefaultSaveScope } from '../../redux/slices/settingsDataStateSlice';
import { startRun } from '../../redux/firstRun';
import { newRun } from '../../utils/functions/firstRun';
import { LIGHT_THEME } from '../../hooks/useThemeColors';
import { RADIUS } from '../../styles/scale';
import { rgb } from '../setup/hexColor';

// KAN-1038. The empty saved list: a picture, a heading, a line and the Save button.

const HEADING = 'Nothing saved yet';
const LINE = 'Save your open windows to come back to them anytime.';
const root = () =>
  document.querySelector<HTMLElement>('[data-saved-empty-state]');
const rootEl = () => {
  const el = root();
  if (el === null) throw new Error('no empty state');
  return el;
};

let locks: FakeLocks | undefined;
let unprovide: (() => void) | undefined;
afterEach(() => {
  locks?.uninstall();
  locks = undefined;
  unprovide?.();
  unprovide = undefined;
  localStorage.clear();
});

describe.each(['pane', 'list'] as const)(
  'the empty state in the %s',
  (place) => {
    test('says what is missing and what to do', async () => {
      await renderWithProviders(
        <SavedEmptyState place={place} fadeIn={false} />
      );
      expect(
        screen.getByRole('heading', { name: HEADING })
      ).toBeInTheDocument();
      expect(screen.getByText(LINE)).toBeInTheDocument();
      expect(root()).toHaveAttribute('data-saved-empty-state', place);
    });
  }
);

describe('its button', () => {
  test.each([
    ['all-windows', 'Save all open windows'],
    ['current-window', 'Save current window'],
  ] as const)('with Default save %s it reads "%s"', async (scope, name) => {
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />, {
      seedStore: (store) => store.dispatch(setDefaultSaveScope(scope)),
    });
    expect(screen.getByRole('button', { name })).toBeInTheDocument();
  });

  test('is not drawn while the tour is here; the words stay', async () => {
    locks = installFakeLocks();
    const { store } = await renderWithProviders(
      <SavedEmptyState place="list" fadeIn={false} />
    );
    expect(
      screen.getByRole('button', { name: 'Save all open windows' })
    ).toBeInTheDocument();
    await act(async () => {
      await store.dispatch(startRun(newRun('popup', 1)));
    });
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByRole('heading', { name: HEADING })).toBeInTheDocument();
    expect(screen.getByText(LINE)).toBeInTheDocument();
  });

  test('saves through the header save, from its own centre', async () => {
    const save = vi.fn(async () => {});
    unprovide = provideHeaderSave(save);
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />);
    const button = screen.getByRole('button', {
      name: 'Save all open windows',
    });
    vi.spyOn(button, 'getBoundingClientRect').mockReturnValue(
      DOMRect.fromRect({ x: 100, y: 200, width: 180, height: 40 })
    );
    await userEvent.click(button);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ x: 190, y: 220 }, expect.any(Function));
  });

  test('a double-click saves once', async () => {
    const save = vi.fn(async () => {});
    unprovide = provideHeaderSave(save);
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />);
    await userEvent.dblClick(
      screen.getByRole('button', { name: 'Save all open windows' })
    );
    expect(save).toHaveBeenCalledTimes(1);
  });
});

describe('its fade', () => {
  test('none when the page opens on it', async () => {
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />);
    expect(getComputedStyle(rootEl()).animation).toBe('');
  });

  test('fades in when asked', async () => {
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn />);
    // jsdom keeps the shorthand as written.
    expect(getComputedStyle(rootEl()).animation).toMatch(
      /^animation-\S+ 120ms /
    );
  });
});

// His pick C1 (11-29, round 6): in a pane it is a panel card, the panes' own border and corners; in the list it sits in the list's card.
describe('its card', () => {
  test('in a pane: the panel border and corners', async () => {
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />);
    const s = getComputedStyle(rootEl());
    expect(s.borderTopWidth).toBe('1px');
    expect(s.borderTopStyle).toBe('solid');
    expect(s.borderTopColor).toBe(rgb(LIGHT_THEME.PANEL_BORDER_COLOR));
    // jsdom keeps the shorthand as written.
    expect(s.borderRadius).toBe(RADIUS.PANEL);
  });

  test('in the list: no card of its own', async () => {
    await renderWithProviders(<SavedEmptyState place="list" fadeIn={false} />);
    expect(getComputedStyle(rootEl()).borderTopStyle).not.toBe('solid');
  });
});

// KAN-1053. Each window's outline is drawn last, over its band.
describe('the empty state picture', () => {
  test('each window draws its outline last, over its band', async () => {
    await renderWithProviders(<SavedEmptyState place="pane" fadeIn={false} />);
    const picture = document.querySelector('[data-empty-windows-picture]');
    if (picture === null) throw new Error('no picture');
    const windows = [...picture.querySelectorAll(':scope > g')];
    expect(windows).toHaveLength(2);
    for (const win of windows) {
      const parts = [...win.children];
      const outline = parts[parts.length - 1];
      const band = parts.findIndex(
        (p) => p.getAttribute('fill') === LIGHT_THEME.SECONDARY_COLOR
      );
      expect(parts[0].getAttribute('stroke')).toBeNull();
      expect(outline.tagName).toBe('rect');
      expect(outline.getAttribute('stroke')).toBe(
        LIGHT_THEME.PANEL_BORDER_COLOR
      );
      expect(outline.getAttribute('stroke-width')).toBe('1.5');
      expect(outline.getAttribute('vector-effect')).toBe('non-scaling-stroke');
      expect(outline.getAttribute('fill')).toBe('none');
      expect(band).toBeGreaterThan(-1);
      expect(band).toBeLessThan(parts.length - 1);
    }
  });
});
