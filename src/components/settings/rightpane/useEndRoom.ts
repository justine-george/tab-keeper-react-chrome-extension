import { RefObject, useLayoutEffect } from 'react';

// KAN-1065. Marks the pane `data-end-room` while its page is taller than the
// pane, so a scrolled page can end with the room it starts with. The page's
// own box is measured, never the room's margin, so adding it cannot flip the
// answer: a page that fits stays unmarked and never starts to scroll.
export function useEndRoom(paneRef: RefObject<HTMLElement>, page: unknown) {
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const content = pane?.firstElementChild;
    if (!pane || !content) return;
    const update = () => {
      const cs = getComputedStyle(pane);
      const needed =
        content.getBoundingClientRect().height +
        parseFloat(cs.paddingTop) +
        parseFloat(cs.paddingBottom);
      pane.toggleAttribute('data-end-room', needed > pane.clientHeight + 0.5);
    };
    update();
    // jsdom has no ResizeObserver.
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(pane);
    observer.observe(content);
    return () => observer.disconnect();
  }, [paneRef, page]);
}
