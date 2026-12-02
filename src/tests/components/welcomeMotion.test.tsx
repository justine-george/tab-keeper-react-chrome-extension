import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act } from '@testing-library/react';

import WelcomeHero from '../../components/modals/WelcomeHero';
import {
  playWelcomeLoop,
  WELCOME_LOOP,
} from '../../components/modals/welcomeMotion';
import { SOFT } from '../../components/common/softArt';
import { renderWithProviders } from '../setup/renderWithProviders';

// KAN-1053. B2's loop: Save, the tabs into a new row, the window closes, Open, the window and its tabs come back.

interface Played {
  el: Element;
  keyframes: Keyframe[];
  timing: KeyframeAnimationOptions;
}
let played: Played[];

// Where the mock lays each measured part out, in the drawing's 572 px.
const MOCK_BOXES: Record<
  string,
  (i: number) => [number, number, number, number]
> = {
  '[data-hero-drawing]': () => [0, 0, 572, 166],
  '[data-hero-part="tab"]': (i) => [44 + i * 64, 25, 58, 16],
  // Inside the app's (318, 12) 1.5 px outline, 50 down its list.
  '[data-hero-part="row-new"]': () => [319.5, 63.5, 217, 30],
};
// On screen at `onScreen` times the layout size, as under Hello's entrance.
function rectsAtScale(onScreen: number, boxes = MOCK_BOXES) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
    function (this: Element) {
      for (const [selector, box] of Object.entries(boxes)) {
        if (!this.matches(selector)) continue;
        const i = [...document.querySelectorAll(selector)].indexOf(this);
        const [x, y, w, h] = box(i).map((n) => n * onScreen);
        return new DOMRect(x, y, w, h);
      }
      return new DOMRect(0, 0, 0, 0);
    }
  );
}
// The hero's box inside its 1px frame; outside, it is 2 wider. The drawing has no frame: 572 wide.
const stubHeroBox = (innerWidth: number, innerHeight = 166) => {
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(
    function (this: HTMLElement) {
      return this.matches('[data-hero-drawing]') ? 572 : innerWidth + 2;
    }
  );
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(
    innerWidth
  );
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
    innerHeight
  );
};

beforeEach(() => {
  played = [];
  Object.defineProperty(Element.prototype, 'animate', {
    configurable: true,
    value(
      this: Element,
      keyframes: Keyframe[],
      timing: KeyframeAnimationOptions
    ) {
      played.push({ el: this, keyframes, timing });
      return {
        finish: () => undefined,
        cancel: () => undefined,
        finished: Promise.resolve(),
      };
    },
  });
  stubHeroBox(572);
  rectsAtScale(1);
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, 'animate');
  vi.restoreAllMocks();
});

async function heroOf(frame: 'start' | 'end' = 'start') {
  const { container } = await renderWithProviders(
    <WelcomeHero frame={frame} sideInset={20} />
  );
  const hero = container.querySelector<HTMLElement>('[data-hero-frame]');
  if (hero === null) throw new Error('no hero');
  return hero;
}
const beatsOn = (part: string) =>
  played.filter((p) => p.el.matches(`[data-hero-part="${part}"]`));
const timesOf = (beats: Played[]) =>
  beats.map((p) => [p.timing.delay, p.timing.duration]);
const part = (name: string) => {
  const el = document.querySelector(`[data-hero-part="${name}"]`);
  if (el === null) throw new Error(`no ${name}`);
  return el;
};
const parts = (name: string) => [
  ...document.querySelectorAll(`[data-hero-part="${name}"]`),
];

