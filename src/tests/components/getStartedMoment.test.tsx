import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import MainContainer from '../../components/MainContainer';
import {
  renderWithProviders,
  type RenderWithProvidersResult,
} from '../setup/renderWithProviders';
import {
  SHUTTER_EASE,
  playHelloEntrance,
  playGetStarted,
  type Animatable,
} from '../../components/modals/getStartedMotion';
import { openCloudConsentModal } from '../../redux/slices/globalStateSlice';
import { beginSetup } from '../../redux/slices/settingsDataStateSlice';
import {
  installFakeAudio,
  startedTicks,
  uninstallFakeAudio,
} from '../setup/audioFake';
import { newRun } from '../../utils/functions/firstRun';

// jsdom has no Web Animations: a fake records each run and the test finishes it.

interface Run {
  target: Element;
  keyframes: unknown;
  release: () => void;
  isFinished: () => boolean;
  isCancelled: () => boolean;
}
let runs: Run[] = [];

function installAnimate(): void {
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(this: Element, keyframes: unknown) {
      let release: () => void = () => undefined;
      let fail: () => void = () => undefined;
      let isFinished = false;
      let isCancelled = false;
      const finished = new Promise<unknown>((resolve, reject) => {
        release = () => resolve(undefined);
        fail = () => reject(new Error('cancelled'));
      });
      const run: Run = {
        target: this,
        keyframes,
        release,
        isFinished: () => isFinished,
        isCancelled: () => isCancelled,
      };
      finished.catch(() => undefined);
      runs.push(run);
      return {
        finished,
        cancel: () => {
          isCancelled = true;
          fail();
        },
        finish: () => {
          isFinished = true;
        },
      };
    },
  });
}

const welcome = (store: { dispatch: (action: unknown) => void }) => {
  store.dispatch(beginSetup());
  store.dispatch(openCloudConsentModal({ variant: 'welcome' }));
};
const getStarted = () => screen.getByRole('button', { name: 'Get started' });
// The loop plays on open; the moment's runs are the ones started by the press.
function pressGetStarted(): { moment: () => Run[]; loop: Run[] } {
  const loop = [...runs];
  fireEvent.click(getStarted());
  return { moment: () => runs.slice(loop.length), loop };
}
const welcomeDialog = () =>
  document.querySelector('dialog[aria-labelledby~="cloud-consent-title"]');
const FULL_RUN = newRun('full', 0, 'welcome', 'popup');
const microtasks = () =>
  act(async () => {
    for (let i = 0; i < 5; i += 1) await Promise.resolve();
  });

