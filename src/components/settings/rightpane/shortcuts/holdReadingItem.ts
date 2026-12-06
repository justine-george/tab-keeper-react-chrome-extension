/**
 * KAN-1079. Keeps the item you were reading in place when the list changes
 * under it. Chrome's own scroll anchoring picks the first item in the
 * scroller, which can sit hidden under the pinned bar, so items added between
 * it and what you see still push your item down.
 *
 * `mark` notes the first item showing below the bar and any stuck heading,
 * and the items after it. After the change, `restore` scrolls so the first of
 * those still on the page is where the marked one was: an item the new list
 * drops gives its place to the next one.
 */
export interface ReadingMark {
  readonly keys: readonly string[];
  readonly top: number;
}

const items = (root: HTMLElement) => [
  ...root.querySelectorAll<HTMLElement>('li[data-item]'),
];

export function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);
    if (overflowY === 'auto' || overflowY === 'scroll') return node;
  }
  return null;
}

/** Null when nothing is scrolled: then the page stays at its top. */
export function mark(root: HTMLElement, bar: HTMLElement): ReadingMark | null {
  const scroller = scrollerOf(root);
  if (!scroller || scroller.scrollTop === 0) return null;
  const barBottom = bar.getBoundingClientRect().bottom;
  // A stuck heading's top meets the bar's bottom.
  const covered = Math.max(
    barBottom,
    ...[...root.querySelectorAll('h2')]
      .map((h) => h.getBoundingClientRect())
      .filter((r) => Math.abs(r.top - barBottom) <= 1)
      .map((r) => r.bottom)
  );
  const all = items(root);
  const first = all.findIndex(
    (li) => li.getBoundingClientRect().bottom > covered
  );
  if (first < 0) return null;
  return {
    keys: all.slice(first).map((li) => li.dataset.item ?? ''),
    top: all[first].getBoundingClientRect().top,
  };
}

export function restore(root: HTMLElement, reading: ReadingMark) {
  const scroller = scrollerOf(root);
  if (!scroller) return;
  const byKey = new Map(items(root).map((li) => [li.dataset.item, li]));
  for (const key of reading.keys) {
    const li = byKey.get(key);
    if (!li) continue;
    scroller.scrollTop += li.getBoundingClientRect().top - reading.top;
    return;
  }
}