describe('the loop', () => {
  test('the loop’s beats at the spec’s times', async () => {
    playWelcomeLoop(await heroOf());
    const L = WELCOME_LOOP;
    expect(timesOf(beatsOn('save-flash'))).toEqual([
      [L.SAVE_AT_MS, L.FLASH_MS],
    ]);
    const tabs = parts('tab');
    expect(tabs).toHaveLength(3);
    tabs.forEach((tab, i) => {
      expect(timesOf(played.filter((p) => p.el === tab))).toEqual([
        [L.INTO_AT_MS + i * L.TAB_STAGGER_MS, L.ARC_MS],
        [L.OUT_AT_MS + i * L.TAB_STAGGER_MS, L.ARC_MS],
      ]);
    });
    expect(timesOf(beatsOn('row'))).toEqual([
      [L.ROOM_AT_MS, L.SLIDE_MS],
      [L.ROOM_AT_MS, L.SLIDE_MS],
    ]);
    expect(beatsOn('row')[0].keyframes[1].transform).toBe(
      `translateY(${L.ROW_PX}px)`
    );
    expect(timesOf(beatsOn('row-new'))).toEqual([
      [L.NEW_ROW_AT_MS, L.SLIDE_MS],
    ]);
    expect(timesOf(beatsOn('window'))).toEqual([
      [L.CLOSE_AT_MS, L.CLOSE_MS],
      [L.BACK_AT_MS, L.RETURN_MS],
    ]);
    expect(beatsOn('window')[0].keyframes[1]).toEqual({
      opacity: 0,
      transform: `scale(${L.CLOSED_SCALE})`,
    });
    expect(timesOf(beatsOn('row-new-flash'))).toEqual([
      [L.OPEN_AT_MS, L.OPEN_FLASH_MS],
    ]);
    // 3 tabs × 2, the window × 2, the two rows, and one each for Save, the new row and Open.
    expect(played).toHaveLength(13);
  });

  test('the tabs arc into the new row and back, shrinking to 0.4', async () => {
    playWelcomeLoop(await heroOf());
    const [into, back] = played.filter((p) => p.el === parts('tab')[0]);
    // The mock's landing: the app's left + 30, its top + 62 (the new row's + 28.5, + 10.5), from the tab at (44, 25).
    expect(into.keyframes).toEqual([
      { transform: 'translate(0px, 0px) scale(1)', opacity: 1 },
      {
        transform: 'translate(152px, -9.5px) scale(0.9)',
        opacity: 1,
        offset: 0.5,
      },
      { transform: 'translate(304px, 49px) scale(0.4)', opacity: 0 },
    ]);
    expect(back.keyframes).toEqual([...into.keyframes].reverse());
    expect(into.timing.easing).toBe('ease-in-out');
    expect(back.timing.easing).toBe('ease-in-out');
    const third = played.find((p) => p.el === parts('tab')[2]);
    expect(third?.keyframes[2].transform).toBe(
      'translate(176px, 49px) scale(0.4)'
    );
  });

  test('the tabs land on the new row wherever the list lays it out', async () => {
    const hero = await heroOf();
    // The row 10 right and 30 down: the landing moves with it.
    rectsAtScale(1, {
      ...MOCK_BOXES,
      '[data-hero-part="row-new"]': () => [329.5, 93.5, 217, 30],
    });
    playWelcomeLoop(hero);
    const landing = played.find((p) => p.el === parts('tab')[0])?.keyframes[2];
    expect(landing?.transform).toBe('translate(314px, 79px) scale(0.4)');
  });

  test('the second beat on a part never overrides the first before its delay', async () => {
    playWelcomeLoop(await heroOf());
    const twice = [...parts('tab'), part('window')];
    twice.forEach((el) => {
      const [first, second] = played.filter((p) => p.el === el);
      expect(first.timing.fill).toBe('both');
      expect(second.timing.fill).toBe('forwards');
    });
    const once = played.filter((p) => !twice.includes(p.el));
    expect(once.every((p) => p.timing.fill === 'both')).toBe(true);
  });

  test('arcs undo an ancestor’s scale, so a tab at half size still lands in the row', async () => {
    const hero = await heroOf();
    rectsAtScale(0.5);
    playWelcomeLoop(hero);
    const landing = played.find((p) => p.el === parts('tab')[0])?.keyframes[2];
    expect(landing?.transform).toBe('translate(304px, 49px) scale(0.4)');
  });

  test('all beats end by 3.4 s, and only transform and opacity move', async () => {
    playWelcomeLoop(await heroOf());
    const ends = played.map(
      (p) => Number(p.timing.delay) + Number(p.timing.duration)
    );
    expect(Math.max(...ends)).toBeLessThanOrEqual(3400);
    const moved = new Set(
      played.flatMap((p) => p.keyframes.flatMap((k) => Object.keys(k)))
    );
    moved.delete('offset');
    expect([...moved].sort()).toEqual(['opacity', 'transform']);
  });

  test('a hero without the window or new row plays nothing', async () => {
    const loop = playWelcomeLoop(document.createElement('div'));
    expect(played).toEqual([]);
    await expect(loop.done).resolves.toBe(false);
  });
});

