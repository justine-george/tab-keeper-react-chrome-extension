import { describe, expect, test } from 'vitest';
import { render } from '@testing-library/react';

import TabKeeperMark from '../../components/common/TabKeeperMark';

// KAN-627. A floppy's slot is cut into its metal shutter: the whole shutter slides, never the slot alone.

describe('the floppy shutter carries its slot (KAN-627)', () => {
  test('the header mark: the slot and the cream plate slide together', () => {
    render(<TabKeeperMark />);
    const shutter = document.querySelector('[data-mark-part="shutter"]');
    const slot = document.querySelector('[data-mark-part="slot"]');
    expect(shutter?.tagName).toBe('g');
    expect(shutter?.contains(slot ?? null)).toBe(true);
    expect(shutter?.querySelector('rect[fill="#f4eae2"]')).not.toBeNull();
  });
});
