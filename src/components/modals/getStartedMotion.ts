// The get-started moment animates only transform and opacity.
import { MARK_CLICK } from '../common/tabKeeperMarkMotion';

// Web Animations durations, so not DURATION's (CSS transitions).
export const GET_STARTED = {
  PRESS_MS: 150,
  SHUTTER_MS: 250,
  // KAN-513. The closed floppy rests after the click, so the sound lands before the dialog goes.
  HOLD_MS: 400,
  LEAVE_MS: 150,
} as const;
export const SHUTTER_EASE = 'ease-in-out';
export const HELLO_ENTRANCE = {
  MS: 220,
  EASE: 'cubic-bezier(0.32, 0.72, 0, 1)',
} as const;
// The modals centre themselves with this transform, so every dialog frame keeps it.
const CENTRED = 'translate(-50%, -50%)';

export interface RunningAnimation {
  readonly finished: Promise<unknown>;
  cancel(): void;
}

export interface Animatable {
  animate(
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions
  ): RunningAnimation;
}

export interface GetStartedParts {
  button: Animatable;
  // The welcome mark's shutter and how far it slides, in the mark's own units.
  shutter: { element: Animatable; slideUnits: number } | null;
  dialog: Animatable;
  // Called once as the shutter starts to slide: time to get the click ready.
  onShutterStart: () => void;
  // Called once as the shutter shuts; a beat cut short before then never calls it.
  onShutterShut: () => void;
}

// The shutter of the floppy mark inside the element `holderId` names, or null when it holds none.
export function markShutter(
  dialog: Element,
  holderId: string
): GetStartedParts['shutter'] {
  const element = dialog.querySelector(
    `#${holderId} [data-mark-part="shutter"]`
  );
  return element === null
    ? null
    : { element, slideUnits: MARK_CLICK.SHUTTER_PX };
}

export interface Motion {
  // True once all of it ran; false when it was cancelled first.
  finished: Promise<boolean>;
  cancel(): void;
}

export function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

// No Web Animations (jsdom, or an old engine): no moment, straight on.
export function canAnimate(element: Element): boolean {
  return typeof element.animate === 'function';
}

export function playGetStarted(parts: GetStartedParts): Motion {
  const running: RunningAnimation[] = [];
  let isCancelled = false;
  const run = async (
    target: Animatable,
    keyframes: Keyframe[],
    options: KeyframeAnimationOptions
  ) => {
    if (isCancelled) throw new Error('cancelled');
    const animation = target.animate(keyframes, options);
    running.push(animation);
    await animation.finished;
  };
  const finished = (async () => {
    try {
      await run(
        parts.button,
        [
          { transform: 'scale(1)' },
          { transform: 'scale(0.96)' },
          { transform: 'scale(1)' },
        ],
        { duration: GET_STARTED.PRESS_MS, easing: 'ease-out' }
      );
      if (parts.shutter !== null) {
        const shutter = run(
          parts.shutter.element,
          [
            { transform: 'translateX(0px)' },
            {
              transform: `translateX(${parts.shutter.slideUnits}px)`,
              offset: 0.5,
            },
            { transform: 'translateX(0px)' },
          ],
          { duration: GET_STARTED.SHUTTER_MS, easing: SHUTTER_EASE }
        );
        // The slide runs off the main thread, so readying the sound here does not stall it.
        if (!isCancelled) parts.onShutterStart();
        await shutter;
        if (!isCancelled) parts.onShutterShut();
        // A still animation rather than a timer, so a cancel ends the hold like every other step.
        await run(
          parts.dialog,
          [
            { opacity: 1, transform: CENTRED },
            { opacity: 1, transform: CENTRED },
          ],
          { duration: GET_STARTED.HOLD_MS }
        );
      }
      await run(
        parts.dialog,
        [
          { opacity: 1, transform: CENTRED },
          { opacity: 0, transform: 'translate(-50%, calc(-50% - 8px))' },
        ],
        { duration: GET_STARTED.LEAVE_MS, easing: 'ease-in', fill: 'forwards' }
      );
      return !isCancelled;
    } catch {
      return false;
    }
  })();
  return {
    finished,
    cancel: () => {
      isCancelled = true;
      running.forEach((animation) => animation.cancel());
    },
  };
}

// Hello enters from 0.97 and transparent.
export function playHelloEntrance(dialog: Animatable): void {
  dialog.animate(
    [
      { opacity: 0, transform: `${CENTRED} scale(0.97)` },
      { opacity: 1, transform: `${CENTRED} scale(1)` },
    ],
    { duration: HELLO_ENTRANCE.MS, easing: HELLO_ENTRANCE.EASE }
  );
}
