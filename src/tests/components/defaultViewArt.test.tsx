import { describe, expect, test } from 'vitest';

import {
  CompactViewArt,
  FullViewArt,
} from '../../components/modals/defaultViewArt';
import { renderWithProviders } from '../setup/renderWithProviders';
import { LIGHT_THEME } from '../../utils/constants/themePalettes';

// KAN-1050. Both pictures show the same Chrome and the same app, drawn to one
// standard; a pointer clicks Tab Keeper's icon, and the app opens under it or as a tab.

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
const boxOf = (el: Element): Box => ({
  x: Number(el.getAttribute('x')),
  y: Number(el.getAttribute('y')),
  width: Number(el.getAttribute('width')),
  height: Number(el.getAttribute('height')),
});
const holds = (box: Box, x: number, y: number): boolean =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;

// A floppy drawn in the picture, inside its foreignObject.
const floppiesIn = (root: ParentNode): Element[] =>
  [...root.querySelectorAll('foreignObject')].filter(
    (f) => f.querySelector('[data-mark-part]') !== null
  );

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

const ARTS = ['compact', 'full'] as const;

describe('KAN-1050 one browser in both pictures', () => {
  // The icon's own React ids differ per drawing; nothing else may.
  const drawn = (el: Element) =>
    el.outerHTML.replace(/«[^»]+»|:r[^:]+:/g, 'ID');

  test('the toolbar is the same drawing in both', async () => {
    const compact = drawn(part(await draw('compact'), 'toolbar'));
    const full = drawn(part(await draw('full'), 'toolbar'));
    expect(compact).toContain('ID');
    expect(full).toBe(compact);
  });

  test.each(ARTS)(
    '%s: the toolbar holds the address field, Tab Keeper’s icon and the menu',
    async (art) => {
      const toolbar = part(await draw(art), 'toolbar');
      part(toolbar, 'address');
      expect(floppiesIn(part(toolbar, 'icon'))).toHaveLength(1);
      expect(part(toolbar, 'menu').querySelectorAll('circle')).toHaveLength(3);
    }
  );

  test.each(ARTS)('%s: a pointer’s tip is on the icon', async (art) => {
    const svg = await draw(art);
    const tip = /^M([\d.]+) ([\d.]+)/.exec(
      part(svg, 'pointer').getAttribute('d') ?? ''
    );
    if (tip === null) throw new Error('no tip');
    const [icon] = floppiesIn(part(svg, 'icon'));
    expect(holds(boxOf(icon), Number(tip[1]), Number(tip[2]))).toBe(true);
  });

  test.each(ARTS)(
    '%s: nothing is drawn over the pointer but the window’s edge',
    async (art) => {
      const svg = await draw(art);
      const pointer = part(svg, 'pointer');
      const later = [...svg.querySelectorAll('*')].filter(
        (el) =>
          pointer.compareDocumentPosition(el) &
            Node.DOCUMENT_POSITION_FOLLOWING && !pointer.contains(el)
      );
      expect(later).toEqual([part(svg, 'window')]);
    }
  );

  test.each(ARTS)('%s: no dashed outline any more', async (art) => {
    const svg = await draw(art);
    expect(svg.querySelectorAll('[stroke-dasharray]')).toHaveLength(0);
  });

  test.each(ARTS)('%s: two tabs, one active', async (art) => {
    const svg = await draw(art);
    const tabs = [...svg.querySelectorAll('[data-art-part="tab"]')];
    expect(tabs).toHaveLength(2);
    expect(tabs.filter((t) => t.hasAttribute('data-active'))).toHaveLength(1);
  });
});

describe('KAN-1050 where the app opens', () => {
  test('compact: the page you are on stays the active tab, and the popup hangs under the icon', async () => {
    const svg = await draw('compact');
    const active = part(svg, 'tab');
    expect(active.hasAttribute('data-active')).toBe(true);
    expect(floppiesIn(active)).toHaveLength(0);
    const popup = boxOf(part(part(svg, 'popup'), 'frame'));
    const icon = boxOf(floppiesIn(part(svg, 'icon'))[0]);
    const toolbarBottom = boxOf(part(part(svg, 'toolbar'), 'band'));
    expect(popup.y).toBeGreaterThanOrEqual(
      toolbarBottom.y + toolbarBottom.height
    );
    expect(holds(popup, icon.x + icon.width / 2, popup.y)).toBe(true);
    part(part(svg, 'popup'), 'app');
  });

  test('full: Tab Keeper’s tab is the active one, and the app fills the page', async () => {
    const svg = await draw('full');
    const tabs = [...svg.querySelectorAll('[data-art-part="tab"]')];
    const active = tabs.find((t) => t.hasAttribute('data-active'));
    if (active === undefined) throw new Error('no active tab');
    expect(floppiesIn(active)).toHaveLength(1);
    expect(svg.querySelector('[data-art-part="popup"]')).toBeNull();
    const panes = [
      ...part(svg, 'app').querySelectorAll('[data-art-part="frame"]'),
    ].map(boxOf);
    const left = Math.min(...panes.map((p) => p.x));
    const right = Math.max(...panes.map((p) => p.x + p.width));
    expect(right - left).toBeGreaterThan(200);
  });
});

