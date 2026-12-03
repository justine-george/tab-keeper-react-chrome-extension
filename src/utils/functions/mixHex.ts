// `over` laid at `share` (0..1) on `under`, both #RRGGBB, as a #RRGGBB: a solid colour, so contrast checks can read it.
export function mixHex(over: string, under: string, share: number): string {
  const channels = (hex: string) => {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
    if (m === null) throw new Error(`Not a #RRGGBB colour: ${hex}`);
    return [m[1], m[2], m[3]].map((c) => Number.parseInt(c, 16));
  };
  const a = channels(over);
  const b = channels(under);
  const t = Math.min(1, Math.max(0, share));
  return `#${a
    .map((v, i) => Math.round(v * t + b[i] * (1 - t)))
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}
