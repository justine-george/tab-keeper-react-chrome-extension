import { describe, expect, test } from 'vitest';

import { addToast, MAX_TOASTS } from '../../redux/toastStack';
import type { ToastItem } from '../../redux/toastStack';

// KAN-349. The rules a new toast meets, in order: an offer replaces the offer
// in place (T4), a plain toast replaces its twin (T5), a saved-session change
// takes ⌘Z from the offer (Q1 C′), and past MAX_TOASTS the oldest goes (T2).

const plain = (
  id: number,
  text: string,
  params?: ToastItem['params']
): ToastItem => ({
  id,
  text,
  params,
  reopenOffer: null,
  show: null,
  offersUndo: false,
  liveStepId: null,
  leftOut: 0,
  edit: null,
  announcesStep: null,
});

const offer = (id: number, offerId: number): ToastItem => ({
  id,
  text: 'Tab closed',
  params: undefined,
  reopenOffer: { id: offerId, keepsUndoKey: true, shownAt: id },
  show: null,
  offersUndo: false,
  liveStepId: null,
  leftOut: 0,
  edit: null,
  announcesStep: null,
});

const ids = (list: readonly ToastItem[]) => list.map((t) => t.id);

describe('addToast (KAN-349)', () => {
  test('the newest goes last', () => {
    const list = addToast([plain(1, 'A')], plain(2, 'B'), false);
    expect(ids(list)).toEqual([1, 2]);
  });

  // KAN-401. Four, up from three, so quick copies keep more of their counts.
  test('T2: a fifth toast pushes the OLDEST out', () => {
    let list: ToastItem[] = [];
    for (const id of [1, 2, 3, 4, 5]) {
      list = addToast(list, plain(id, `T${id}`), false);
    }
    expect(MAX_TOASTS).toBe(4);
    expect(ids(list)).toEqual([2, 3, 4, 5]);
  });

  test('T5: the same toast again replaces the old one, at the bottom', () => {
    let list = addToast([], plain(1, 'Saved'), false);
    list = addToast(list, plain(2, 'Copied'), false);
    list = addToast(list, plain(3, 'Saved'), false);
    expect(ids(list)).toEqual([2, 3]);
  });

  // KAN-489. Each saved change is its own event: two saves in a row are two toasts.
  test('T5: a toast announcing a saved change stacks beside its twin', () => {
    let list = addToast([], plain(1, 'Saved'), true);
    list = addToast(list, plain(2, 'Saved'), true);
    expect(ids(list)).toEqual([1, 2]);
  });

  // KAN-401. Each copy is its own event too, but changes nothing saved, so it
  // leaves ⌘Z with the offer.
  test('T5: a toast that stacks on its twin keeps both, and leaves ⌘Z with the offer', () => {
    let list = addToast(
      [offer(1, 7)],
      plain(2, 'LinksCopied', { count: 3 }),
      false,
      true
    );
    list = addToast(list, plain(3, 'LinksCopied', { count: 3 }), false, true);
    expect(ids(list)).toEqual([1, 2, 3]);
    expect(list[0].reopenOffer?.keepsUndoKey).toBe(true);
  });

  test('T5: the same key with different params is a different toast', () => {
    let list = addToast([], plain(1, 'Window closed', { count: 3 }), false);
    list = addToast(list, plain(2, 'Window closed', { count: 2 }), false);
    expect(ids(list)).toEqual([1, 2]);
  });

  test('T5: equal params in a different key order are the same toast', () => {
    let list = addToast([], plain(1, 'Frame', { a: 1, b: 'x' }), false);
    list = addToast(list, plain(2, 'Frame', { b: 'x', a: 1 }), false);
    expect(ids(list)).toEqual([2]);
  });

  test('T5: params on one side only is a different toast', () => {
    let list = addToast([], plain(1, 'Frame'), false);
    list = addToast(list, plain(2, 'Frame', { a: 1 }), false);
    expect(ids(list)).toEqual([1, 2]);
  });

  test('T4: a new offer replaces the old offer IN PLACE', () => {
    let list = addToast([], offer(1, 10), false);
    list = addToast(list, plain(2, 'Copied'), false);
    list = addToast(list, offer(3, 11), false);
    expect(ids(list)).toEqual([3, 2]);
    expect(list[0].reopenOffer).toEqual({
      id: 11,
      keepsUndoKey: true,
      shownAt: 3,
    });
  });

  test('T4: a first offer is appended like any toast', () => {
    const list = addToast([plain(1, 'Copied')], offer(2, 10), false);
    expect(ids(list)).toEqual([1, 2]);
  });

  test('Q1 C′: a saved-session change takes ⌘Z from the offer', () => {
    let list = addToast([], offer(1, 10), false);
    list = addToast(list, plain(2, 'Tab deleted'), true);
    expect(list[0].reopenOffer).toEqual({
      id: 10,
      keepsUndoKey: false,
      shownAt: 1,
    });
  });

  test('Q1 C′: any other toast leaves ⌘Z with the offer', () => {
    let list = addToast([], offer(1, 10), false);
    list = addToast(list, plain(2, 'Sync merged'), false);
    expect(list[0].reopenOffer).toEqual({
      id: 10,
      keepsUndoKey: true,
      shownAt: 1,
    });
  });

  test('the list passed in is not changed', () => {
    const before = [offer(1, 10), plain(2, 'A'), plain(3, 'B')];
    const snapshot = structuredClone(before);
    addToast(before, plain(4, 'C'), true);
    expect(before).toEqual(snapshot);
  });
});

describe('a toast with a Show action (KAN-350)', () => {
  const withShow = (
    id: number,
    text: string,
    tabGroupId: string
  ): ToastItem => ({
    ...plain(id, text),
    show: { tabGroupId },
  });

  test('T4 is for offers only: a Show toast does not replace the offer, and stays in the stack beside it', () => {
    const list = addToast([offer(1, 10)], withShow(2, 'Moved', 's'), false);
    expect(ids(list)).toEqual([1, 2]);
    expect(list[1].show).toEqual({ tabGroupId: 's' });
  });

  test('T5: a Show toast with the same text and params replaces its twin, at the bottom', () => {
    let list = addToast([], withShow(1, 'Moved', 'a'), false);
    list = addToast(list, plain(2, 'Copied'), false);
    list = addToast(list, withShow(3, 'Moved', 'b'), false);
    expect(ids(list)).toEqual([2, 3]);
    expect(list[1].show).toEqual({ tabGroupId: 'b' });
  });

  test('T2: the cap applies to Show toasts', () => {
    let list: ToastItem[] = [];
    for (const id of [1, 2, 3, 4, 5]) {
      list = addToast(list, withShow(id, `M${id}`, 's'), false);
    }
    expect(ids(list)).toEqual([2, 3, 4, 5]);
  });
});

describe('addToast and the left-out count (KAN-906)', () => {
  const withLeftOut = (id: number, leftOut: number): ToastItem => ({
    ...plain(id, 'Saved'),
    leftOut,
  });

  test('a plain toast differing only in the count is not a twin', () => {
    const list = addToast([withLeftOut(1, 2)], withLeftOut(2, 3), false);
    expect(ids(list)).toEqual([1, 2]);
  });

  test('a plain toast with the same count is still a twin', () => {
    const list = addToast([withLeftOut(1, 2)], withLeftOut(2, 2), false);
    expect(ids(list)).toEqual([2]);
  });
});