beforeEach(() => {
  runs = [];
  localStorage.clear();
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
  uninstallFakeAudio();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('the moment on the welcome', () => {
  test('the loop ends at once, then press, the shutter, the hold, the welcome leaves; then the full-view run is recorded', async () => {
    installAnimate();
    const { store } = await renderWithProviders(<MainContainer />, {
      seedStore: welcome,
    });
    expect(
      document.querySelector('[data-hero-frame="start"]')
    ).toBeInTheDocument();
    const { moment, loop } = pressGetStarted();
    expect(loop).toHaveLength(13);
    expect(loop.every((r) => r.isFinished())).toBe(true);
    expect(moment().map((r) => r.target)).toEqual([getStarted()]);

    moment()[0].release();
    await waitFor(() => expect(moment()).toHaveLength(2));
    expect(moment()[1].target).toHaveAttribute('data-mark-part', 'shutter');
    expect(moment()[1].target.closest('#cloud-consent-brand')).not.toBeNull();

    moment()[1].release();
    await waitFor(() => expect(moment()).toHaveLength(3));
    // KAN-513. The hold: the welcome stays put after the click.
    expect(moment()[2].target).toBe(welcomeDialog());
    moment()[2].release();
    await waitFor(() => expect(moment()).toHaveLength(4));
    expect(moment()[3].target).toBe(welcomeDialog());
    expect(store.getState().globalState.isCloudConsentModalOpen).toBe(true);

    expect(store.getState().settingsDataState.firstRun).toBeNull();

    moment()[3].release();
    await waitFor(() =>
      expect(store.getState().settingsDataState.firstRun).toEqual(FULL_RUN)
    );
    expect(store.getState().globalState.isCloudConsentModalOpen).toBe(false);
  });

  test('a second press while it plays does nothing', async () => {
    installAnimate();
    await renderWithProviders(<MainContainer />, { seedStore: welcome });
    const { moment } = pressGetStarted();
    fireEvent.click(getStarted());
    expect(moment()).toHaveLength(1);
  });

  test('Esc while it plays cuts it short, and Get started completes (R12)', async () => {
    installAnimate();
    const { store } = await renderWithProviders(<MainContainer />, {
      seedStore: welcome,
    });
    const { moment } = pressGetStarted();
    const dialog = welcomeDialog();
    if (dialog === null) throw new Error('no welcome');
    fireEvent(
      dialog,
      new Event('cancel', { bubbles: false, cancelable: true })
    );
    await waitFor(() =>
      expect(store.getState().settingsDataState.firstRun).toEqual(FULL_RUN)
    );
    expect(store.getState().globalState.isCloudConsentModalOpen).toBe(false);
    // Neither Show me here's run nor a skip ran under it.
    expect(store.getState().globalState.isReplayNoteOpen).toBe(false);
    // The press it cancelled finishing late starts nothing after it.
    moment()[0].release();
    await microtasks();
    expect(moment()).toHaveLength(1);
  });

  // Every run record written and every card drawn from now on.
  function watchRunStarts(store: RenderWithProvidersResult['store']) {
    const views: string[] = [];
    let cards = 0;
    const unsubscribe = store.subscribe(() => {
      const run = store.getState().settingsDataState.firstRun;
      if (run !== null && views[views.length - 1] !== run.view)
        views.push(run.view);
    });
    const observer = new MutationObserver(() => {
      if (document.querySelector('[data-coach-mark]') !== null) cards += 1;
    });
    observer.observe(document.body, { childList: true, subtree: true });
    return {
      read: () => {
        unsubscribe();
        observer.disconnect();
        return { views, cards };
      },
    };
  }

  test('Show me here while it plays neither closes the welcome nor starts the popup run; Get started completes', async () => {
    installAnimate();
    installFakeAudio();
    const { store } = await renderWithProviders(<MainContainer />, {
      seedStore: welcome,
    });
    const watch = watchRunStarts(store);
    const { moment } = pressGetStarted();
    fireEvent.click(screen.getByRole('button', { name: 'Show me here' }));
    // Whatever of the beat is still to play, played out.
    for (let i = 0; i < 3; i += 1) {
      moment()[i]?.release();
      await microtasks();
    }
    await waitFor(() =>
      expect(store.getState().settingsDataState.firstRun).toEqual(FULL_RUN)
    );
    expect(store.getState().globalState.isCloudConsentModalOpen).toBe(false);
    expect(watch.read()).toEqual({ views: ['full'], cards: 0 });
    expect(startedTicks()).toEqual([]);
  });

  test('CONTROL: Show me here with no beat playing starts the popup run, and the watch sees it', async () => {
    installAnimate();
    const { store } = await renderWithProviders(<MainContainer />, {
      seedStore: welcome,
    });
    const watch = watchRunStarts(store);
    fireEvent.click(screen.getByRole('button', { name: 'Show me here' }));
    await waitFor(() =>
      expect(store.getState().globalState.isRunHere).toBe(true)
    );
    await microtasks();
    const seen = watch.read();
    expect(seen.views).toEqual(['popup']);
    expect(seen.cards).toBeGreaterThan(0);
  });
});

describe('playGetStarted and playHelloEntrance', () => {
  function fakeTarget(
    log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[]
  ) {
    const pending: (() => void)[] = [];
    const target: Animatable = {
      animate: (keyframes, options) => {
        log.push({ keyframes, options });
        const finished = new Promise<unknown>((resolve) => {
          pending.push(() => resolve(undefined));
        });
        return { finished, cancel: () => undefined };
      },
    };
    return { target, finishAll: () => pending.forEach((done) => done()) };
  }

  test('the spec’s keyframes, durations and easings', async () => {
    const log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] =
      [];
    const button = fakeTarget(log);
    const shutter = fakeTarget(log);
    const dialog = fakeTarget(log);
    const logAtShutter: number[] = [];
    const logAtStart: number[] = [];
    const motion = playGetStarted({
      button: button.target,
      shutter: { element: shutter.target, slideUnits: -16 },
      dialog: dialog.target,
      onShutterStart: () => logAtStart.push(log.length),
      onShutterShut: () => logAtShutter.push(log.length),
    });
    button.finishAll();
    await vi.waitFor(() => expect(log).toHaveLength(2));
    // KAN-513. The sound gets ready as the shutter starts to slide, but does not play ...
    expect(logAtStart).toEqual([2]);
    await Promise.resolve();
    expect(logAtShutter).toEqual([]);
    shutter.finishAll();
    await vi.waitFor(() => expect(log).toHaveLength(3));
    // ... but once it has shut, before the hold starts.
    expect(logAtShutter).toEqual([2]);
    dialog.finishAll();
    await vi.waitFor(() => expect(log).toHaveLength(4));
    dialog.finishAll();
    expect(await motion.finished).toBe(true);

    expect(log[0]).toEqual({
      keyframes: [
        { transform: 'scale(1)' },
        { transform: 'scale(0.96)' },
        { transform: 'scale(1)' },
      ],
      options: { duration: 150, easing: 'ease-out' },
    });
    expect(log[1]).toEqual({
      keyframes: [
        { transform: 'translateX(0px)' },
        { transform: 'translateX(-16px)', offset: 0.5 },
        { transform: 'translateX(0px)' },
      ],
      options: { duration: 250, easing: 'ease-in-out' },
    });
    // KAN-513. The dialog holds still for 400ms after the click.
    expect(log[2]).toEqual({
      keyframes: [
        { opacity: 1, transform: 'translate(-50%, -50%)' },
        { opacity: 1, transform: 'translate(-50%, -50%)' },
      ],
      options: { duration: 400 },
    });
    expect(log[3]).toEqual({
      keyframes: [
        { opacity: 1, transform: 'translate(-50%, -50%)' },
        { opacity: 0, transform: 'translate(-50%, calc(-50% - 8px))' },
      ],
      options: { duration: 150, easing: 'ease-in', fill: 'forwards' },
    });
    expect(SHUTTER_EASE).toBe('ease-in-out');
  });

  test('a mark without its shutter still presses and leaves, with no click', async () => {
    const log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] =
      [];
    const button = fakeTarget(log);
    const dialog = fakeTarget(log);
    const onShutterShut = vi.fn();
    const motion = playGetStarted({
      button: button.target,
      shutter: null,
      dialog: dialog.target,
      onShutterStart: vi.fn(),
      onShutterShut,
    });
    button.finishAll();
    await vi.waitFor(() => expect(log).toHaveLength(2));
    dialog.finishAll();
    expect(await motion.finished).toBe(true);
    expect(onShutterShut).not.toHaveBeenCalled();
  });

  test('a cancel while the shutter slides never clicks (KAN-513)', async () => {
    const log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] =
      [];
    const button = fakeTarget(log);
    const shutter = fakeTarget(log);
    const dialog = fakeTarget(log);
    const onShutterShut = vi.fn();
    const motion = playGetStarted({
      button: button.target,
      shutter: { element: shutter.target, slideUnits: -16 },
      dialog: dialog.target,
      onShutterStart: vi.fn(),
      onShutterShut,
    });
    button.finishAll();
    await vi.waitFor(() => expect(log).toHaveLength(2));
    motion.cancel();
    shutter.finishAll();
    expect(await motion.finished).toBe(false);
    expect(onShutterShut).not.toHaveBeenCalled();
  });

  test('a cancel between the press finishing and the shutter moving never clicks', async () => {
    const log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] =
      [];
    const button = fakeTarget(log);
    const shutter = fakeTarget(log);
    const dialog = fakeTarget(log);
    const onShutterShut = vi.fn();
    const motion = playGetStarted({
      button: button.target,
      shutter: { element: shutter.target, slideUnits: -16 },
      dialog: dialog.target,
      onShutterStart: vi.fn(),
      onShutterShut,
    });
    // The press settles, and the cancel lands before the continuation runs.
    button.finishAll();
    motion.cancel();
    expect(await motion.finished).toBe(false);
    expect(onShutterShut).not.toHaveBeenCalled();
  });

  test('Hello enters: opacity 0 to 1, scale 0.97 to 1, 220ms', () => {
    const log: { keyframes: Keyframe[]; options: KeyframeAnimationOptions }[] =
      [];
    playHelloEntrance(fakeTarget(log).target);
    expect(log).toEqual([
      {
        keyframes: [
          { opacity: 0, transform: 'translate(-50%, -50%) scale(0.97)' },
          { opacity: 1, transform: 'translate(-50%, -50%) scale(1)' },
        ],
        options: { duration: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' },
      },
    ]);
  });
});
