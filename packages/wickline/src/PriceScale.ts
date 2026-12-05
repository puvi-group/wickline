export type Range = { min: number; max: number };

/** A round step (1, 2 or 5 times a power of ten) that gives about `count` steps across `range`. */
export function niceStep(range: number, count: number): number {
  const raw = range / Math.max(1, count), mag = 10 ** Math.floor(Math.log10(raw)), n = raw / mag;
  return (n < 1.5 ? 1 : n < 3 ? 2 : n < 7 ? 5 : 10) * mag;
}

/** `r` with its top raised so its old top sits `room` pixels below the new one on a scale `height` pixels tall. */
export function withHeadroom(r: Range, room: number, height: number): Range {
  const px = Math.min(room, height / 2);
  return px > 0 ? { min: r.min, max: r.max + ((r.max - r.min) * px) / (height - px) } : r;
}

/**
 * The range to show for values from `min` to `max`, with `pad` of the range added above and below so
 * nothing touches the edge. A flat or empty range still gets room.
 */
export function padded(min: number, max: number, pad: number): Range {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1 };
  if (max - min < 1e-9) { const r = Math.max(Math.abs(min) * 0.001, 1); return { min: min - r, max: max + r }; }
  const m = (max - min) * pad;
  return { min: min - m, max: max + m };
}

/**
 * Prices up and down one pane: `top` and `height` in pixels, the range from autoscale unless the member
 * has dragged the scale (`manual`).
 */
export class PriceScale {
  top = 0;
  height = 1;
  min = 0;
  max = 1;
  manual: Range | null = null;

  setRange(auto: Range): void {
    const r = this.manual ?? auto;
    this.min = r.min; this.max = r.max;
  }
  y(v: number): number { return this.top + ((this.max - v) / (this.max - this.min)) * this.height; }
  value(y: number): number { return this.max - ((y - this.top) / this.height) * (this.max - this.min); }

  /** The prices to label, about one every 44 pixels. */
  ticks(): number[] {
    const step = niceStep(this.max - this.min, this.height / 44), out: number[] = [];
    for (let v = Math.ceil(this.min / step) * step; v <= this.max + 1e-9; v += step) out.push(Math.round(v / step) * step);
    return out;
  }

  /** Stretch or squeeze `from` around its middle by `factor`; the range then stays until reset. */
  zoom(from: Range, factor: number): void {
    const mid = (from.min + from.max) / 2, half = ((from.max - from.min) / 2) * factor;
    this.manual = { min: mid - half, max: mid + half };
  }
}
