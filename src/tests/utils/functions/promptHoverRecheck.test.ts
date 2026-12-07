// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { promptHoverRecheck } from '../../../utils/functions/promptHoverRecheck';

describe('promptHoverRecheck (KAN-1054)', () => {
  it('leaves no inline padding on an element that had none', () => {
    const el = document.createElement('div');
    promptHoverRecheck(el);
    expect(el.getAttribute('style')).toBe('');
  });

  it('puts back an inline padding the element already had', () => {
    const el = document.createElement('div');
    el.style.paddingBottom = '12px';
    promptHoverRecheck(el);
    expect(el.style.paddingBottom).toBe('12px');
  });
});
