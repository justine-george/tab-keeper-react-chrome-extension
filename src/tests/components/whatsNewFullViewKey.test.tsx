import { afterEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import manifest from '../../../public/manifest.json';
import MainContainer from '../../components/MainContainer';
import { renderWithProviders } from '../setup/renderWithProviders';
import { makeTestStore } from '../setup/makeStore';
import { setupChromeFake, type ChromeSeed } from '../setup/chrome.fake';
import { openWhatsNew } from '../../redux/slices/globalStateSlice';
import { decideWhatsNew } from '../../redux/whatsNew';
import { FULL_VIEW_KEY_MOVE, WHATS_NEW } from '../../utils/constants/whatsNew';
import { releasesToShow } from '../../utils/functions/whatsNew';
import { WHATS_NEW_SINCE_KEY } from '../../utils/functions/whatsNewSince';

// KAN-1108. The full view's key moved from ⌥⇧F to ⌥⇧P. Only someone Chrome moved with it hears of it, and can change it back.

const TITLE = 'WhatsNewFullViewKeyTitle';
const LATER = '99.0.0';

const bound = (full: string): chrome.commands.Command[] => [
  { name: 'open-compact-view', shortcut: '⌥⇧C', description: '' },
  { name: 'open-full-view', shortcut: full, description: '' },
];

const seedFrom = (since: string, seed: Partial<ChromeSeed>) => ({
  localArea: { [WHATS_NEW_SINCE_KEY]: since },
  manifestVersion: LATER,
  ...seed,
});

let handle: ReturnType<typeof setupChromeFake> | undefined;

afterEach(() => {
  handle?.restore();
  handle = undefined;
  localStorage.clear();
  vi.restoreAllMocks();
});

const shownTo = async (since: string, seed: Partial<ChromeSeed>) => {
  handle = setupChromeFake(seedFrom(since, seed));
  const { store } = makeTestStore();
  (await decideWhatsNew(store.dispatch))?.();
  return (store.getState().globalState.whatsNew ?? []).flatMap((r) =>
    r.entries.map((e) => e.titleKey)
  );
};

describe('who hears the full view key moved', () => {
  test('the key it names as new is the one the manifest suggests', () => {
    expect(FULL_VIEW_KEY_MOVE.to.other).toBe(
      manifest.commands['open-full-view'].suggested_key.default
    );
  });

  test.each([
    ['a Mac', '⌥⇧P'],
    ['a PC', 'Alt+Shift+P'],
  ])('from 2.7.0, on the new key on %s: it shows', async (_, key) => {
    expect(await shownTo('2.7.0', { commands: bound(key) })).toEqual([TITLE]);
  });

  test.each([
    ['their own key', bound('⌘⇧2')],
    ['the old key, kept by hand', bound('⌥⇧F')],
    ['no key', bound('')],
    ['a Chrome that names no commands', []],
  ])('on %s: nothing, and its record is cleared', async (_, commands) => {
    expect(await shownTo('2.7.0', { commands })).toEqual([]);
    await vi.waitFor(() =>
      expect(handle?.localArea()).not.toHaveProperty(WHATS_NEW_SINCE_KEY)
    );
  });

  // They never had ⌥⇧F, and 2.7.0's own entry already names the new key.
  test('from before 2.7.0: only 2.7.0’s entries', async () => {
    const titles = await shownTo('2.6.0', { commands: bound('⌥⇧P') });
    expect(titles[0]).toBe('WhatsNewViewKeysTitle');
    expect(titles).not.toContain(TITLE);
  });

  // Worst path: Chrome can't say its keys. No claim is made about a key that may not be theirs.
  test('when Chrome cannot read its keys: nothing', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const commandsAnswer = Promise.reject(new Error('no'));
    commandsAnswer.catch(() => {});
    expect(await shownTo('2.7.0', { commandsAnswer })).toEqual([]);
  });

  test('its default change holds the review ask', () => {
    const entry = WHATS_NEW.flatMap((r) => r.entries).find(
      (e) => e.titleKey === TITLE
    );
    expect(entry?.holdsReviewAsk).toBe(true);
  });
});

describe('what it says', () => {
  const render = (platformOs: 'mac' | 'win', key: string) =>
    renderWithProviders(<MainContainer />, {
      seed: seedFrom('2.7.0', { platformOs, commands: bound(key) }),
      seedStore: (s) =>
        s.dispatch(openWhatsNew(releasesToShow('2.7.0', LATER))),
    });
  const dialog = () => screen.findByRole('dialog', { name: /^What's new/ });

  test.each([
    ['mac', '⌥⇧P', '⌥⇧F'],
    ['win', 'Alt+Shift+P', 'Alt+Shift+F'],
  ] as const)('on %s it names %s and %s', async (os, now, was) => {
    await render(os, now);
    const d = within(await dialog());

    expect(d.getByText(`New key for the full view: ${now}`)).toBeTruthy();
    expect(
      d.getByText(
        `If you preferred ${was}, choose Change shortcuts to set it back.`
      )
    ).toBeTruthy();
  });

  test('Change shortcuts opens Chrome’s shortcuts page, closes it and clears its record', async () => {
    const { chrome } = await render('mac', '⌥⇧P');
    const d = within(await dialog());
    expect(d.queryByRole('button', { name: 'Open Settings' })).toBeNull();

    fireEvent.click(d.getByRole('button', { name: 'Change shortcuts' }));

    await waitFor(() =>
      expect(chrome.createdTabs).toEqual([
        expect.objectContaining({ url: 'chrome://extensions/shortcuts' }),
      ])
    );
    expect(screen.queryByRole('dialog', { name: /^What's new/ })).toBeNull();
    await waitFor(() =>
      expect(chrome.localArea()).not.toHaveProperty(WHATS_NEW_SINCE_KEY)
    );
  });

  test('CONTROL: 2.7.0’s own entries offer no Change shortcuts', async () => {
    await renderWithProviders(<MainContainer />, {
      seed: seedFrom('2.6.0', { platformOs: 'mac', commands: bound('⌥⇧P') }),
      seedStore: (s) =>
        s.dispatch(openWhatsNew(releasesToShow('2.6.0', '2.7.0'))),
    });
    const d = within(await dialog());
    expect(d.queryByRole('button', { name: 'Change shortcuts' })).toBeNull();
  });
});
