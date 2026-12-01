import type {
  CopyLinksLayout,
  CopySource,
} from '../utils/functions/copySessionLinks';

// KAN-349. The toasts on screen, newest last. Pure, so the rules can be
// tested without the timers that the slice runs beside them.

export const MAX_TOASTS = 4;

// The Reopen offer a toast carries (KAN-280 O8a). keepsUndoKey is false once
// a saved-session change announced after it has taken ⌘Z for good (KAN-349
// Q1 C′). shownAt is its nextActionNumber(): a live step with a higher id came
// after it, and ⌘Z takes that step first (KAN-744 R17).
export interface ToastOffer {
  id: number;
  keepsUndoKey: boolean;
  shownAt: number;
}

// KAN-1051. What a Copy all links toast copied, for its Edit chip: the copy, its layout, its notes.
export interface CopyEdit {
  // What was copied, already holding any edits made to it before (KAN-1051 H1).
  source: CopySource;
  layout: CopyLinksLayout;
  // Notes added above the copy, in order.
  notes: string[];
}

// The session a toast's Show chip puts on screen (KAN-350).
export interface ToastShow {
  tabGroupId: string;
}

export interface ToastItem {
  id: number;
  // An i18n KEY, not a display string -- Toast renders t(text, params).
  text: string;
  params: Record<string, string | number> | undefined;
  reopenOffer: ToastOffer | null;
  show: ToastShow | null;
  // KAN-583. An Undo button: true only while the change this toast announces is the latest undo step.
  offersUndo: boolean;
  // KAN-694, KAN-744 R16, KAN-814. The live step (a sort, or a drop that changed a pin) this toast announces, or null once a newer step took its Undo off: shown while that step is the newest in the history.
  liveStepId: number | null;
  // KAN-906. Duplicate tabs the save left out; 0 says nothing.
  leftOut: number;
  // KAN-1051. An Edit chip that reopens this copy in Edit copied links; null on every other toast.
  edit: CopyEdit | null;
  // KAN-981. The undo step whose change this toast announces (a saved step's
  // savedStepId, a live step's id); undoing that step closes it. Null for a
  // toast no step made.
  announcesStep: number | null;
}

function sameParams(a: ToastItem['params'], b: ToastItem['params']): boolean {
  if (a === undefined || b === undefined) return a === b;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => key in b && a[key] === b[key])
  );
}

// A new toast meets the rules in this order:
// - T4: an offer replaces the offer already showing IN PLACE (one offer at a
//   time), or is appended if there is none. Two closes of one tab read the
//   same, so an offer never goes through T5, which would move it.
// - T5: a plain toast replaces its twin (same key, same params, same left-out count), and goes to
//   the bottom -- unless it announces a saved-session change: each of those
//   is its own event, so two saves in a row are two toasts (KAN-489).
//   `stacksOnTwin` stacks the same way without taking ⌘Z: each copy is its
//   own event but changes nothing saved (KAN-401).
// - Q1 C′: a toast announcing a saved-session change takes ⌘Z from the offer.
// - T2: past MAX_TOASTS, the oldest go.
export function addToast(
  list: readonly ToastItem[],
  toast: ToastItem,
  announcesSavedChange: boolean,
  stacksOnTwin = false
): ToastItem[] {
  let next: ToastItem[];
  if (toast.reopenOffer !== null) {
    const at = list.findIndex((t) => t.reopenOffer !== null);
    next =
      at === -1 ? [...list, toast] : list.map((t, i) => (i === at ? toast : t));
  } else {
    next =
      announcesSavedChange || stacksOnTwin
        ? [...list]
        : list.filter(
            (t) =>
              t.reopenOffer !== null ||
              t.text !== toast.text ||
              t.leftOut !== toast.leftOut ||
              !sameParams(t.params, toast.params)
          );
    if (announcesSavedChange) {
      next = next.map((t) =>
        t.reopenOffer === null
          ? t
          : { ...t, reopenOffer: { ...t.reopenOffer, keepsUndoKey: false } }
      );
    }
    next.push(toast);
  }
  return next.slice(-MAX_TOASTS);
}
