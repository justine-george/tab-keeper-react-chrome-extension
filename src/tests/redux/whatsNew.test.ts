import { afterEach, describe, expect, it, test, vi } from 'vitest';

vi.hoisted(() => {
  const g = globalThis as unknown as { window?: unknown };
  g.window = g.window ?? globalThis;
  (g.window as { screen?: unknown }).screen = { height: 1080, width: 1920 };
});

vi.mock('../../utils/functions/external', () => ({
  loadFromFirestore: vi.fn(),
  saveToFirestore: vi.fn(),
}));

import { makeTestStore } from '../setup/makeStore';
import { setupChromeFake } from '../setup/chrome.fake';
import { answerWhatsNew, decideWhatsNew } from '../../redux/whatsNew';
import { noteReviewMoment } from '../../redux/reviewAsk';
import { SettingsCategory } from '../../redux/slices/settingsCategoryStateSlice';
import { WHATS_NEW_SINCE_KEY } from '../../utils/functions/whatsNewSince';
import {
  releasesToShow,
  type ShownRelease,
} from '../../utils/functions/whatsNew';

// KAN-861. Deciding whether What's new shows on this open, and what each answer does.

const DAY = 24 * 3600_000;

let handle: ReturnType<typeof setupChromeFake> | undefined;

afterEach(() => {
  handle?.restore();
  handle = undefined;
  localStorage.clear();
  vi.restoreAllMocks();
});

const stored = () => handle?.localArea()[WHATS_NEW_SINCE_KEY];

// A manifest far ahead, so every listed release counts as shipped.
const start = (localArea?: Record<string, unknown>) => {
  handle = setupChromeFake({ localArea, manifestVersion: '99.0.0' });
  return makeTestStore().store;
};

