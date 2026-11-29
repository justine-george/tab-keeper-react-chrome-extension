import { describe, expect, it } from 'vitest';

import { hasDetailPane } from '../../hooks/useHasDetailPane';

describe('hasDetailPane', () => {
  it('the popup always has one, folded or not', () => {
    expect(hasDetailPane(false, true)).toBe(true);
    expect(hasDetailPane(false, false)).toBe(true);
  });

  it('the full view has one only while the saved session stays open', () => {
    expect(hasDetailPane(true, false)).toBe(true);
    expect(hasDetailPane(true, true)).toBe(false);
  });
});
