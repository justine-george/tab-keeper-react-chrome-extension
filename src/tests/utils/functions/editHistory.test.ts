import { describe, expect, test } from 'vitest';

import {
  canRedo,
  canUndo,
  redo,
  settle,
  startHistory,
  step,
  typing,
  undo,
} from '../../../utils/functions/editHistory';

// KAN-1055. The copy editor's own Undo and Redo.

describe('editHistory', () => {
  test('a step undoes and redoes', () => {
    const h = step(startHistory('a'), 'b');
    expect(undo(h).present).toBe('a');
    expect(redo(undo(h)).present).toBe('b');
  });

  test('a new step after an undo clears Redo', () => {
    const h = step(undo(step(startHistory('a'), 'b')), 'c');
    expect(h.present).toBe('c');
    expect(canRedo(h)).toBe(false);
    expect(redo(h).present).toBe('c');
  });

  test('with nothing to take, Undo and Redo change nothing', () => {
    const h = startHistory('a');
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(undo(h)).toEqual(h);
    expect(redo(h)).toEqual(h);
  });

  test('typing is one step once it settles, not one per letter', () => {
    const h = settle(
      typing(typing(typing(startHistory('x'), 'xa'), 'xab'), 'xabc')
    );
    expect(h.present).toBe('xabc');
    expect(h.past).toEqual(['x']);
    expect(undo(h).present).toBe('x');
  });

  test('typing that ends where it began is no step', () => {
    const h = settle(typing(typing(startHistory('x'), 'xa'), 'x'));
    expect(h.past).toEqual([]);
  });

  test('a step or an undo settles typing first', () => {
    const typed = typing(startHistory('x'), 'xa');
    expect(canUndo(typed)).toBe(true);
    expect(step(typed, 'y').past).toEqual(['x', 'xa']);
    expect(undo(typed).present).toBe('x');
  });

  test('typing clears Redo once it settles', () => {
    const h = undo(step(startHistory('a'), 'b'));
    expect(canRedo(typing(h, 'a2'))).toBe(false);
    expect(settle(typing(h, 'a2')).future).toEqual([]);
  });
});
