import { expect, test } from 'vitest';

import { LAYER } from '../../styles/layers';

// The order is the contract; the numbers are only how it is written.
test('overlays stack dim, mark, toast, menu, carried card', () => {
  expect(
    Object.entries(LAYER)
      .sort(([, a], [, b]) => a - b)
      .map(([name]) => name)
  ).toEqual(['COACH_DIM', 'COACH_MARK', 'TOAST', 'MENU', 'CARRY_CARD']);
});