describe('the drawing', () => {
  const drawing = () => {
    const el = document.querySelector<HTMLElement>('[data-hero-drawing]');
    if (el === null) throw new Error('no drawing');
    return el;
  };
  // The fit's translate and scale, from the drawing's transform; null before the hero has a width.
  const fit = () => {
    const m =
      /^translate\((-?[\d.]+)px, (-?[\d.]+)px\) scale\(([\d.]+)\)$/.exec(
        drawing().style.transform
      );
    return m === null
      ? null
      : { left: Number(m[1]), top: Number(m[2]), scale: Number(m[3]) };
  };
  const fitScale = () => fit()?.scale ?? Number.NaN;
  const hero = () => {
    const el = document.querySelector<HTMLElement>('[data-hero-frame]');
    if (el === null) throw new Error('no hero');
    return el;
  };
  const px = (name: string) => parseFloat(hero().style.getPropertyValue(name));

  // jsdom has no ResizeObserver: this one hands its callback to `resized`.
  let resized: () => void;
  beforeEach(() => {
    resized = () => undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe() {}
        disconnect() {}
      }
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // KAN-1059. The panes' outer edges on screen, from the hero's left and top: drawing x 34..538, y 12.
  const panes = () => {
    const f = fit();
    if (f === null) throw new Error('not fitted');
    return {
      left: f.left + 34 * f.scale,
      right: f.left + 538 * f.scale,
      top: f.top + 12 * f.scale,
    };
  };

  test('a cover 400 px wide: the panes keep 24 px from its top and sides, the band shows 74% of them', async () => {
    stubHeroBox(400);
    await heroOf();
    expect(getComputedStyle(drawing()).transformOrigin).toBe('0 0');
    expect(fitScale()).toBeCloseTo((400 - 48) / 504, 3);
    const p = panes();
    expect(p.left).toBeCloseTo(24, 0);
    expect(400 - p.right).toBeCloseTo(24, 0);
    expect(p.top).toBeCloseTo(24, 0);
    expect(px('--welcome-cover-height')).toBe(
      Math.round(24 + 146 * fitScale() * 0.74)
    );
  });

  test('a narrow cover keeps 16 px instead, and a wide one draws at full size, centred', async () => {
    stubHeroBox(328);
    await heroOf();
    expect(fitScale()).toBeCloseTo((328 - 32) / 504, 3);
    expect(panes().left).toBeCloseTo(16, 0);
    expect(panes().top).toBeCloseTo(16, 0);
    stubHeroBox(700);
    act(() => resized());
    expect(fitScale()).toBe(1);
    expect(panes().left).toBe(98);
    expect(700 - panes().right).toBe(98);
    expect(px('--welcome-cover-height')).toBe(Math.round(24 + 146 * 0.74));
  });

  test('Play again sits in the gap between the panes, a little below the band’s middle', async () => {
    for (const width of [328, 400, 616]) {
      stubHeroBox(width);
      await heroOf();
      const f = fit();
      if (f === null) throw new Error('not fitted');
      // The gap is drawing x 254..318.
      const gapMiddle = f.left + 286 * f.scale;
      // Within the 1px a rounded position can move it.
      const middle = {
        x: px('--welcome-replay-left') + 14,
        y: px('--welcome-replay-top') + 14,
      };
      expect(Math.abs(middle.x - gapMiddle)).toBeLessThanOrEqual(1);
      expect(
        Math.abs(middle.y - (px('--welcome-cover-height') / 2 + 4))
      ).toBeLessThanOrEqual(1);
      document.body.innerHTML = '';
    }
  });

  // The box-shadow each box's ::after outline paints, from the stylesheet Emotion wrote for it.
  const outlineShadowOf = (el: Element) => {
    const sheet = [...document.querySelectorAll('style')]
      .map((s) => s.textContent)
      .join('');
    const shadows = [...el.classList].flatMap((cls) =>
      [
        ...sheet.matchAll(
          new RegExp(`\\.${cls}::after\\{[^}]*box-shadow:([^;}]*)`, 'g')
        ),
      ].map((m) => m[1])
    );
    if (shadows.length !== 1) throw new Error(`${shadows.length} outlines`);
    return shadows[0];
  };
  const outlineWidth = () =>
    parseFloat(drawing().style.getPropertyValue('--soft-outline-width'));

  test('every outline stays 1.5 px on screen however far the drawing shrinks', async () => {
    stubHeroBox(400);
    await heroOf();
    for (const name of ['window', 'app', 'tab', 'save']) {
      expect(outlineShadowOf(part(name))).toContain('var(--soft-outline-width');
    }
    expect(outlineWidth() * fitScale()).toBeCloseTo(SOFT.OUTLINE, 6);
    expect(outlineWidth()).toBeGreaterThan(SOFT.OUTLINE);
    // The popup's width: drawn at full size, 1.5 as it is.
    stubHeroBox(572);
    act(() => resized());
    expect(fitScale()).toBe(1);
    expect(outlineWidth()).toBe(SOFT.OUTLINE);
  });

  test('a hero drawn in a closed dialog fits once the dialog opens', async () => {
    // A closed <dialog> lays nothing out, so the hero has no width yet: no fit, the cover at its full height.
    stubHeroBox(0, 0);
    await heroOf();
    expect(fit()).toBeNull();
    expect(getComputedStyle(hero()).height).toBe(
      `var(--welcome-cover-height, ${Math.round(24 + 146 * 0.74)}px)`
    );
    stubHeroBox(364);
    act(() => resized());
    expect(fitScale()).toBeCloseTo((364 - 32) / 504, 3);
  });

  test('the end frame is the story’s end', async () => {
    await heroOf('end');
    const style = (name: string) => getComputedStyle(part(name));
    expect(style('window').opacity).not.toBe('0');
    expect(style('window').transform).toBe('none');
    parts('tab').forEach((tab, i) => {
      expect(getComputedStyle(tab).transform).toBe('none');
      expect(getComputedStyle(tab).top).toBe('15px');
      expect(getComputedStyle(tab).left).toBe(`${42 + i * 64}px`);
    });
    expect(style('row-new').opacity).toBe('1');
    expect(style('row-new').transform).toBe('none');
    parts('row').forEach((row) =>
      expect(getComputedStyle(row).transform).toBe(
        `translateY(${WELCOME_LOOP.ROW_PX}px)`
      )
    );
    expect(style('save-flash').opacity).toBe('0');
    expect(style('row-new-flash').opacity).toBe('0');
  });

  test('the window and the app are one size, tops aligned, with equal margins either side', async () => {
    await heroOf('end');
    const box = (name: string) => {
      const s = getComputedStyle(part(name));
      return {
        left: parseFloat(s.left),
        top: parseFloat(s.top),
        width: parseFloat(s.width),
        height: parseFloat(s.height),
      };
    };
    const win = box('window');
    const app = box('app');
    expect([win.width, win.height, win.top]).toEqual([
      app.width,
      app.height,
      app.top,
    ]);
    const drawingWidth = parseFloat(getComputedStyle(drawing()).width);
    expect(win.left).toBe(drawingWidth - (app.left + app.width));
  });

  test('the start frame: no new row yet, the rows where it will go', async () => {
    await heroOf('start');
    expect(getComputedStyle(part('row-new')).opacity).toBe('0');
    parts('row').forEach((row) =>
      expect(getComputedStyle(row).transform).toBe('none')
    );
    expect(parts('window-row')).toHaveLength(5);
    expect(parts('save')).toHaveLength(1);
  });
});
