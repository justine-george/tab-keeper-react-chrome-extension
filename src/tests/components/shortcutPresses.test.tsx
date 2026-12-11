import { afterEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

import {
  ShortcutPress,
  ShortcutPressesProvider,
} from '../../components/common/shortcutPresses';
import { setupChromeFake } from '../setup/chrome.fake';
import type { ChromeFakeHandle } from '../setup/chrome.fake';

// KAN-1025. The worker asks the full view to press its control for ⌥⇧G / ⌥⇧C; the lowest rank drawn wins.

let handle: ChromeFakeHandle | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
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

// Final review, Important 2: a press under a modal (setup) would open a card nobody can see.
describe('under a modal', () => {
  test('answers true and presses nothing', async () => {
    handle = setupChromeFake({});
    const modal = document.createElement('dialog');
    const query = document.querySelector.bind(document);
    vi.spyOn(document, 'querySelector').mockImplementation(
      (selector: string) =>
        selector === 'dialog:modal' ? modal : query(selector)
    );
    const pressed: string[] = [];
    render(<Controls pressed={pressed} />);
    await expect(ask('open-full-view')).resolves.toBe(true);
    expect(pressed).toEqual([]);
  });
});

// Final review, Important 1: Settings draws none of the controls, so the card had nowhere to show.
describe('with nothing drawn for the command', () => {
  function Revealing({
    drawn,
    reveals,
    pressed,
    fellBack,
  }: {
    drawn: boolean;
    reveals: boolean;
    pressed: string[];
    fellBack: string[];
  }) {
    return (
      <ShortcutPressesProvider
        listens
        reveal={() => reveals}
        fallback={(command) => fellBack.push(command)}
      >
        {drawn && (
          <>
            <ShortcutPress
              command="open-full-view"
              rank={2}
              press={() => pressed.push('header back')}
            />
            <ShortcutPress
              command="open-full-view"
              rank={1}
              press={() => pressed.push('chip')}
            />
          </>
        )}
      </ShortcutPressesProvider>
    );
  }

  test('a reveal that brings the controls presses the lowest rank once they draw', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    const fellBack: string[] = [];
    const props = { reveals: true, pressed, fellBack };
    const { rerender } = render(<Revealing drawn={false} {...props} />);
    await expect(ask('open-full-view')).resolves.toBe(true);
    expect(pressed).toEqual([]);
    rerender(<Revealing drawn {...props} />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(pressed).toEqual(['chip']);
    expect(fellBack).toEqual([]);
  });

  test('a reveal that brings nothing falls back to the plain action', async () => {
    handle = setupChromeFake({});
    vi.useFakeTimers();
    const pressed: string[] = [];
    const fellBack: string[] = [];
    render(
      <Revealing drawn={false} reveals pressed={pressed} fellBack={fellBack} />
    );
    await expect(ask('open-full-view')).resolves.toBe(true);
    await act(async () => {
      vi.advanceTimersByTime(2000);
    });
    expect(pressed).toEqual([]);
    expect(fellBack).toEqual(['open-full-view']);
  });

  test('with nothing to reveal it answers false, for the worker to act', async () => {
    handle = setupChromeFake({});
    const pressed: string[] = [];
    const fellBack: string[] = [];
    render(
      <Revealing
        drawn={false}
        reveals={false}
        pressed={pressed}
        fellBack={fellBack}
      />
    );
    await expect(ask('open-full-view')).resolves.toBe(false);
    expect(fellBack).toEqual([]);
  });
});
