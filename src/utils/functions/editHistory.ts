/**
 * KAN-1055. Undo and Redo for one open editor (Edit copied links): what it
 * shows now, the steps before it and the steps undone. Nothing here is stored
 * or synced; the history ends with the editor.
 *
 * Typing is not a step per letter: the first change while a field has focus
 * records where the typing started, and `settle` (the field losing focus)
 * makes the whole edit one step. Every other action settles first, so a step
 * never swallows typing that came before it.
 */
export interface EditHistory<T> {
  past: T[];
  present: T;
  future: T[];
  // What the editor showed before the typing now in progress; null when none is.
  typingFrom: T | null;
}

export const startHistory = <T>(present: T): EditHistory<T> => ({
  past: [],
  present,
  future: [],
  typingFrom: null,
});

// Typing in progress becomes one step, and clears Redo as any change does.
export function settle<T>(history: EditHistory<T>): EditHistory<T> {
  const { typingFrom } = history;
  if (typingFrom === null) return history;
  if (typingFrom === history.present) return { ...history, typingFrom: null };
  return {
    past: [...history.past, typingFrom],
    present: history.present,
    future: [],
    typingFrom: null,
  };
}

// One change, one step; Redo is cleared.
export function step<T>(history: EditHistory<T>, next: T): EditHistory<T> {
  const settled = settle(history);
  return {
    past: [...settled.past, settled.present],
    present: next,
    future: [],
    typingFrom: null,
  };
}

// A keystroke in a field: shown at once, made a step by `settle`.
export function typing<T>(history: EditHistory<T>, next: T): EditHistory<T> {
  return {
    ...history,
    present: next,
    typingFrom: history.typingFrom ?? history.present,
  };
}

export function undo<T>(history: EditHistory<T>): EditHistory<T> {
  const settled = settle(history);
  const previous = settled.past[settled.past.length - 1];
  if (previous === undefined) return settled;
  return {
    past: settled.past.slice(0, -1),
    present: previous,
    future: [settled.present, ...settled.future],
    typingFrom: null,
  };
}

export function redo<T>(history: EditHistory<T>): EditHistory<T> {
  const settled = settle(history);
  const [next, ...rest] = settled.future;
  if (next === undefined) return settled;
  return {
    past: [...settled.past, settled.present],
    present: next,
    future: rest,
    typingFrom: null,
  };
}

// Whether Undo would do anything: a step behind, or typing that will become one.
export const canUndo = <T>(history: EditHistory<T>): boolean =>
  settle(history).past.length > 0;

// Whether Redo would do anything: typing in progress will clear it.
export const canRedo = <T>(history: EditHistory<T>): boolean =>
  settle(history).future.length > 0;