describe('KAN-1050 the app is drawn the same way in both', () => {
  test.each(ARTS)(
    '%s: saved sessions under the floppy, a search field, a selected row; the open session’s header and tabs',
    async (art) => {
      const app = part(await draw(art), 'app');
      const sessions = part(app, 'sessions');
      expect(floppiesIn(sessions)).toHaveLength(1);
      part(sessions, 'search');
      part(sessions, 'selected');
      const open = part(app, 'open-session');
      part(open, 'header');
      expect(open.querySelectorAll('circle').length).toBeGreaterThanOrEqual(3);
    }
  );
});

// KAN-905, kept: Tab Keeper's parts are rounded as the app is; Chrome's stay square.
describe('KAN-1050 the drawing standard', () => {
  const C = LIGHT_THEME;
  const rx = (el: Element) => el.getAttribute('rx');

  test.each(ARTS)(
    '%s: Chrome’s window and toolbar are square hairlines in the border color',
    async (art) => {
      const svg = await draw(art);
      for (const name of ['window', 'divider']) {
        const el = part(svg, name);
        expect(rx(el)).toBeNull();
        expect(el.getAttribute('stroke')).toBe(C.PANEL_BORDER_COLOR);
        expect(el.getAttribute('stroke-width')).toBe('1');
      }
    }
  );

  test.each(ARTS)(
    '%s: Tab Keeper’s panes are 1.2 lines in the text color, rounded at 4',
    async (art) => {
      const frames = [
        ...part(await draw(art), 'app').querySelectorAll(
          '[data-art-part="frame"]'
        ),
      ];
      expect(frames).toHaveLength(2);
      for (const f of frames) {
        expect(f.getAttribute('stroke')).toBe(C.TEXT_COLOR);
        expect(f.getAttribute('stroke-width')).toBe('1.2');
        expect(rx(f)).toBe('4');
      }
    }
  );

  test('compact: the popup is Chrome’s, a hairline rounded at 6 with a shadow', async () => {
    const frame = part(part(await draw('compact'), 'popup'), 'frame');
    expect(frame.getAttribute('stroke')).toBe(C.PANEL_BORDER_COLOR);
    expect(rx(frame)).toBe('6');
    expect(frame.getAttribute('filter')).toMatch(/^url\(#.+\)$/);
  });

  test.each(ARTS)(
    '%s: the search field at 3.5, the selected row at 3, set in from the pane',
    async (art) => {
      const sessions = part(part(await draw(art), 'app'), 'sessions');
      expect(rx(part(sessions, 'search'))).toBe('3.5');
      const row = part(sessions, 'selected');
      expect(rx(row)).toBe('3');
      const [f, r] = [boxOf(part(sessions, 'frame')), boxOf(row)];
      expect(r.x - f.x).toBeGreaterThanOrEqual(2);
      expect(f.x + f.width - (r.x + r.width)).toBeGreaterThanOrEqual(2);
    }
  );

  test.each(ARTS)('%s: its lines of “text” are round-ended', async (art) => {
    const lines = [
      ...(await draw(art)).querySelectorAll('[data-art-part="line"]'),
    ];
    expect(lines.length).toBeGreaterThan(5);
    for (const line of lines)
      expect(Number(rx(line))).toBe(Number(line.getAttribute('height')) / 2);
  });

  test.each(ARTS)(
    '%s: titles in the text color, the tabs’ lines in the secondary gray',
    async (art) => {
      const app = part(await draw(art), 'app');
      const titles = part(app, 'sessions').querySelectorAll(
        '[data-art-part="line"]'
      );
      for (const t of titles) expect(t.getAttribute('fill')).toBe(C.TEXT_COLOR);
      const tabLines = [
        ...part(app, 'open-session').querySelectorAll('[data-art-part="line"]'),
      ].slice(1);
      expect(tabLines.length).toBeGreaterThanOrEqual(3);
      for (const t of tabLines)
        expect(t.getAttribute('fill')).toBe(C.LABEL_L2_COLOR);
    }
  );
});
