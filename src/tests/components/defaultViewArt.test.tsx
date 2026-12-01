import { describe, expect, test } from 'vitest';

import {
  CompactViewArt,
  FullViewArt,
} from '../../components/modals/defaultViewArt';
import {
  TAB_STRIP,
  TOOLBAR_ROW,
  pointerTipFor,
} from '../../components/common/softArt';
import { MARK_MINT } from '../../components/common/markColours';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1053. Both Default view pictures are soft: the same Chrome, a pointer on Tab Keeper's icon.

const part = (root: ParentNode, name: string): Element => {
  const found = root.querySelector(`[data-art-part="${name}"]`);
  if (found === null) throw new Error(`no ${name}`);
  return found;
};

async function draw(art: 'compact' | 'full'): Promise<SVGSVGElement> {
  const { container } = await renderWithProviders(
    art === 'compact' ? <CompactViewArt /> : <FullViewArt />
  );
  const svg = container.querySelector('svg');
  if (svg === null) throw new Error('no picture');
  return svg;
}

const found = (root: ParentNode, selector: string): Element => {
  const el = root.querySelector(selector);
  if (el === null) throw new Error(`no ${selector}`);
  return el;
};

const ARTS = ['compact', 'full'] as const;
const num = (el: Element, name: string) => Number(el.getAttribute(name));

// Where an element's own x/y sit in the picture: every ancestor translate added up.
const pictureOffset = (el: Element): { x: number; y: number } => {
  let [x, y] = [0, 0];
  for (let n = el.parentElement; n !== null; n = n.parentElement) {
    const m = /translate\(([-\d.]+) ([-\d.]+)\)/.exec(
      n.getAttribute('transform') ?? ''
    );
    if (m !== null) {
      x += Number(m[1]);
      y += Number(m[2]);
    }
  }
  return { x, y };
};
const pictureBox = (el: Element) => {
  const o = pictureOffset(el);
  return {
    x: o.x + num(el, 'x'),
    y: o.y + num(el, 'y'),
    w: num(el, 'width'),
    h: num(el, 'height'),
  };
};

