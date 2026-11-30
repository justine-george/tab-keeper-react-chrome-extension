import { afterEach, describe, expect, test, vi } from 'vitest';

import {
  claimToolbarClick,
  type ClaimApi,
} from '../../../utils/functions/fullViewToolbarClick';

// KAN-1043. The full view sets its own tab's popup to '', so a toolbar click there reaches the worker.

function fakeApi(over: Partial<ClaimApi> = {}) {
  const set: [number, string][] = [];
  const api: ClaimApi = {
    currentTabId: async () => 9,
    setTabPopup: async (tabId, popup) => {
      set.push([tabId, popup]);
    },
    canOpenPopup: () => true,
    ...over,
  };
  return { api, set };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('claimToolbarClick', () => {
  test("sets its own tab's popup to none", async () => {
    const { api, set } = fakeApi();
    await claimToolbarClick(api);
    expect(set).toEqual([[9, '']]);
  });

  // Before Chrome 127 the worker cannot open the compact view, so the click keeps the popup.
  test('without openPopup: claims nothing', async () => {
    const { api, set } = fakeApi({ canOpenPopup: () => false });
    await claimToolbarClick(api);
    expect(set).toEqual([]);
  });

  test('not in a tab: claims nothing', async () => {
    const { api, set } = fakeApi({ currentTabId: async () => undefined });
    await claimToolbarClick(api);
    expect(set).toEqual([]);
  });

  test('never rejects: a refusal is logged', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const { api } = fakeApi({
      setTabPopup: () => Promise.reject(new Error('setPopup refused')),
    });
    await expect(claimToolbarClick(api)).resolves.toBe(undefined);
    expect(warn).toHaveBeenCalled();
  });
});
