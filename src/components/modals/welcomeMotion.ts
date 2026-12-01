import { EASE } from '../../styles/scale';

// KAN-1053. B2's beats, from the mock; Web Animations timings, so not DURATION's (CSS transitions).
export const WELCOME_LOOP = {
  SAVE_AT_MS: 300,
  FLASH_MS: 420,
  INTO_AT_MS: 560,
  ARC_MS: 560,
  TAB_STAGGER_MS: 90,
  LIFT_PX: 34,
  SMALLEST: 0.4,
  ROOM_AT_MS: 980,
  NEW_ROW_AT_MS: 1060,
  SLIDE_MS: 380,
  CLOSE_AT_MS: 1600,
  CLOSE_MS: 320,
  CLOSED_SCALE: 0.9,
  OPEN_AT_MS: 2240,
  OPEN_FLASH_MS: 460,
  BACK_AT_MS: 2440,
  RETURN_MS: 380,
  OUT_AT_MS: 2520,
  ROW_PX: 30,
} as const;

// Where a tab's top-left lands, from the new row's top-left: 2.5 px in from its first line's start.
const TAB_LANDING_IN_ROW = { X: 28.5, Y: 10.5 } as const;
// The new row drops in from this far above its place.
const NEW_ROW_DROP_PX = 8;
// A tab at the top of its arc, a little smaller than in its strip.
const ARC_TOP_SCALE = 0.9;

export interface HeroLoop {
  // Get started: every running beat jumps to its end.
  finish(): void;
  // A remount: drops the fill, so a replay starts from the start frame.
  cancel(): void;
  // True once every beat has ended or been finished; false if any was cancelled.
  readonly done: Promise<boolean>;
}

const NO_LOOP: HeroLoop = {
  finish: () => undefined,
  cancel: () => undefined,
  done: Promise.resolve(false),
};

// B2 once, about 3.3 s: Save, the tabs into a new row, the window closes, Open, it comes back.
export function playWelcomeLoop(hero: HTMLElement): HeroLoop {
  const L = WELCOME_LOOP;
  const parts = (name: string) => [
    ...hero.querySelectorAll<HTMLElement>(`[data-hero-part="${name}"]`),
  ];
  const drawing = hero.querySelector<HTMLElement>('[data-hero-drawing]');
  const [windowBox] = parts('window');
  const [newRow] = parts('row-new');
  if (!drawing || !windowBox || !newRow) return NO_LOOP;
  const running: Animation[] = [];
  // A part's first beat holds its start until its delay; a return beat must not.
  const play = (
    el: Element,
    keyframes: Keyframe[],
    timing: KeyframeAnimationOptions
  ) => {
    running.push(el.animate(keyframes, { fill: 'both', ...timing }));
  };
  const playReturn = (
    el: Element,
    keyframes: Keyframe[],
    timing: KeyframeAnimationOptions
  ) => play(el, keyframes, { ...timing, fill: 'forwards' });
  const flash = [{ opacity: 0 }, { opacity: 1, offset: 0.4 }, { opacity: 0 }];
  // Rects are on screen: undo the fit and any ancestor's scale (Hello's entrance) or every arc lands short.
  const scale =
    drawing.offsetWidth > 0
      ? drawing.getBoundingClientRect().width / drawing.offsetWidth
      : 1;
  // Measured before any beat: the new row's own beat moves it.
  const rowBox = newRow.getBoundingClientRect();

  parts('save-flash').forEach((saveFlash) =>
    play(saveFlash, flash, { duration: L.FLASH_MS, delay: L.SAVE_AT_MS })
  );
  parts('tab').forEach((tab, i) => {
    const from = tab.getBoundingClientRect();
    const dx = (rowBox.left - from.left) / scale + TAB_LANDING_IN_ROW.X;
    const dy = (rowBox.top - from.top) / scale + TAB_LANDING_IN_ROW.Y;
    const inStrip = { transform: 'translate(0px, 0px) scale(1)', opacity: 1 };
    const arcTop = {
      transform: `translate(${dx / 2}px, ${dy / 2 - L.LIFT_PX}px) scale(${ARC_TOP_SCALE})`,
      opacity: 1,
      offset: 0.5,
    };
    const inRow = {
      transform: `translate(${dx}px, ${dy}px) scale(${L.SMALLEST})`,
      opacity: 0,
    };
    play(tab, [inStrip, arcTop, inRow], {
      duration: L.ARC_MS,
      delay: L.INTO_AT_MS + i * L.TAB_STAGGER_MS,
      easing: 'ease-in-out',
    });
    playReturn(tab, [inRow, arcTop, inStrip], {
      duration: L.ARC_MS,
      delay: L.OUT_AT_MS + i * L.TAB_STAGGER_MS,
      easing: 'ease-in-out',
    });
  });
  parts('row').forEach((row) =>
    play(
      row,
      [
        { transform: 'translateY(0px)' },
        { transform: `translateY(${L.ROW_PX}px)` },
      ],
      { duration: L.SLIDE_MS, delay: L.ROOM_AT_MS, easing: EASE.OUT }
    )
  );
  play(
    newRow,
    [
      { opacity: 0, transform: `translateY(-${NEW_ROW_DROP_PX}px)` },
      { opacity: 1, transform: 'translateY(0px)' },
    ],
    { duration: L.SLIDE_MS, delay: L.NEW_ROW_AT_MS, easing: EASE.OUT }
  );
  const open = { opacity: 1, transform: 'scale(1)' };
  const closed = { opacity: 0, transform: `scale(${L.CLOSED_SCALE})` };
  play(windowBox, [open, closed], {
    duration: L.CLOSE_MS,
    delay: L.CLOSE_AT_MS,
    easing: 'ease-in',
  });
  parts('row-new-flash').forEach((openFlash) =>
    play(openFlash, flash, { duration: L.OPEN_FLASH_MS, delay: L.OPEN_AT_MS })
  );
  playReturn(windowBox, [closed, open], {
    duration: L.RETURN_MS,
    delay: L.BACK_AT_MS,
    easing: EASE.OUT,
  });
  return {
    finish: () => running.forEach((animation) => animation.finish()),
    cancel: () => running.forEach((animation) => animation.cancel()),
    done: Promise.all(running.map((animation) => animation.finished)).then(
      () => true,
      () => false
    ),
  };
}