describe('KAN-1053 the Default view pictures', () => {
  test.each(ARTS)(
    '%s: both pictures show the same Chrome: two tabs, a toolbar, the icon on mint, ⋮',
    async (art) => {
      const svg = await draw(art);
      const chrome = part(svg, 'chrome');
      expect(
        chrome.querySelectorAll('[data-soft-part="active-tab"]')
      ).toHaveLength(1);
      // The inactive tab's title line is the only half-opaque rect in the strip.
      expect(chrome.querySelectorAll('rect[opacity="0.5"]')).toHaveLength(1);
      expect(
        part(chrome, 'icon').querySelectorAll('foreignObject')
      ).toHaveLength(1);
      expect(part(chrome, 'mint').getAttribute('data-art-part')).toBe('mint');
      expect(
        part(chrome, 'mint').querySelector('rect')?.getAttribute('fill')
      ).toBe(MARK_MINT);
      expect(chrome.querySelector('[data-soft-part="address"]')).not.toBeNull();
      expect(chrome.querySelectorAll('circle[r="1.1"]')).toHaveLength(3);
    }
  );

  test('both draw the chrome and the icon identically', async () => {
    const drawn = (el: Element) =>
      el.outerHTML.replace(/«[^»]+»|:r[^:]+:/g, 'ID');
    const [c, f] = [await draw('compact'), await draw('full')];
    expect(drawn(part(c, 'icon'))).toBe(drawn(part(f, 'icon')));
    expect(drawn(part(c, 'mint'))).toBe(drawn(part(f, 'mint')));
  });

  test.each(ARTS)(
    '%s: the pointer’s tip is at the mint square’s lower-right corner',
    async (art) => {
      const svg = await draw(art);
      const mint = pictureBox(
        found(part(svg, 'mint'), 'rect')
      );
      const { tipX, tipY } = pointerTipFor(
        mint.x + mint.w / 2,
        mint.y + mint.h / 2,
        14
      );
      expect(mint.w).toBe(14);
      const d =
        part(svg, 'pointer').querySelector('path')?.getAttribute('d') ?? '';
      expect(d.split('l')[0]).toBe(`M${tipX} ${tipY}`);
    }
  );

  test('full: Tab Keeper’s tab is the active one and its panes fill the window', async () => {
    const svg = await draw('full');
    expect(svg.querySelector('[data-art-part="popup"]')).toBeNull();
    expect(svg.querySelector('[data-art-part="page"]')).toBeNull();
    const tabs = part(svg, 'chrome').querySelector(
      '[data-soft-part="active-tab"]'
    );
    expect(
      tabs?.parentElement?.querySelector('[data-mark-part]')
    ).not.toBeNull();
    const app = part(svg, 'app');
    const outline = part(svg, 'chrome').querySelector(
      ':scope > g > [data-soft-part="outline"]'
    ) as Element;
    const win = pictureBox(outline);
    const panes = [
      ...app.querySelectorAll(':scope > g > [data-soft-part="outline"]'),
    ].map(pictureBox);
    expect(panes).toHaveLength(2);
    const toolbarBottom = win.y + TAB_STRIP + TOOLBAR_ROW;
    for (const p of panes) {
      expect(p.y).toBeGreaterThan(toolbarBottom);
      expect(p.y + p.h).toBeLessThan(win.y + win.h);
      expect(p.x).toBeGreaterThan(win.x);
      expect(p.x + p.w).toBeLessThan(win.x + win.w);
    }
    expect(
      Math.max(...panes.map((p) => p.x + p.w)) -
        Math.min(...panes.map((p) => p.x))
    ).toBeGreaterThan(190);
  });

  test('compact: the page you are on stays active, and the app hangs under the icon in a card', async () => {
    const svg = await draw('compact');
    const active = part(svg, 'chrome').querySelector(
      '[data-soft-part="active-tab"]'
    );
    expect(active?.parentElement?.querySelector('[data-mark-part]')).toBeNull();
    const popup = part(svg, 'popup');
    const card = pictureBox(found(popup, 'rect'));
    const icon = pictureBox(
      found(part(svg, 'icon'), 'foreignObject')
    );
    const iconX = icon.x + icon.w / 2;
    expect(card.x).toBeLessThanOrEqual(iconX);
    expect(iconX).toBeLessThanOrEqual(card.x + card.w);
    expect(card.y).toBeGreaterThan(icon.y + icon.h);
    expect(part(svg, 'page').querySelectorAll('rect')).toHaveLength(6);
    part(popup, 'app');
    expect(found(popup, 'rect').getAttribute('rx')).toBe('6');
  });

  test.each(ARTS)(
    '%s: the saved pane’s first session is selected, its dot in mint',
    async (art) => {
      const svg = await draw(art);
      const dots = [
        ...part(svg, 'app').querySelectorAll('rect[fill="' + MARK_MINT + '"]'),
      ].filter((d) => d.closest('foreignObject') === null);
      expect(dots).toHaveLength(1);
      expect(dots[0].previousElementSibling?.getAttribute('rx')).toBe('2.5');
    }
  );

  test.each(ARTS)('%s: every outline is drawn last', async (art) => {
    const svg = await draw(art);
    const outlines = [...svg.querySelectorAll('[data-soft-part="outline"]')];
    expect(outlines.length).toBeGreaterThanOrEqual(3);
    for (const o of outlines) {
      const after = [...(o.parentElement?.children ?? [])].slice(
        [...(o.parentElement?.children ?? [])].indexOf(o) + 1
      );
      for (const sibling of after)
        expect(sibling.getAttribute('data-soft-part')).toBe('outline');
      expect(o.getAttribute('stroke-width')).toBe('1.5');
      expect(o.getAttribute('vector-effect')).toBe('non-scaling-stroke');
    }
  });

  test.each(ARTS)('%s: no font icon is drawn inside a box', async (art) => {
    const svg = await draw(art);
    for (const f of svg.querySelectorAll('foreignObject'))
      expect(f.querySelector('[data-mark-part]')).not.toBeNull();
  });
});
