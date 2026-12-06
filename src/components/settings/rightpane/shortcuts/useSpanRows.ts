import { useLayoutEffect, type RefObject } from 'react';

/**
 * KAN-1079. Cards that fill the gaps under shorter ones and keep their order
 * across. Each `li[data-item]` under `root` sits in a grid of 1px rows
 * (`grid-auto-rows: 1px`) and spans its own height plus `gap` rows, so the
 * next card in a column starts `gap` px under it. Chrome has no CSS masonry
 * yet. Re-measured whenever a card resizes: a narrower window, bigger text,
 * a language change.
 */
export function useSpanRows(
  root: RefObject<HTMLElement>,
  enabled: boolean,
  gap: number
) {
  useLayoutEffect(() => {
    if (!enabled || !root.current) return;
    const cards = [
      ...root.current.querySelectorAll<HTMLElement>('li[data-item]'),
    ];
    const span = (card: HTMLElement) => {
      const rows = Math.ceil(card.getBoundingClientRect().height) + gap;
      card.style.gridRowEnd = `span ${rows}`;
    };
    cards.forEach(span);
    // jsdom has no ResizeObserver.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) =>
      entries.forEach((entry) => span(entry.target as HTMLElement))
    );
    cards.forEach((card) => observer.observe(card));
    return () => observer.disconnect();
  });
}
