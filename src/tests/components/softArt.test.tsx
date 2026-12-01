import type { ReactNode } from 'react';
import { describe, expect, test } from 'vitest';

import {
  MintSquare,
  PinShape,
  Pointer,
  pointerTipFor,
  PuzzleShape,
  SoftAppPanes,
  SoftBox,
  SoftChrome,
  markAt,
  outlineProps,
} from '../../components/common/softArt';
import { MARK_MINT } from '../../components/common/markColours';
import { renderWithProviders } from '../setup/renderWithProviders';
import { LIGHT_THEME } from '../../utils/constants/themePalettes';

// KAN-1053. The soft-style pieces every picture shares.

async function draw(node: ReactNode): Promise<SVGSVGElement> {
  const { container } = await renderWithProviders(<svg>{node}</svg>);
  const svg = container.querySelector('svg');
  if (svg === null) throw new Error('no svg');
  return svg;
}

const one = (root: ParentNode, selector: string): Element => {
  const found = root.querySelector(selector);
  if (found === null) throw new Error(`no ${selector}`);
  return found;
};

const order = (a: Element, b: Element): boolean =>
  (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

describe('KAN-1053 soft-style primitives', () => {
  test('markAt draws Tab Keeper’s mark in a box at the given spot', async () => {
    const svg = await draw(markAt(3, 4, 10));
    const box = one(svg, 'foreignObject');
    expect(
      ['x', 'y', 'width', 'height'].map((a) => box.getAttribute(a))
    ).toEqual(['3', '4', '10', '10']);
    one(box, '[data-mark-part]');
  });

  test('a soft box draws its outline last, 1.5 and non-scaling', async () => {
    const svg = await draw(
      <SoftBox x={0} y={0} w={60} h={40}>
        <rect width="5" height="5" />
      </SoftBox>
    );
    const outline = one(svg, 'g').lastElementChild;
    expect(outline?.getAttribute('data-soft-part')).toBe('outline');
    expect(outline?.getAttribute('stroke-width')).toBe('1.5');
    expect(outline?.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    expect(outline?.getAttribute('fill')).toBe('none');
    expect(outline?.getAttribute('stroke')).toBe(
      LIGHT_THEME.PANEL_BORDER_COLOR
    );
  });

  test('a band never comes after the outline', async () => {
    const svg = await draw(<SoftBox x={0} y={0} w={60} h={40} band={14} />);
    const band = one(svg, `path[fill="${LIGHT_THEME.SECONDARY_COLOR}"]`);
    expect(order(band, one(svg, '[data-soft-part="outline"]'))).toBe(true);
  });

  test('the app panes draw both outlines after their header band', async () => {
    const svg = await draw(<SoftAppPanes x={0} y={0} w={100} h={60} />);
    const bands = svg.querySelectorAll('[data-soft-part="band"]');
    const band = bands[bands.length - 1];
    const outlines = svg.querySelectorAll('[data-soft-part="outline"]');
    expect(outlines).toHaveLength(2);
    outlines.forEach((o) => expect(order(band, o)).toBe(true));
  });

  test('the mint square is MARK_MINT at 0.55, centred', async () => {
    const mint = one(
      await draw(<MintSquare cx={50} cy={30} size={14} />),
      '[data-soft-part="mint"]'
    );
    expect(mint.getAttribute('x')).toBe('43');
    expect(mint.getAttribute('y')).toBe('23');
    expect(mint.getAttribute('fill')).toBe(MARK_MINT);
    expect(mint.getAttribute('opacity')).toBe('0.55');
    expect(mint.getAttribute('rx')).toBe('5');
  });

  test('the pointer’s tip sits at the mint square’s lower-right corner', async () => {
    expect(pointerTipFor(100, 40, 14)).toEqual({ tipX: 107, tipY: 47 });
    const pointer = one(
      await draw(<Pointer tipX={107} tipY={47} />),
      '[data-soft-part="pointer"]'
    );
    expect(pointer.getAttribute('d')).toMatch(/^M107 47l0 12\.5/);
  });

  test('the puzzle and pin are centred on their spot', async () => {
    const svg = await draw(
      <>
        <PuzzleShape cx={50} cy={30} size={10} color="red" />
        <PinShape cx={80} cy={30} size={12} color="red" />
      </>
    );
    const [puzzle, pin] = Array.from(svg.querySelectorAll('svg'));
    expect(puzzle.getAttribute('x')).toBe('45');
    expect(puzzle.getAttribute('y')).toBe('25');
    expect(puzzle.getAttribute('width')).toBe('10');
    expect(pin.getAttribute('x')).toBe('74');
    expect(pin.getAttribute('width')).toBe('12');
    expect(svg.querySelector('foreignObject')).toBeNull();
  });

  test('soft chrome with no icons draws a finite, positive address pill', async () => {
    const svg = await draw(
      <SoftChrome
        x={0}
        y={0}
        w={200}
        h={100}
        tabKeeperTabActive={false}
        icons={[]}
      />
    );
    const pill = one(svg, '[data-soft-part="address"]');
    const width = Number(pill.getAttribute('width'));
    expect(Number.isFinite(width)).toBe(true);
    expect(width).toBeGreaterThan(0);
  });

  test('soft chrome draws its outline last, with the shared outline props', async () => {
    const svg = await draw(
      <SoftChrome x={0} y={0} w={200} h={100} tabKeeperTabActive icons={[]}>
        <rect width="5" height="5" />
      </SoftChrome>
    );
    const last = one(svg, 'g').lastElementChild;
    expect(last?.getAttribute('data-soft-part')).toBe('outline');
    expect(last?.getAttribute('stroke-width')).toBe(
      String(outlineProps.strokeWidth)
    );
    expect(last?.getAttribute('vector-effect')).toBe(outlineProps.vectorEffect);
  });

  test('tabKeeperTabActive picks which tab is drawn active', async () => {
    const activeStartOf = async (tkActive: boolean) =>
      one(
        await draw(
          <SoftChrome
            x={0}
            y={0}
            w={200}
            h={100}
            tabKeeperTabActive={tkActive}
            icons={[]}
          />
        ),
        '[data-soft-part="active-tab"]'
      ).getAttribute('d');
    expect(await activeStartOf(true)).toMatch(/^M52 /);
    expect(await activeStartOf(false)).toMatch(/^M6 /);
  });
});
