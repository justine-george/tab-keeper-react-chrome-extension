import { afterEach, describe, expect, test } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import {
  ShortcutPress,
  ShortcutPressesProvider,
} from '../../components/common/shortcutPresses';
import { setupChromeFake } from '../setup/chrome.fake';
import type { ChromeFakeHandle } from '../setup/chrome.fake';

// KAN-1025. The worker asks the full view to press its control for ⌥⇧F / ⌥⇧C; the lowest rank drawn wins.

let handle: ChromeFakeHandle | undefined;

afterEach(() => {
  cleanup();
  handle?.restore();
  handle = undefined;
});

const ask = (command: string) =>
  chrome.runtime.sendMessage({ type: 'shortcutCommand', command });

function Controls({
  pressed,
  showFirst = true,
}: {
  pressed: string[];
  showFirst?: boolean;
}) {
  return (
    <ShortcutPressesProvider listens>
      <ShortcutPress
        command="open-full-view"
        rank={2}
        press={() => pressed.push('header back')}
      />
      {showFirst && (
        <ShortcutPress
          command="open-full-view"
          rank={1}
          press={() => pressed.push('chip')}
        />
      )}
      <ShortcutPress
        command="open-compact-view"
        rank={1}
        press={() => pressed.push('compact')}
      />
    </ShortcutPressesProvider>
  );
}

describe('ShortcutPressesProvider', () => {
  test('presses only the lowest rank and answers true', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    render(<Controls pressed={pressed} />);
    await expect(ask('open-full-view')).resolves.toBe(true);
    expect(pressed).toEqual(['chip']);
  });

  test('once rank 1 is gone, rank 2 is pressed', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    const { rerender } = render(<Controls pressed={pressed} />);
    rerender(<Controls pressed={pressed} showFirst={false} />);
    await expect(ask('open-full-view')).resolves.toBe(true);
    expect(pressed).toEqual(['header back']);
  });

  test('each command presses its own control', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    render(<Controls pressed={pressed} />);
    await expect(ask('open-compact-view')).resolves.toBe(true);
    expect(pressed).toEqual(['compact']);
  });

  test('with nothing drawn for a command it answers false', async () => {
    handle = setupChromeFake({});
    render(
      <ShortcutPressesProvider listens>
        <ShortcutPress command="open-full-view" rank={1} press={() => {}} />
      </ShortcutPressesProvider>
    );
    await expect(ask('open-compact-view')).resolves.toBe(false);
  });

  test('a null press is not drawn', async () => {
    handle = setupChromeFake({});
    render(
      <ShortcutPressesProvider listens>
        <ShortcutPress command="open-full-view" rank={1} press={null} />
      </ShortcutPressesProvider>
    );
    await expect(ask('open-full-view')).resolves.toBe(false);
  });

  test('a message that is no shortcut gets no answer from it', () => {
    handle = setupChromeFake({});
    type Listener = Parameters<typeof chrome.runtime.onMessage.addListener>[0];
    const listeners: Listener[] = [];
    const add = chrome.runtime.onMessage.addListener;
    Object.defineProperty(chrome.runtime.onMessage, 'addListener', {
      configurable: true,
      value: (listener: Listener) => {
        listeners.push(listener);
        add(listener);
      },
    });
    const pressed: string[] = [];
    render(<Controls pressed={pressed} />);
    expect(listeners).toHaveLength(1);
    const answers: unknown[] = [];
    const kept = listeners[0]?.({ type: 'openInPopup' }, {}, (answer) =>
      answers.push(answer)
    );
    expect(kept).toBeUndefined();
    expect(answers).toEqual([]);
    expect(pressed).toEqual([]);
  });

  test('a provider that does not listen never answers', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    render(
      <ShortcutPressesProvider listens={false}>
        <ShortcutPress
          command="open-full-view"
          rank={1}
          press={() => pressed.push('chip')}
        />
      </ShortcutPressesProvider>
    );
    await expect(ask('open-full-view')).resolves.toBeUndefined();
    expect(pressed).toEqual([]);
  });

  test('a press outside any provider is harmless', () => {
    handle = setupChromeFake({});
    expect(() =>
      render(
        <ShortcutPress command="open-full-view" rank={1} press={() => {}} />
      )
    ).not.toThrow();
  });
});
