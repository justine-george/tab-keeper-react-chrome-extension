// @vitest-environment jsdom
import { describe, expect, test } from 'vitest';

import {
  measureTaskLayout,
  planTaskMotion,
  type Placed,
} from '../../components/settings/rightpane/shortcuts/taskMotion';

// KAN-1079 (his pick A). Which marked elements glide, arrive and leave.

const at = (top: number, parent: string | null = null, left = 0): Placed => ({
  box: { left, top, width: 100, height: 20 },
  parent,
});
const plan = (before: [string, Placed][], after: [string, Placed][]) =>
  planTaskMotion(new Map(before), new Map(after));

describe('planTaskMotion', () => {
  test('what stayed glides back from where it was, both ways', () => {
    expect(
      plan([['h:Save', at(900, null, 40)]], [['h:Save', at(100)]])
    ).toEqual({
      glide: [{ key: 'h:Save', dx: 40, dy: 800, ms: 280 }],
      arrive: [],
      leave: [],
    });
  });

  test('a short way takes MOVE, a long one FOLD', () => {
    const { glide } = plan(
      [
        ['a', at(150)],
        ['b', at(500)],
      ],
      [
        ['a', at(100)],
        ['b', at(250)],
      ]
    );
    expect(glide.map((g) => g.ms)).toEqual([200, 280]);
  });

  test('under half a pixel is no move', () => {
    expect(plan([['a', at(100.4)]], [['a', at(100)]]).glide).toEqual([]);
  });

  test("a child that stayed travels only its own way, net of its parent's", () => {
    const { glide } = plan(
      [
        ['i:x', at(300)],
        ['w:x/1', at(320, 'i:x')],
        ['m:x', at(340, 'i:x')],
      ],
      [
        ['i:x', at(200)],
        ['w:x/1', at(220, 'i:x')],
        ['m:x', at(290, 'i:x')],
      ]
    );
    // The way rides with its item; the more button also moved down inside it.
    expect(glide).toEqual([
      { key: 'i:x', dx: 0, dy: 100, ms: 200 },
      { key: 'm:x', dx: 0, dy: -50, ms: 200 },
    ]);
  });

  test('only the outermost new thing fades in, and the outermost gone thing out', () => {
    const { arrive, leave } = plan(
      [
        ['i:old', at(100)],
        ['w:old/1', at(120, 'i:old')],
        ['i:kept', at(200)],
        ['w:kept/1', at(220, 'i:kept')],
      ],
      [
        ['i:kept', at(200)],
        ['w:kept/1', at(220, 'i:kept')],
        ['w:kept/2', at(240, 'i:kept')],
        ['i:new', at(300)],
        ['w:new/1', at(320, 'i:new')],
      ]
    );
    expect(arrive).toEqual(['w:kept/2', 'i:new']);
    expect(leave).toEqual(['i:old']);
  });

  test('nothing changed, nothing moves', () => {
    expect(plan([['a', at(1)]], [['a', at(1)]])).toEqual({
      glide: [],
      arrive: [],
      leave: [],
    });
  });
});

test('with no Web Animations (jsdom), nothing is measured, so nothing moves', () => {
  expect(measureTaskLayout(document.body)).toBeNull();
});
