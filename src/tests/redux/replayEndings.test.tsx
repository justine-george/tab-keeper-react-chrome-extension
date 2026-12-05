import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { makeTestStore } from '../setup/makeStore';
import { installFakeLocks, type FakeLocks } from '../setup/fakeLocks';
import { setupChromeFake } from '../setup/chrome.fake';
import { leaveSetup } from '../../redux/firstOpenFollowUps';
import { showInFullView } from '../../redux/fullViewShow';
import { finishRunHere, skipRun, startRun } from '../../redux/firstRun';
import { openSetup } from '../../redux/slices/globalStateSlice';
import { SettingsCategory } from '../../redux/slices/settingsCategoryStateSlice';
import {
  beginSetup,
  finishSetup,
} from '../../redux/slices/settingsDataStateSlice';
import {
  newReplayRun,
  newRun,
  type RunView,
} from '../../utils/functions/firstRun';
import { TOAST_MESSAGES } from '../../utils/constants/common';

// KAN-1075. Run setup again and Show me around, started from Help, end back on Settings › Tour & setup.

type Store = ReturnType<typeof makeTestStore>['store'];

let locks: FakeLocks;
beforeEach(() => {
  localStorage.clear();
  locks = installFakeLocks();
  // Unpinned: a pin guide that still followed would open.
  setupChromeFake({ action: { isOnToolbar: false } });
});
afterEach(() => {
  locks.uninstall();
  localStorage.clear();
  history.replaceState(null, '', '?');
  vi.restoreAllMocks();
});

const inView = (view: RunView) =>
  history.replaceState(null, '', view === 'full' ? '?view=tab' : '?');

// Where the page is, and what it says, once openSettingsPage (an async thunk) has settled.
const ending = async (store: Store) => {
  await new Promise((resolve) => setTimeout(resolve, 0));
  const s = store.getState();
  return {
    page: s.globalState.isSettingsPage
      ? s.settingsCategoryState.find((c) => c.isSelected)?.name
      : 'home',
    toasts: s.globalState.toasts.map((t) => t.text),
    note: s.globalState.isReplayNoteOpen,
    setup: s.globalState.isSetupOpen,
    pinGuide: s.globalState.isPinGuideOpen,
  };
};

const ON_TOUR_AND_SETUP = {
  page: SettingsCategory.TOUR_AND_SETUP,
  note: false,
  setup: false,
  pinGuide: false,
};

describe('Run setup again', () => {
  beforeEach(() => inView('full'));

  test('Done lands on Tour & setup, with the setup toast', async () => {
    const { store } = makeTestStore();
    store.dispatch(showInFullView('setup'));
    await store.dispatch(leaveSetup({ kind: 'done' }));
    expect(await ending(store)).toEqual({
      ...ON_TOUR_AND_SETUP,
      toasts: [TOAST_MESSAGES.SETUP_REPLAY_DONE],
    });
  });

  test('Skip setup, ✕ or Esc with nothing changed lands on Tour & setup, with no toast', async () => {
    const { store } = makeTestStore();
    store.dispatch(showInFullView('setup'));
    await store.dispatch(leaveSetup({ kind: 'dismissed', hasChanged: false }));
    expect(await ending(store)).toEqual({ ...ON_TOUR_AND_SETUP, toasts: [] });
  });

  // Each pick applies at once, so a skip after one keeps it.
  test('Skip setup, ✕ or Esc after a change lands on Tour & setup, with the kept toast', async () => {
    const { store } = makeTestStore();
    store.dispatch(showInFullView('setup'));
    await store.dispatch(leaveSetup({ kind: 'dismissed', hasChanged: true }));
    expect(await ending(store)).toEqual({
      ...ON_TOUR_AND_SETUP,
      toasts: [TOAST_MESSAGES.SETUP_REPLAY_KEPT],
    });
  });

  test('CONTROL: a first-time setup’s Done stays home, with no toast', async () => {
    const { store } = makeTestStore();
    store.dispatch(beginSetup());
    store.dispatch(openSetup({ leadsToPinGuide: false }));
    await store.dispatch(leaveSetup({ kind: 'done' }));
    expect(await ending(store)).toMatchObject({ page: 'home', toasts: [] });
  });
});

describe.each<RunView>(['full', 'popup'])(
  'Show me around in the %s',
  (view) => {
    beforeEach(() => inView(view));

    const lastStep = view === 'full' ? 8 : 7;

    test('the last card lands on Tour & setup, with the tour toast and no note', async () => {
      const { store } = makeTestStore();
      store.dispatch(finishSetup());
      await store.dispatch(startRun({ ...newReplayRun(view), step: lastStep }));
      await store.dispatch(finishRunHere());
      expect(await ending(store)).toEqual({
        ...ON_TOUR_AND_SETUP,
        toasts: [TOAST_MESSAGES.TOUR_REPLAY_DONE],
      });
    });

    test('a skip mid-way lands on Tour & setup, with no note and no toast', async () => {
      const { store } = makeTestStore();
      await store.dispatch(startRun({ ...newReplayRun(view), step: 3 }));
      store.dispatch(skipRun());
      expect(await ending(store)).toEqual({ ...ON_TOUR_AND_SETUP, toasts: [] });
    });

    test('CONTROL: a first-run tour’s last card still shows the note, at home', async () => {
      const { store } = makeTestStore();
      store.dispatch(finishSetup());
      await store.dispatch(startRun(newRun(view, lastStep)));
      await store.dispatch(finishRunHere());
      expect(await ending(store)).toMatchObject({
        page: 'home',
        note: true,
        toasts: [],
      });
    });

    test('CONTROL: a first-run tour’s skip still shows the note, at home', async () => {
      const { store } = makeTestStore();
      await store.dispatch(startRun(newRun(view, 3)));
      store.dispatch(skipRun());
      expect(await ending(store)).toMatchObject({
        page: 'home',
        note: true,
        toasts: [],
      });
    });
  }
);

describe('Show me around in the full view, setup never done', () => {
  beforeEach(() => inView('full'));

  test('the last card opens setup as a replay; its Done lands on Tour & setup with the setup toast', async () => {
    const { store } = makeTestStore();
    await store.dispatch(startRun({ ...newReplayRun('full'), step: 8 }));
    await store.dispatch(finishRunHere());
    expect(await ending(store)).toMatchObject({
      page: 'home',
      note: false,
      setup: true,
      toasts: [],
    });
    expect(store.getState().globalState.isSetupReplay).toBe(true);
    await store.dispatch(leaveSetup({ kind: 'done' }));
    expect(await ending(store)).toEqual({
      ...ON_TOUR_AND_SETUP,
      toasts: [TOAST_MESSAGES.SETUP_REPLAY_DONE],
    });
  });
});
