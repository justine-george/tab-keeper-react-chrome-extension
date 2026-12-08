import { describe, expect, test } from 'vitest';

import type { tabContainerData } from '../../../redux/slices/tabContainerDataStateSlice';
import {
  asSessionSort,
  isMarkedSort,
  SESSION_SORTS,
  shownSessions,
  sortInEffect,
} from '../../../utils/functions/sessionOrder';

const session = (
  id: string,
  title: string,
  extra: Partial<tabContainerData> = {}
): tabContainerData => ({
  tabGroupId: id,
  title,
  createdTime: '2026-08-31 09:00:00',
  windowCount: 1,
  tabCount: 1,
  isSelected: false,
  windows: [],
  ...extra,
});

const ids = (groups: tabContainerData[]) => groups.map((g) => g.tabGroupId);

// Created a < b < c; edited c < a < b; titles out of both orders; counts 3, 9, 3.
const a = session('a', 'banana', {
  createdAt: 100,
  contentModified: 500,
  tabCount: 3,
});
const b = session('b', 'Apple', {
  createdAt: 200,
  contentModified: 600,
  tabCount: 9,
});
const c = session('c', 'cherry 10', {
  createdAt: 300,
  contentModified: 400,
  tabCount: 3,
});

describe('shownSessions', () => {
  test('Date edited: the latest edit first, ranks ignored', () => {
    const ranked = [{ ...c, rank: 9_000 }, a, b];
    expect(ids(shownSessions(ranked, 'edited', 'en'))).toEqual(['b', 'a', 'c']);
  });

  test('Date created: the newest save first', () => {
    expect(ids(shownSessions([a, b, c], 'created', 'en'))).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  test('Name: case ignored, numbers read as numbers', () => {
    const c2 = session('d', 'cherry 9');
    expect(ids(shownSessions([c, a, b, c2], 'name', 'en'))).toEqual([
      'b',
      'a',
      'd',
      'c',
    ]);
  });

  test('Tab count: the most tabs first; a tie goes by id', () => {
    expect(ids(shownSessions([c, a, b], 'tabCount', 'en'))).toEqual([
      'b',
      'a',
      'c',
    ]);
  });

  test('Your order: as stored, which the reducers keep in rank order', () => {
    expect(ids(shownSessions([c, a, b], 'yours', 'en'))).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  test('leaves the input alone', () => {
    const groups = [a, b, c];
    shownSessions(groups, 'name', 'en');
    expect(ids(groups)).toEqual(['a', 'b', 'c']);
  });
});

describe('sortInEffect', () => {
  test('a pick wins', () => {
    expect(sortInEffect('name', [{ ...a, rank: 1 }])).toBe('name');
  });

  test('no pick, no ranks: Date edited', () => {
    expect(sortInEffect(null, [a, b])).toBe('edited');
  });

  test('no pick, any rank: Your order, which is what the list showed', () => {
    expect(sortInEffect(null, [a, { ...b, rank: 1 }])).toBe('yours');
  });
});

test('the dot marks only the three live sorts that are not the default', () => {
  expect(
    (['edited', 'created', 'name', 'tabCount', 'yours'] as const).filter(
      isMarkedSort
    )
  ).toEqual(['created', 'name', 'tabCount']);
});

describe('asSessionSort: a stored pick', () => {
  test('each sort reads back as itself', () => {
    expect(SESSION_SORTS.map(asSessionSort)).toEqual([...SESSION_SORTS]);
  });

  test('anything else is no pick, so the list falls back to sortInEffect', () => {
    expect(
      ['bogus', 'Name', '', 1, null, undefined, {}].map(asSessionSort)
    ).toEqual([null, null, null, null, null, null, null]);
  });
});