describe('deciding', () => {
  test('after an update, it opens the shipped release', async () => {
    const store = start({ [WHATS_NEW_SINCE_KEY]: '2.6.0' });

    const opener = await decideWhatsNew(store.dispatch);

    expect(opener).not.toBeNull();
    opener?.();
    const shown = store.getState().globalState.whatsNew;
    expect(shown?.map((r) => r.version)).toEqual(['2.7.0']);
    expect(shown?.[0].entries[0].titleKey).toBe('WhatsNewViewKeysTitle');
    expect(stored()).toBe('2.6.0');
  });

  test('no key: nothing, and nothing written', async () => {
    const store = start();
    const set = vi.spyOn(chrome.storage.local, 'set');
    const remove = vi.spyOn(chrome.storage.local, 'remove');

    expect(await decideWhatsNew(store.dispatch)).toBeNull();
    expect(set).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it.each(['abc', '99.0.0', '100.0.0'])(
    'a since of %s: nothing, and the key is removed',
    async (since) => {
      const store = start({ [WHATS_NEW_SINCE_KEY]: since });

      expect(await decideWhatsNew(store.dispatch)).toBeNull();
      await vi.waitFor(() =>
        expect(handle?.localArea()).not.toHaveProperty(WHATS_NEW_SINCE_KEY)
      );
    }
  );
});

describe('answering', () => {
  const entry = (settingsPage?: SettingsCategory) => ({
    titleKey: 'T',
    bodyKey: 'B',
    settingsPage,
    holdsReviewAsk: false,
  });
  const holdingAsk: ShownRelease[] = [
    {
      version: '2.1.0',
      fixesOnly: false,
      entries: [{ ...entry(), holdsReviewAsk: true }],
    },
  ];
  const notHoldingAsk: ShownRelease[] = [
    {
      version: '2.1.0',
      fixesOnly: false,
      entries: [entry(SettingsCategory.SESSIONS)],
    },
  ];

  // Installed two days ago, so an ask is allowed.
  const answering = () => {
    localStorage.setItem(
      'settingsData',
      JSON.stringify({ extensionInstalledTime: Date.now() - 2 * DAY })
    );
    return start({ [WHATS_NEW_SINCE_KEY]: '2.0.1' });
  };

  const settings = (store: ReturnType<typeof answering>) =>
    store.getState().settingsDataState;

  test('Got it after an entry that holds the ask notes no moment', async () => {
    const store = answering();

    store.dispatch(answerWhatsNew('gotIt', holdingAsk));

    await vi.waitFor(() =>
      expect(handle?.localArea()).not.toHaveProperty(WHATS_NEW_SINCE_KEY)
    );
    expect(store.getState().globalState.whatsNew).toBeNull();
    expect(settings(store).pendingReviewAsk).toBeNull();
  });

  // His 12-08 call: 2.7.0's real entries hold nothing back.
  test("Got it on 2.7.0's entries notes 'updated'", () => {
    const store = answering();

    store.dispatch(answerWhatsNew('gotIt', releasesToShow('2.6.0', '2.7.0')));

    expect(settings(store).pendingReviewAsk?.moment).toEqual({
      kind: 'updated',
    });
  });

  test("Got it without one notes 'updated'", () => {
    const store = answering();

    store.dispatch(answerWhatsNew('gotIt', notHoldingAsk));

    expect(settings(store).pendingReviewAsk?.moment).toEqual({
      kind: 'updated',
    });
  });

  it.each(['openSettings', 'dismissed'] as const)(
    '%s never notes one',
    async (answer) => {
      const store = answering();

      store.dispatch(answerWhatsNew(answer, notHoldingAsk));

      await vi.waitFor(() =>
        expect(handle?.localArea()).not.toHaveProperty(WHATS_NEW_SINCE_KEY)
      );
      expect(settings(store).pendingReviewAsk).toBeNull();
    }
  );

  // KAN-1045. Someone who rated or said never before pauses existed is asked
  // after this update's What's new, however they close it (his call, 11-30).
  const answeringAfterOldAnswer = (earlier: object) => {
    localStorage.setItem(
      'settingsData',
      JSON.stringify({
        extensionInstalledTime: Date.now() - 400 * DAY,
        ...earlier,
      })
    );
    return start({ [WHATS_NEW_SINCE_KEY]: '2.0.1' });
  };

  it.each([
    ['rated', { isUserRatedAndReviewed: true }],
    ['said never', { isNeverAskAgainToRate: true }],
  ])("someone who %s before: ✕ or Esc notes 'updated'", (_, earlier) => {
    const store = answeringAfterOldAnswer(earlier);

    store.dispatch(answerWhatsNew('dismissed', notHoldingAsk));

    expect(settings(store).pendingReviewAsk?.moment).toEqual({
      kind: 'updated',
    });
  });

  test('CONTROL: once their pause is stamped, ✕ notes nothing', () => {
    const store = answeringAfterOldAnswer({
      isUserRatedAndReviewed: true,
      reviewAskPausedAt: Date.now() - 300 * DAY,
    });

    store.dispatch(answerWhatsNew('dismissed', notHoldingAsk));

    expect(settings(store).pendingReviewAsk).toBeNull();
  });

  test('and still nothing after a default change', () => {
    const store = answeringAfterOldAnswer({ isUserRatedAndReviewed: true });

    store.dispatch(answerWhatsNew('dismissed', holdingAsk));

    expect(settings(store).pendingReviewAsk).toBeNull();
  });

  test("Open Settings opens Settings at the entry's page", async () => {
    const store = answering();

    store.dispatch(answerWhatsNew('openSettings', notHoldingAsk));

    await vi.waitFor(() =>
      expect(store.getState().globalState.isSettingsPage).toBe(true)
    );
    const selected = store
      .getState()
      .settingsCategoryState.find((c) => c.isSelected);
    expect(selected?.name).toBe(SettingsCategory.SESSIONS);
  });

  test("a default change clears another page's waiting ask", () => {
    const store = answering();
    store.dispatch(noteReviewMoment({ kind: 'restored' }));
    expect(settings(store).pendingReviewAsk).not.toBeNull();

    store.dispatch(answerWhatsNew('gotIt', holdingAsk));

    expect(settings(store).pendingReviewAsk).toBeNull();
  });

  test('CONTROL: a dismissal with no default change keeps it', () => {
    const store = answering();
    store.dispatch(noteReviewMoment({ kind: 'restored' }));

    store.dispatch(answerWhatsNew('dismissed', notHoldingAsk));

    expect(settings(store).pendingReviewAsk?.moment).toEqual({
      kind: 'restored',
    });
  });
});
