const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

/**
 * Where candles sit across the plot. The scale is a list of candles, not of clock time, so a gap in
 * the data (lunch, a lost feed) closes up, as traders expect.
 *
 * `spacing` is the pixels per candle (the zoom); `offset` is how many candle widths of empty space are
 * kept right of the last candle (the scroll). Candle i's centre is at
 *   x(i) = width - (last + offset - i + 0.5) * spacing
 */
export class TimeScale {
  static readonly MIN_SPACING = 1.5;
  static readonly MAX_SPACING = 60;

  spacing = 8;
  offset = 2;
  width = 0;
  count = 0;
  /** True once the member has panned or zoomed; until then the chart keeps the whole day in view. */
  moved = false;

  x(i: number): number { return this.width - (this.count - 1 + this.offset - i + 0.5) * this.spacing; }
  index(x: number): number { return this.count - 1 + this.offset + 0.5 - (this.width - x) / this.spacing; }

  /** The first and last candle with any part in view, clamped to the data. */
  visible(): [number, number] {
    return [Math.max(0, Math.floor(this.index(0))), Math.min(this.count - 1, Math.ceil(this.index(this.width)))];
  }

  /** Every candle in view, with two candle widths of room on the right. */
  fit(): void {
    if (!this.count || !this.width) return;
    this.spacing = clamp(this.width / (this.count + 2.5), TimeScale.MIN_SPACING, 40);
    this.offset = 2;
    this.moved = false;
  }

  /** Zoom by `factor`, keeping the candle under `x` where it is. */
  zoomAt(x: number, factor: number): void {
    const i = this.index(x);
    this.spacing = clamp(this.spacing * factor, TimeScale.MIN_SPACING, TimeScale.MAX_SPACING);
    this.offset = (this.width - x) / this.spacing - (this.count - 1) + i - 0.5;
    this.moved = true;
    this.clamp();
  }

  /** Scroll by `dx` pixels: positive moves the candles right, showing earlier ones. */
  pan(dx: number): void {
    this.offset -= dx / this.spacing;
    this.moved = true;
    this.clamp();
  }

  /** Put candle i in the middle of the view, keeping the zoom. */
  centre(i: number): void {
    this.offset = this.width / (2 * this.spacing) - (this.count - 1) + i - 0.5;
    this.moved = true;
    this.clamp();
  }

  /** Never scroll so far that fewer than three candles are left in view. */
  clamp(): void {
    const view = this.width / this.spacing;
    this.offset = clamp(this.offset, -(this.count - 3), Math.max(2, view - 3));
  }
}
