import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  CLOSE_COMPACT_VIEW_MESSAGE,
  isCloseCompactViewRequest,
  askUntilClosed,
  listenForCloseCompactView,
} from '../../../utils/functions/closeCompactView';
import { setupChromeFake } from '../../setup/chrome.fake';

// KAN-1039. ⌥⇧C with the compact view open: the worker asks, and only the popup closes.
// .tsx for jsdom: isTabView reads window.location.

const request = { type: CLOSE_COMPACT_VIEW_MESSAGE };

let handle: ReturnType<typeof setupChromeFake> | undefined;
let stop: (() => void) | undefined;

afterEach(() => {
  stop?.();
  stop = undefined;
  handle?.restore();
  handle = undefined;
  window.history.replaceState(null, '', '/index.html');
});

describe('listenForCloseCompactView', () => {
  test('the popup answers true, then closes', async () => {
    handle = setupChromeFake();
    const close = vi.fn();
    stop = listenForCloseCompactView(close);
    await expect(chrome.runtime.sendMessage(request)).resolves.toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('a full view neither answers nor closes', async () => {
    window.history.replaceState(null, '', '/index.html?view=tab');
    handle = setupChromeFake();
    const close = vi.fn();
    stop = listenForCloseCompactView(close);
    await expect(chrome.runtime.sendMessage(request)).resolves.not.toBe(true);
    expect(close).not.toHaveBeenCalled();
  });

  test('another message leaves the popup open', async () => {
    handle = setupChromeFake();
    const close = vi.fn();
    stop = listenForCloseCompactView(close);
    await chrome.runtime.sendMessage({ type: 'openInPopup' });
    expect(close).not.toHaveBeenCalled();
  });

  test('after stop, the ask closes nothing', async () => {
    handle = setupChromeFake();
    const close = vi.fn();
    listenForCloseCompactView(close)();
    await chrome.runtime.sendMessage(request);
    expect(close).not.toHaveBeenCalled();
  });
});

describe('isCloseCompactViewRequest', () => {
  test('reads only its own type', () => {
    expect(isCloseCompactViewRequest(request)).toBe(true);
    expect(isCloseCompactViewRequest({ type: 'shortcutCommand' })).toBe(false);
    expect(isCloseCompactViewRequest(null)).toBe(false);
    expect(isCloseCompactViewRequest('closeCompactView')).toBe(false);
  });
});

// A press while the popup still loads finds no listener yet; the worker asks again.
describe('askUntilClosed', () => {
  function fakeAsk(answers: boolean[], openFor = Infinity) {
    let asks = 0;
    let waits = 0;
    return {
      api: {
        ask: async () => answers[asks++] ?? false,
        isOpen: async () => waits < openFor,
        wait: async () => {
          waits += 1;
        },
      },
      asks: () => asks,
    };
  }

  test('an answer on the first ask ends it', async () => {
    const { api, asks } = fakeAsk([true]);
    await askUntilClosed(api);
    expect(asks()).toBe(1);
  });

  test('a popup still loading answers on a later ask', async () => {
    const { api, asks } = fakeAsk([false, false, true]);
    await askUntilClosed(api);
    expect(asks()).toBe(3);
  });

  test('a rejecting ask counts as no answer', async () => {
    let asks = 0;
    await askUntilClosed({
      ask: async () => {
        asks += 1;
        if (asks === 1) throw new Error('Receiving end does not exist.');
        return true;
      },
      isOpen: async () => true,
      wait: async () => {},
    });
    expect(asks).toBe(2);
  });

  test('a popup that closed some other way ends it', async () => {
    const { api, asks } = fakeAsk([], 2);
    await askUntilClosed(api);
    expect(asks()).toBe(2);
  });

  test('a popup that never answers rejects after the last ask', async () => {
    const { api, asks } = fakeAsk([]);
    await expect(askUntilClosed(api, 4)).rejects.toThrow(/did not close/);
    expect(asks()).toBe(4);
  });
});
