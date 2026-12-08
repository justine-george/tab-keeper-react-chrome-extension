import type { CDPSession, Page } from '@playwright/test';

// KAN-1099 G1. What a resize grip's ink draws, from the three pieces' boxes:
// three apart dots, the line covering the whole gap, or a melt between.
export type InkShape = 'dots' | 'line' | 'between';

export interface GripInk {
  shape: InkShape;
  // Top of the first piece to bottom of the last, in px.
  span: number;
  // Every piece touches the one before it: the dots have joined.
  joined: boolean;
  // The middle piece's drawn width, to 0.1px.
  width: number;
  // The focus ring on the dots' box.
  ring: string;
}

interface InkWindow {
  __readInk?: (sel: string) => GripInk;
  __ink: GripInk[];
  __inkOn: boolean;
}

// Runs in the page: puts the reader of the grip `sel` on window, once.
const installReader = () => {
  const w = window as unknown as InkWindow;
  if (w.__readInk) return;
  w.__readInk = (sel) => {
    const grip = document.querySelector(sel)!;
    const g = grip.getBoundingClientRect();
    const ink = Array.from(
      grip.querySelectorAll(':scope > span > b > i'),
      (i) => i.getBoundingClientRect()
    );
    const top = Math.min(...ink.map((r) => r.top));
    const bottom = Math.max(...ink.map((r) => r.bottom));
    const joined = ink.every((r, k) => k === 0 || r.top <= ink[k - 1].bottom);
    const box = getComputedStyle(grip.querySelector(':scope > span')!);
    let shape: InkShape = 'between';
    // Under the box's 1.15x the line runs past the gap's ends, out of view.
    if (top <= g.top + 1 && bottom >= g.bottom - 1) {
      shape = 'line';
    } else if (!joined && ink.every((r) => r.height < 5)) {
      shape = 'dots';
    }
    return {
      shape,
      span: bottom - top,
      joined,
      width: Math.round(ink[1].width * 10) / 10,
      ring: `${box.outlineStyle} ${box.outlineWidth}`,
    };
  };
};

export const gripInk = async (page: Page, sel: string): Promise<GripInk> => {
  await page.evaluate(installReader);
  return page.evaluate(
    (sel) => (window as unknown as InkWindow).__readInk!(sel),
    sel
  );
};

// Starts reading the grip's ink every frame; `takeInkFrames` stops and
// returns them. Start it, then hover or leave.
export const startInkFrames = async (
  page: Page,
  sel: string
): Promise<void> => {
  await page.evaluate(installReader);
  await page.evaluate((sel) => {
    const w = window as unknown as InkWindow;
    w.__ink = [];
    w.__inkOn = true;
    const tick = () => {
      if (!w.__inkOn) return;
      w.__ink.push(w.__readInk!(sel));
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, sel);
};

export const takeInkFrames = (page: Page): Promise<GripInk[]> =>
  page.evaluate(() => {
    const w = window as unknown as InkWindow;
    w.__inkOn = false;
    return w.__ink;
  });

// Resolves on the first frame the grip's dots have joined.
export const untilJoined = async (page: Page, sel: string): Promise<void> => {
  await page.evaluate(installReader);
  await page.waitForFunction(
    (sel) => (window as unknown as InkWindow).__readInk!(sel).joined,
    sel,
    { polling: 'raf' }
  );
};

// The grip's ink row by row, as painted at `scale`: for each device-pixel row from
// `fromY` to `toY` (CSS px), how many of the 14 device pixels across the
// gap's centre differ from the gap's ground, read 3.5px left of the centre.
export async function inkRowWidths(
  page: Page,
  cdp: CDPSession,
  sel: string,
  fromY: number,
  toY: number,
  scale = 2
): Promise<number[]> {
  const g = (await page.locator(sel).boundingBox())!;
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  return page.evaluate(
    async ({ data, cx, fromY, toY, scale }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const x = c.getContext('2d')!;
      x.drawImage(img, 0, 0);
      const left = Math.round(cx * scale) - 7;
      const rows = Math.round((toY - fromY) * scale);
      const d = x.getImageData(left, Math.round(fromY * scale), 14, rows).data;
      const widths: number[] = [];
      for (let r = 0; r < rows; r++) {
        const at = (k: number) => (r * 14 + k) * 4;
        let w = 0;
        for (let k = 1; k < 14; k++) {
          const diff =
            Math.abs(d[at(k)] - d[at(0)]) +
            Math.abs(d[at(k) + 1] - d[at(0) + 1]) +
            Math.abs(d[at(k) + 2] - d[at(0) + 2]);
          if (diff > 60) w++;
        }
        widths.push(w);
      }
      return widths;
    },
    { data, cx: g.x + g.width / 2, fromY, toY, scale }
  );
}
