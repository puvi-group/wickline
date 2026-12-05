/** One candle. `time` is when it starts, in seconds since the epoch (UTC); the chart formats it in its own time zone. */
export type Bar = { time: number; open: number; high: number; low: number; close: number };

/**
 * Candles in columns, one Float64Array per field, so drawing and autoscale walk plain numbers and
 * allocate nothing. Candles are strictly in time order; `update` replaces the last one or adds the next,
 * which is how a live candle grows.
 */
export class Bars {
  time = new Float64Array(0);
  open = new Float64Array(0);
  high = new Float64Array(0);
  low = new Float64Array(0);
  close = new Float64Array(0);
  length = 0;

  set(bars: readonly Bar[]): void {
    for (let i = 1; i < bars.length; i++) {
      if (!(bars[i].time > bars[i - 1].time)) throw new Error(`Candles must be in time order: ${bars[i].time} does not come after ${bars[i - 1].time}`);
    }
    this.length = 0;
    this.reserve(bars.length);
    for (const b of bars) this.write(this.length++, b);
  }

  /** The last candle again (the same time) or the next one (a later time). An earlier time is refused. */
  update(bar: Bar): 'replaced' | 'added' {
    const n = this.length;
    if (n && bar.time === this.time[n - 1]) { this.write(n - 1, bar); return 'replaced'; }
    if (n && bar.time < this.time[n - 1]) throw new Error(`A candle at ${bar.time} is older than the last one, ${this.time[n - 1]}`);
    this.reserve(n + 1);
    this.write(this.length++, bar);
    return 'added';
  }

  at(i: number): Bar {
    return { time: this.time[i], open: this.open[i], high: this.high[i], low: this.low[i], close: this.close[i] };
  }

  /**
   * A time as a candle index, fractional between candles. Past either end it carries on in steps of
   * `step` seconds (the interval), so a moment after the last candle still has a place.
   */
  indexOfTime(t: number, step: number): number {
    const n = this.length, ts = this.time;
    if (!n) return 0;
    if (t <= ts[0]) return (t - ts[0]) / step;
    if (t >= ts[n - 1]) return n - 1 + (t - ts[n - 1]) / step;
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ts[m] <= t) lo = m; else hi = m; }
    return lo + (t - ts[lo]) / (ts[hi] - ts[lo]);
  }

  /** A candle index (fractional, or past either end) as a time in seconds: the inverse of indexOfTime. */
  timeOfIndex(i: number, step: number): number {
    const n = this.length, ts = this.time;
    if (!n) return 0;
    if (i <= 0) return ts[0] + i * step;
    if (i >= n - 1) return ts[n - 1] + (i - (n - 1)) * step;
    const k = Math.floor(i);
    return ts[k] + (i - k) * (ts[k + 1] - ts[k]);
  }

  /** The candle a moment falls in (it starts at or before `t`, and `t` is within `interval` seconds of its start), or -1 in a gap or past either end. */
  holding(t: number, interval: number): number {
    const n = this.length;
    if (!n || t < this.time[0]) return -1;
    const i = Math.min(n - 1, Math.floor(this.indexOfTime(t, interval)));
    return t < this.time[i] + interval ? i : -1;
  }

  /** The lowest low and highest high from candle i0 to i1, both included; null when there are none. */
  range(i0: number, i1: number): { min: number; max: number } | null {
    const a = Math.max(0, i0), z = Math.min(this.length - 1, i1);
    if (z < a) return null;
    let min = Infinity, max = -Infinity;
    for (let i = a; i <= z; i++) { if (this.low[i] < min) min = this.low[i]; if (this.high[i] > max) max = this.high[i]; }
    return { min, max };
  }

  private write(i: number, b: Bar) {
    this.time[i] = b.time; this.open[i] = b.open; this.high[i] = b.high; this.low[i] = b.low; this.close[i] = b.close;
  }

  private reserve(n: number) {
    if (n <= this.time.length) return;
    const size = Math.max(n, this.time.length * 2, 64);
    const grow = (a: Float64Array) => { const b = new Float64Array(size); b.set(a.subarray(0, this.length)); return b; };
    this.time = grow(this.time); this.open = grow(this.open); this.high = grow(this.high); this.low = grow(this.low); this.close = grow(this.close);
  }
}
