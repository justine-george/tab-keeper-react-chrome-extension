import { describe, expect, test } from 'vitest';

import { mixHex } from '../../../utils/functions/mixHex';

describe('mixHex', () => {
  test('lays a share of one colour over another', () => {
    expect(mixHex('#000000', '#FFFFFF', 0)).toBe('#FFFFFF');
    expect(mixHex('#000000', '#FFFFFF', 1)).toBe('#000000');
    expect(mixHex('#99BF9D', '#FFFFFF', 0.3)).toBe('#E0ECE2');
  });
  test('keeps the share within 0..1', () => {
    expect(mixHex('#000000', '#FFFFFF', 2)).toBe('#000000');
    expect(mixHex('#000000', '#FFFFFF', -1)).toBe('#FFFFFF');
  });
  test('refuses anything but #RRGGBB', () => {
    expect(() => mixHex('red', '#FFFFFF', 0.5)).toThrow(/Not a #RRGGBB/);
  });
});
