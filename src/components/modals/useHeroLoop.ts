import { useCallback, useEffect, useRef, useState } from 'react';

import { playWelcomeLoop, type HeroLoop } from './welcomeMotion';

// KAN-1060. The cover plays this many times in all, resting this long between plays, unless the card is touched.
export const HERO_REPEATS = { PLAYS: 3, REST_MS: 3000 } as const;

// The welcome drawing's loop, and whether it rests so Play again can show (KAN-464).
// It repeats on its own until it has played HERO_REPEATS.PLAYS times, or until the pointer moves over the card or
// focus reaches one of its controls (WCAG 2.2.2): then the play under way finishes and no other starts by itself.
// Play again always plays; every play that runs to its end counts.
export function useHeroLoop() {
  const loop = useRef<HeroLoop | null>(null);
  const [isResting, setIsResting] = useState(false);
  const plays = useRef(0);
  const repeats = useRef(true);
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unwatch = useRef<(() => void) | null>(null);

  const clearRest = useCallback(() => {
    if (restTimer.current !== null) clearTimeout(restTimer.current);
    restTimer.current = null;
  }, []);

  const quiet = useCallback(() => {
    clearRest();
    unwatch.current?.();
    unwatch.current = null;
  }, [clearRest]);

  const stopRepeats = useCallback(() => {
    repeats.current = false;
    quiet();
  }, [quiet]);

  // The card is touched: the pointer over the dialog's own box (its backdrop is the same element), or focus on a
  // control inside it. The dialog's own focus on open is not a touch.
  const watchCard = useCallback(
    (hero: HTMLElement) => {
      if (unwatch.current !== null) return;
      const dialog = hero.closest('dialog');
      if (dialog === null) return;
      const onPointer = (event: PointerEvent) => {
        const box = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom;
        if (inside) stopRepeats();
      };
      const onFocus = (event: FocusEvent) => {
        if (event.target !== dialog) stopRepeats();
      };
      dialog.addEventListener('pointermove', onPointer);
      dialog.addEventListener('focusin', onFocus);
      unwatch.current = () => {
        dialog.removeEventListener('pointermove', onPointer);
        dialog.removeEventListener('focusin', onFocus);
      };
    },
    [stopRepeats]
  );

  const play = useCallback(
    (hero: HTMLElement) => {
      const start = () => {
        clearRest();
        loop.current?.cancel();
        setIsResting(false);
        if (repeats.current) watchCard(hero);
        const current = playWelcomeLoop(hero);
        loop.current = current;
        void current.done.then((ran) => {
          if (!ran || loop.current !== current) return;
          plays.current += 1;
          setIsResting(true);
          if (repeats.current && plays.current < HERO_REPEATS.PLAYS) {
            restTimer.current = setTimeout(() => {
              restTimer.current = null;
              if (repeats.current && loop.current === current) start();
            }, HERO_REPEATS.REST_MS);
          } else {
            stopRepeats();
          }
        });
      };
      start();
    },
    [clearRest, stopRepeats, watchCard]
  );

  // Get started: every beat jumps to its end, Play again stays hidden, and nothing plays again.
  const finish = useCallback(() => {
    stopRepeats();
    const current = loop.current;
    loop.current = null;
    current?.finish();
  }, [stopRepeats]);

  // A remount (StrictMode runs effects twice): the loop and its wait end, but the count and the repeats stand.
  const cancel = useCallback(() => {
    quiet();
    const current = loop.current;
    loop.current = null;
    current?.cancel();
  }, [quiet]);

  useEffect(() => cancel, [cancel]);

  return { isResting, play, finish, cancel };
}
