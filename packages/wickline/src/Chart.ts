import { type Bar, Bars } from './Bars.ts';
import { crisp, snap } from './Pixels.ts';
import { padded, PriceScale } from './PriceScale.ts';
import { minuteOfDay, tickStep, timeTicks } from './Ticks.ts';
import { TimeScale } from './TimeScale.ts';

/**
 * A candle chart on Canvas 2D. No library and no dependency:
 * written from the browser's Canvas 2D, Pointer Events and ResizeObserver specs.
 *
 * Two canvases. The scene (grid, series, scales) repaints only when data, view or theme change; the
 * overlay (crosshair and its labels) repaints on every pointer move, and is cheap. Both paint in one
 * requestAnimationFrame, only the candles in view, with lines snapped to device pixels.
 */

export type Theme = {
  background: string; grid: string; border: string; text: string;
  up: string; down: string;
  crosshair: string; crosshairLabel: string; crosshairText: string;
  /** The shade of a stretch of candles picked by dragging (`setAsking`); the crosshair's colour, faint, if not given. */
  selection?: string;
  /** For prices and times on the scales; a tabular-figure font keeps them from jumping. */
  font: string;
};

/** `lastTag` labels the last close on the price scale; `lastLine` also draws it across the plot, dotted. */
export type CandleSeries = { type: 'candles'; lastTag?: boolean; lastLine?: boolean };
/** One value per candle (NaN where there is none). `colors`, if given, colours each point, and the line breaks where the colour changes. */
export type LineSeries = { type: 'line'; values: ArrayLike<number>; color: string; width?: number; dash?: number[]; colors?: ArrayLike<string>; lastTag?: boolean };
/** A shaded band between two lines (Bollinger Bands, a 30 to 70 zone), broken where either is NaN. */
export type FillSeries = { type: 'fill'; upper: ArrayLike<number>; lower: ArrayLike<number>; color: string };
/** Bars from zero, one per candle (a MACD histogram); `colors`, if given, colours each bar. */
export type HistSeries = { type: 'hist'; values: ArrayLike<number>; color: string; colors?: ArrayLike<string> };
export type Series = CandleSeries | LineSeries | FillSeries | HistSeries;

/**
 * A price across the pane, named on the plot and tagged on the price scale. `keep` (default true)
 * stretches the scale so it stays in view; a level that does not keep shows as a tag on the scale's
 * edge, pointing the way, while it is out of view. Give it an `id` to be told when it is hovered.
 */
export type Level = { id?: string; price: number; color: string; label?: string; textColor?: string; dashed?: boolean; keep?: boolean };
/** A shaded range of prices under the candles; null on a side runs to the pane's edge. */
export type Band = { low: number | null; high: number | null; color: string };
/** A moment on the candle it falls in (`time` in seconds), drawn above its high or below its low. Give it an `id` to be told when it is hovered. */
export type Marker = { id?: string; time: number; text?: string; color: string; place: 'above' | 'below'; shape: 'circle' | 'arrowUp' | 'arrowDown' };

/**
 * Insight primitives: what a reader of the chart (a person's rules, or an AI's) pins on it. Each has an
 * id, so the chart says when it is hovered or clicked and the caller opens its card.
 */
/** A note pinned to a candle (`time` in seconds) at a price: a short title in a pill above or below, with a stem to the price. */
export type Callout = { id: string; time: number; price: number; text: string; color: string; textColor?: string; place: 'above' | 'below'; selected?: boolean };
/** A span of candles (from and to in seconds, both included) shaded across the pane; `low` and `high` limit it to a range of prices. */
export type Zone = { from: number; to: number; low?: number | null; high?: number | null; color: string };
/** A line between two moments at two prices, such as two swings that disagree. */
export type Link = { from: { time: number; price: number }; to: { time: number; price: number }; color: string; dashed?: boolean };
/** A moment in the strip under the time scale, drawn as a dot. The strip shows while there are any. */
export type StripEvent = { id: string; time: number; color: string; selected?: boolean };

/** A pane: series sharing one price scale. `range` is always kept in view (0 to 100 for RSI); `format` writes its prices. */
export type Pane = {
  id: string; weight?: number; series: Series[]; range?: [number, number]; format?: (v: number) => string;
  levels?: Level[]; band?: Band | null; markers?: Marker[];
  callouts?: Callout[]; zones?: Zone[]; links?: Link[];
};

export type HoverKind = 'level' | 'marker' | 'callout' | 'event';
/** What the pointer is over: a callout or event first, then a marker on the candle under it, else a level within 6 pixels. */
export type Hover = { kind: HoverKind; id: string; x: number; y: number };

/** Where a pane sits in the chart's element, in CSS pixels; `width` is the plot's, without the price scale. */
export type PaneRect = { id: string; top: number; height: number; width: number };

export type ChartOptions = {
  theme: Theme;
  /** An IANA time zone for the time labels, such as Asia/Kolkata. Candle times stay UTC. */
  timeZone?: string;
  locale?: string;
  /** The candle length in seconds, for times past the last candle. Defaults to 60. */
  interval?: number;
  /** Read by screen readers; the caller keeps it saying what the chart shows. */
  label?: string;
  /** The candle under the member's crosshair (its index), or null when it leaves. Not called for showCrosshair. */
  onCrosshair?: (index: number | null) => void;
  onHover?: (hover: Hover | null) => void;
  /** A click or tap: on something with an id (what `onHover` would name), or null on empty chart. */
  onSelect?: (hit: Hover | null) => void;
  /** While asking (`setAsking`), a drag across candles: the first and last candle's times in seconds, in order. */
  onRange?: (from: number, to: number) => void;
  /** Where each pane is, told when that changes: for a legend or anything else laid over a pane. */
  onLayout?: (panes: PaneRect[]) => void;
};

const AXIS_W = 78, TIME_H = 22, STRIP_H = 14, DIVIDER_HIT = 5, MIN_PANE = 48, LONG_PRESS_MS = 420, LEVEL_HIT = 6, EDGE_TAG = 9;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

type Laid = { id: string; pane: Pane; scale: PriceScale; fmt: (v: number) => string };
type Spot = { kind: HoverKind; id: string; x: number; y: number; w: number; h: number };
type Drag =
  | { kind: 'pan'; x: number; y: number; moved: boolean; touch: boolean }
  | { kind: 'cross' }
  | { kind: 'range'; i0: number; i1: number }
  | { kind: 'pinch'; dist: number; spacing: number; mid: number }
  | { kind: 'yscale'; y: number; laid: Laid; from: { min: number; max: number } }
  | { kind: 'xscale'; x: number; spacing: number }
  | { kind: 'divider'; a: Laid; b: Laid };

export class Chart {
  readonly bars = new Bars();
  readonly time = new TimeScale();
  private panes: Pane[] = [{ id: 'main', series: [{ type: 'candles', lastTag: true }] }];
  private weights = new Map<string, number>();
  private scales = new Map<string, PriceScale>();
  private laid: Laid[] = [];
  private theme: Theme;
  private interval: number;
  private readonly el: HTMLElement;
  private readonly scene: HTMLCanvasElement;
  private readonly overlay: HTMLCanvasElement;
  private readonly fmtTime: Intl.DateTimeFormat;
  private readonly fmtFull: Intl.DateTimeFormat;
  private readonly minute: (t: number) => number;
  private readonly locale: string;
  private readonly onCrosshair?: (index: number | null) => void;
  private readonly onHover?: (hover: Hover | null) => void;
  private readonly onSelect?: (hit: Hover | null) => void;
  private readonly onRange?: (from: number, to: number) => void;
  private readonly onLayout?: (panes: PaneRect[]) => void;
  private laidKey = '';
  private asking = false;
  private range: { from: number; to: number } | null = null;
  private events: StripEvent[] = [];
  private hoverShown: string | null = null;
  /** Where markers and edge tags were drawn, for hovering. */
  private spots: Spot[] = [];
  /** A crosshair put there by the caller (another chart's minute), in seconds. */
  private external: number | null = null;
  private w = 1; private h = 1; private dpr = 1;
  private plotH = 1;
  private pointer: { x: number; y: number } | null = null;
  private keyIndex: number | null = null;
  private crossShown: number | null | undefined = undefined;
  private drag: Drag | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private press = 0;
  private raf = 0;
  private sceneDirty = true;
  private readonly ro: ResizeObserver;
  private dprWatch: MediaQueryList | null = null;
  private readonly onDpr = () => this.resize();

  constructor(el: HTMLElement, options: ChartOptions) {
    this.el = el;
    this.theme = options.theme;
    this.interval = options.interval ?? 60;
    this.locale = options.locale ?? 'en-US';
    this.onCrosshair = options.onCrosshair;
    this.onHover = options.onHover;
    this.onSelect = options.onSelect;
    this.onRange = options.onRange;
    this.onLayout = options.onLayout;
    const timeZone = options.timeZone ?? 'UTC';
    this.fmtTime = new Intl.DateTimeFormat(this.locale, { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    this.fmtFull = new Intl.DateTimeFormat(this.locale, { timeZone, weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    this.minute = minuteOfDay(timeZone);

    if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
    this.scene = document.createElement('canvas');
    this.overlay = document.createElement('canvas');
    for (const c of [this.scene, this.overlay]) Object.assign(c.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' });
    this.overlay.style.touchAction = 'none';
    this.overlay.tabIndex = 0;
    this.overlay.setAttribute('role', 'img');
    this.overlay.setAttribute('aria-label', options.label ?? 'Candle chart');
    el.append(this.scene, this.overlay);

    const on = <K extends keyof HTMLElementEventMap>(t: K, f: (e: HTMLElementEventMap[K]) => void, o?: AddEventListenerOptions) => this.overlay.addEventListener(t, f, o);
    on('pointerdown', (e) => this.down(e));
    on('pointermove', (e) => this.move(e));
    on('pointerup', (e) => this.up(e));
    on('pointercancel', (e) => this.up(e));
    on('pointerleave', (e) => { if (e.pointerType === 'mouse' && !this.drag) { this.pointer = null; this.tellHover(null); this.paint(false); } });
    on('wheel', (e) => this.wheel(e), { passive: false });
    on('keydown', (e) => this.key(e));
    on('dblclick', (e) => this.dbl(e));
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(el);
    this.resize();
  }

  // ---- what the caller changes

  /** All the candles. The view stays where the member left it when this is the same day growing. */
  setData(bars: readonly Bar[], interval = this.interval): void {
    const sameDay = this.bars.length > 0 && bars.length > 0 && this.bars.time[0] === bars[0].time && interval === this.interval;
    this.interval = interval;
    this.bars.set(bars);
    this.time.count = this.bars.length;
    if (!sameDay) this.time.fit();
    else if (!this.time.moved) this.time.fit();
    this.paint(true);
  }

  /** The forming candle, or the next one: cheaper than setData for a live price. */
  update(bar: Bar): void {
    this.bars.update(bar);
    this.time.count = this.bars.length;
    if (!this.time.moved) this.time.fit();
    this.paint(true);
  }

  setPanes(panes: Pane[]): void {
    this.panes = panes;
    for (const id of [...this.scales.keys()]) if (!panes.some((p) => p.id === id)) { this.scales.delete(id); this.weights.delete(id); }
    this.paint(true);
  }

  setTheme(theme: Theme): void { this.theme = theme; this.paint(true); }

  /** The moments in the strip under the time scale; an empty list hides the strip. */
  setEvents(events: StripEvent[]): void { this.events = events; this.paint(true); }

  /** Put the crosshair on the candle holding `time` (seconds), at its close; null takes it away. For linking two charts. */
  showCrosshair(time: number | null): void { this.external = time; this.paint(false); }
  setLabel(label: string): void { this.overlay.setAttribute('aria-label', label); }

  /** While on, a drag across the plot picks a stretch of candles (told through `onRange`) instead of panning. */
  setAsking(on: boolean): void { this.asking = on; this.overlay.style.cursor = on ? 'col-resize' : ''; }
  /** Shade the candles from `from` to `to` (seconds, both included), as a picked stretch; null clears it. */
  showRange(from: number | null, to = from): void { this.range = from === null || to === null ? null : { from: Math.min(from, to), to: Math.max(from, to) }; this.paint(false); }

  /** Back to the whole day on autoscale. */
  reset(): void {
    for (const s of this.scales.values()) s.manual = null;
    this.time.fit();
    this.paint(true);
  }

  destroy(): void {
    cancelAnimationFrame(this.raf);
    clearTimeout(this.press);
    this.ro.disconnect();
    this.dprWatch?.removeEventListener('change', this.onDpr);
    this.scene.remove(); this.overlay.remove();
  }

  // ---- size and layout

  private resize() {
    const r = this.el.getBoundingClientRect();
    this.w = Math.max(1, Math.round(r.width)); this.h = Math.max(1, Math.round(r.height));
    this.dpr = window.devicePixelRatio || 1;
    for (const c of [this.scene, this.overlay]) { c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr); }
    // Moving the window to a screen with another pixel ratio changes it without a resize.
    this.dprWatch?.removeEventListener('change', this.onDpr);
    this.dprWatch = window.matchMedia(`(resolution: ${this.dpr}dppx)`);
    this.dprWatch.addEventListener('change', this.onDpr);
    this.time.width = Math.max(0, this.w - AXIS_W);
    if (!this.time.moved) this.time.fit();
    this.paint(true);
  }

  private layout() {
    const total = Math.max(1, this.h - TIME_H - (this.events.length ? STRIP_H : 0));
    this.plotH = total;
    const ws = this.panes.map((p) => this.weights.get(p.id) ?? p.weight ?? (p.id === this.panes[0].id ? 3 : 1));
    const sum = ws.reduce((a, b) => a + b, 0);
    const [i0, i1] = this.time.visible();
    let top = 0;
    this.laid = this.panes.map((pane, k) => {
      const scale = this.scales.get(pane.id) ?? new PriceScale();
      this.scales.set(pane.id, scale);
      const h = k === this.panes.length - 1 ? total - top : Math.round((ws[k] / sum) * total);
      scale.top = top; scale.height = h; top += h;
      let min = Infinity, max = -Infinity;
      for (const s of pane.series) {
        if (s.type === 'candles') { const r = this.bars.range(i0, i1); if (r) { min = Math.min(min, r.min); max = Math.max(max, r.max); } continue; }
        const take = (v: number) => { if (Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } };
        for (let i = i0; i <= i1; i++) {
          if (s.type === 'fill') { take(s.upper[i]); take(s.lower[i]); } else take(s.values[i]);
        }
        if (s.type === 'hist') take(0);
      }
      if (pane.range) { min = Math.min(min, pane.range[0]); max = Math.max(max, pane.range[1]); }
      for (const l of pane.levels ?? []) if (l.keep !== false) { min = Math.min(min, l.price); max = Math.max(max, l.price); }
      scale.setRange(padded(min, max, pane.range ? 0.04 : 0.08));
      const fmt = pane.format ?? ((v: number) => v.toLocaleString(this.locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
      return { id: pane.id, pane, scale, fmt };
    });
    const rects = this.laid.map((L) => ({ id: L.id, top: L.scale.top, height: L.scale.height, width: this.time.width }));
    const key = JSON.stringify(rects);
    if (key !== this.laidKey) { this.laidKey = key; this.onLayout?.(rects); }
  }

  // ---- painting

  private paint(scene: boolean) {
    if (scene) this.sceneDirty = true;
    if (this.raf) return;
    this.raf = requestAnimationFrame(() => {
      this.raf = 0;
      if (this.sceneDirty) { this.layout(); this.paintScene(); this.sceneDirty = false; }
      this.paintOverlay();
    });
  }

  private ctx(c: HTMLCanvasElement) { const x = c.getContext('2d')!; x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); return x; }
  private line(v: number, lw = 1) { return crisp(v, lw, this.dpr); }

  private paintScene() {
    const c = this.ctx(this.scene), T = this.theme, W = this.time.width, [i0, i1] = this.time.visible();
    this.spots = [];
    c.clearRect(0, 0, this.w, this.h);
    c.fillStyle = T.background; c.fillRect(0, 0, this.w, this.h);
    c.font = `11px ${T.font}`; c.textBaseline = 'middle';
    const ticks = timeTicks(this.bars.time.subarray(0, this.bars.length), i0, i1, tickStep(this.time.spacing, this.interval / 60), this.minute);

    for (const L of this.laid) {
      const s = L.scale;
      c.save();
      c.beginPath(); c.rect(0, s.top, W, s.height); c.clip();
      c.strokeStyle = T.grid; c.lineWidth = 1; c.beginPath();
      for (const v of s.ticks()) { const y = this.line(s.y(v)); c.moveTo(0, y); c.lineTo(W, y); }
      for (const i of ticks) { const x = this.line(this.time.x(i)); c.moveTo(x, s.top); c.lineTo(x, s.top + s.height); }
      c.stroke();
      if (L.pane.band) this.paintBand(c, s, L.pane.band);
      for (const z of L.pane.zones ?? []) this.paintZone(c, s, z);
      for (const series of L.pane.series) {
        if (series.type === 'candles') this.paintCandles(c, s, i0, i1);
        else if (series.type === 'fill') this.paintFill(c, s, series, i0, i1);
        else if (series.type === 'hist') this.paintHist(c, s, series, i0, i1);
        else this.paintLine(c, s, series, i0, i1);
      }
      this.paintLastLine(c, L);
      this.paintLevels(c, L);
      this.paintMarkers(c, L, i0, i1);
      for (const k of L.pane.links ?? []) this.paintLink(c, s, k);
      this.paintCallouts(c, L);
      c.restore();
      c.strokeStyle = T.border; c.lineWidth = 1; c.beginPath();
      if (s.top > 0) { const y = this.line(s.top); c.moveTo(0, y); c.lineTo(this.w, y); }
      const ax = this.line(W); c.moveTo(ax, s.top); c.lineTo(ax, s.top + s.height); c.stroke();
      this.paintAxis(c, L);
    }

    const ty = this.plotH;
    c.strokeStyle = T.border; c.beginPath(); c.moveTo(0, this.line(ty)); c.lineTo(this.w, this.line(ty)); c.stroke();
    c.fillStyle = T.text; c.textAlign = 'center';
    for (const i of ticks) { const x = this.time.x(i); if (x > 16 && x < W - 16) c.fillText(this.fmtTime.format(new Date(this.bars.time[i] * 1000)), x, ty + TIME_H / 2); }
    this.paintStrip(c);
  }

  /** A time as an x, between candles too; past either end it carries on at the interval. */
  private xOf(time: number) { return this.time.x(this.bars.indexOfTime(time, this.interval)); }

  private paintZone(c: CanvasRenderingContext2D, s: PriceScale, z: Zone) {
    const half = this.time.spacing / 2, x0 = this.xOf(z.from) - half, x1 = this.xOf(z.to) + half;
    const bottom = s.top + s.height;
    const top = z.high == null ? s.top : clamp(s.y(z.high), s.top, bottom), low = z.low == null ? bottom : clamp(s.y(z.low), s.top, bottom);
    if (x1 <= x0 || low <= top) return;
    c.fillStyle = z.color; c.fillRect(x0, top, x1 - x0, low - top);
  }

  private paintLink(c: CanvasRenderingContext2D, s: PriceScale, k: Link) {
    c.strokeStyle = k.color; c.lineWidth = 1.5; c.setLineDash(k.dashed ? [4, 3] : []);
    c.beginPath(); c.moveTo(this.xOf(k.from.time), s.y(k.from.price)); c.lineTo(this.xOf(k.to.time), s.y(k.to.price)); c.stroke();
    c.setLineDash([]);
  }

  // Callouts: a pill 30 pixels from the price, moved further out while it would cover one already drawn.
  private paintCallouts(c: CanvasRenderingContext2D, L: Laid) {
    const s = L.scale, W = this.time.width, placed: { x: number; y: number; w: number; h: number }[] = [];
    c.font = `600 11px ${this.theme.font}`; c.textAlign = 'center';
    const list = [...(L.pane.callouts ?? [])].sort((a, b) => Number(!!a.selected) - Number(!!b.selected));
    for (const k of list) {
      const i = this.candleOf(k.time);
      if (i < 0) continue;
      const x = this.time.x(i), py = s.y(k.price), up = k.place === 'above', h = 18;
      if (x < -40 || x > W + 40) continue;
      let text = k.text;
      while (text.length > 4 && c.measureText(text).width > 180) text = text.slice(0, -2);
      if (text !== k.text) text += '…';
      const w = c.measureText(text).width + 14, bx = clamp(x - w / 2, 2, W - w - 2);
      let by = up ? py - 30 - h : py + 30;
      const hits = (y: number) => placed.some((r) => bx < r.x + r.w && bx + w > r.x && y < r.y + r.h + 3 && y + h + 3 > r.y);
      for (let n = 0; n < 4 && hits(by); n++) by += up ? -(h + 4) : h + 4;
      by = clamp(by, s.top + 2, s.top + s.height - h - 2);
      placed.push({ x: bx, y: by, w, h });
      c.strokeStyle = k.color; c.lineWidth = 1;
      c.beginPath(); c.moveTo(this.line(x), up ? by + h : by); c.lineTo(this.line(x), py); c.stroke();
      c.fillStyle = k.color; c.beginPath(); c.arc(x, py, 2.5, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.roundRect(bx, by, w, h, 9); c.fill();
      if (k.selected) { c.strokeStyle = this.theme.crosshairLabel; c.lineWidth = 2; c.beginPath(); c.roundRect(bx - 2, by - 2, w + 4, h + 4, 11); c.stroke(); }
      c.fillStyle = k.textColor ?? this.theme.background; c.fillText(text, bx + w / 2, by + h / 2 + 0.5);
      this.spots.push({ kind: 'callout', id: k.id, x: bx, y: by, w, h });
    }
    c.textAlign = 'left'; c.font = `11px ${this.theme.font}`;
  }

  private paintStrip(c: CanvasRenderingContext2D) {
    if (!this.events.length) return;
    const y = this.plotH + TIME_H + STRIP_H / 2, W = this.time.width;
    for (const e of this.events) {
      const i = this.candleOf(e.time), x = i < 0 ? -1 : this.time.x(i);
      if (x < 0 || x > W) continue;
      c.fillStyle = e.color; c.beginPath(); c.arc(x, y, e.selected ? 4.5 : 3.5, 0, Math.PI * 2); c.fill();
      if (e.selected) { c.strokeStyle = this.theme.crosshairLabel; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 6.5, 0, Math.PI * 2); c.stroke(); }
      this.spots.push({ kind: 'event', id: e.id, x: x - 6, y: y - 7, w: 12, h: 14 });
    }
  }

  private paintCandles(c: CanvasRenderingContext2D, s: PriceScale, i0: number, i1: number) {
    const B = this.bars, sp = this.time.spacing, d = this.dpr;
    const body = Math.max(1 / d, Math.floor(sp * 0.72 * d) / d);
    c.lineWidth = 1;
    for (let i = Math.max(0, i0 - 1); i <= Math.min(B.length - 1, i1 + 1); i++) {
      const up = B.close[i] >= B.open[i], col = up ? this.theme.up : this.theme.down, x = this.time.x(i), xw = this.line(x);
      c.strokeStyle = col; c.fillStyle = col;
      c.beginPath(); c.moveTo(xw, s.y(B.high[i])); c.lineTo(xw, s.y(B.low[i])); c.stroke();
      // Too narrow for a body: the wick alone says it.
      if (sp < 3) continue;
      const yt = snap(s.y(Math.max(B.open[i], B.close[i])), d), yb = snap(s.y(Math.min(B.open[i], B.close[i])), d);
      c.fillRect(snap(x - body / 2, d), yt, body, Math.max(1 / d, yb - yt));
    }
  }

  private paintLine(c: CanvasRenderingContext2D, s: PriceScale, l: LineSeries, i0: number, i1: number) {
    c.lineWidth = l.width ?? 1.5; c.setLineDash(l.dash ?? []); c.lineJoin = 'round';
    let open = false, col = '';
    for (let i = Math.max(0, i0 - 1); i <= Math.min(this.bars.length - 1, i1 + 1); i++) {
      const v = l.values[i], ci = l.colors ? l.colors[i] : l.color;
      if (!Number.isFinite(v)) { if (open) c.stroke(); open = false; continue; }
      if (open && ci !== col) { c.stroke(); open = false; }
      const x = this.time.x(i), y = s.y(v);
      if (!open) { c.beginPath(); c.strokeStyle = ci; col = ci; c.moveTo(x, y); open = true; } else c.lineTo(x, y);
    }
    if (open) c.stroke();
    c.setLineDash([]);
  }

  private paintFill(c: CanvasRenderingContext2D, s: PriceScale, f: FillSeries, i0: number, i1: number) {
    c.fillStyle = f.color;
    let run: number[] = [];
    const flush = () => {
      if (run.length > 1) {
        c.beginPath();
        run.forEach((i, k) => (k ? c.lineTo(this.time.x(i), s.y(f.upper[i])) : c.moveTo(this.time.x(i), s.y(f.upper[i]))));
        for (let k = run.length - 1; k >= 0; k--) c.lineTo(this.time.x(run[k]), s.y(f.lower[run[k]]));
        c.closePath(); c.fill();
      }
      run = [];
    };
    for (let i = Math.max(0, i0 - 1); i <= Math.min(this.bars.length - 1, i1 + 1); i++) {
      if (Number.isFinite(f.upper[i]) && Number.isFinite(f.lower[i])) run.push(i); else flush();
    }
    flush();
  }

  private paintHist(c: CanvasRenderingContext2D, s: PriceScale, hs: HistSeries, i0: number, i1: number) {
    const d = this.dpr, w = Math.max(1 / d, Math.floor(this.time.spacing * 0.6 * d) / d), y0 = s.y(0);
    for (let i = Math.max(0, i0 - 1); i <= Math.min(this.bars.length - 1, i1 + 1); i++) {
      const v = hs.values[i];
      if (!Number.isFinite(v)) continue;
      const y = s.y(v);
      c.fillStyle = hs.colors ? hs.colors[i] : hs.color;
      c.fillRect(snap(this.time.x(i) - w / 2, d), snap(Math.min(y, y0), d), w, Math.max(1 / d, snap(Math.abs(y - y0), d)));
    }
  }

  private paintBand(c: CanvasRenderingContext2D, s: PriceScale, b: Band) {
    const bottom = s.top + s.height;
    const top = b.high === null ? s.top : clamp(s.y(b.high), s.top, bottom), low = b.low === null ? bottom : clamp(s.y(b.low), s.top, bottom);
    if (low <= top) return;
    c.fillStyle = b.color; c.fillRect(0, top, this.time.width, low - top);
  }

  // Levels: the line, and its name just left of the price scale above the line. Names of levels within
  // 10 pixels of each other share one label, so a name never drifts away from its line.
  private paintLevels(c: CanvasRenderingContext2D, L: Laid) {
    const s = L.scale, W = this.time.width, names: { y: number; text: string; color: string }[] = [];
    for (const l of L.pane.levels ?? []) {
      const y = s.y(l.price);
      if (y < s.top - 1 || y > s.top + s.height + 1) continue;
      const yy = this.line(y);
      c.strokeStyle = l.color; c.lineWidth = 1; c.setLineDash(l.dashed ? [5, 4] : []);
      c.beginPath(); c.moveTo(0, yy); c.lineTo(W, yy); c.stroke();
      if (l.label) names.push({ y: yy, text: l.label, color: l.color });
    }
    c.setLineDash([]);
    names.sort((a, b) => a.y - b.y);
    const groups: typeof names = [];
    for (const n of names) { const g = groups[groups.length - 1]; if (g && n.y - g.y <= 10) g.text += ` · ${n.text}`; else groups.push({ ...n }); }
    c.font = `600 11px ${this.theme.font}`; c.textAlign = 'right';
    const taken: number[] = [];
    for (const g of groups) {
      let y = g.y - 9;
      while (taken.some((t) => Math.abs(t - y) < 14)) y -= 14;
      if (y < s.top + 8) { y = g.y + 9; while (taken.some((t) => Math.abs(t - y) < 14)) y += 14; }
      taken.push(y);
      let text = g.text;
      const max = W - 24;
      if (c.measureText(text).width > max) { while (text.length > 4 && c.measureText(`${text}…`).width > max) text = text.slice(0, -1); text += '…'; }
      const w = c.measureText(text).width + 10;
      c.fillStyle = this.theme.background; c.globalAlpha = 0.85; c.fillRect(W - 8 - w, y - 7, w, 14); c.globalAlpha = 1;
      c.fillStyle = g.color; c.fillText(text, W - 13, y);
    }
    c.font = `11px ${this.theme.font}`; c.textAlign = 'left';
  }

  private candleOf(time: number): number { return this.bars.holding(time, this.interval); }

  private paintMarkers(c: CanvasRenderingContext2D, L: Laid, i0: number, i1: number) {
    const s = L.scale, stack = new Map<string, number>();
    c.font = `600 11px ${this.theme.font}`; c.textAlign = 'center';
    for (const m of L.pane.markers ?? []) {
      const i = this.candleOf(m.time);
      if (i < i0 - 1 || i > i1 + 1 || i < 0) continue;
      const above = m.place === 'above', key = `${i}${m.place}`, k = stack.get(key) ?? 0;
      stack.set(key, k + 1);
      const x = this.time.x(i), gap = 6 + k * 26, r = 4;
      const cy = above ? s.y(this.bars.high[i]) - gap - r : s.y(this.bars.low[i]) + gap + r;
      c.fillStyle = m.color; c.beginPath();
      if (m.shape === 'circle') c.arc(x, cy, r, 0, Math.PI * 2);
      else if (m.shape === 'arrowUp') { c.moveTo(x, cy - r - 1); c.lineTo(x + r + 1, cy + r); c.lineTo(x - r - 1, cy + r); c.closePath(); }
      else { c.moveTo(x, cy + r + 1); c.lineTo(x + r + 1, cy - r); c.lineTo(x - r - 1, cy - r); c.closePath(); }
      c.fill();
      const ty = above ? cy - r - 9 : cy + r + 9;
      if (m.text) c.fillText(m.text, x, ty);
      if (m.id) this.spots.push({ kind: 'marker', id: m.id, x: x - 12, y: Math.min(cy, ty) - 8, w: 24, h: Math.abs(ty - cy) + 16 });
    }
    c.textAlign = 'left'; c.font = `11px ${this.theme.font}`;
  }

  /** Each series' last value and its colour, for the tags on the price scale. */
  private lastValues(L: Laid): { series: CandleSeries | LineSeries; price: number; color: string }[] {
    const n = this.bars.length, T = this.theme, out: { series: CandleSeries | LineSeries; price: number; color: string }[] = [];
    if (!n) return out;
    for (const series of L.pane.series) {
      if (series.type === 'candles') { const price = this.bars.close[n - 1]; out.push({ series, price, color: price >= this.bars.open[n - 1] ? T.up : T.down }); continue; }
      if (series.type !== 'line') continue;
      let i = n - 1;
      while (i >= 0 && !Number.isFinite(series.values[i])) i--;
      if (i >= 0) out.push({ series, price: series.values[i], color: series.colors ? series.colors[i] : series.color });
    }
    return out;
  }

  private paintLastLine(c: CanvasRenderingContext2D, L: Laid) {
    for (const v of this.lastValues(L)) {
      if (v.series.type !== 'candles' || !v.series.lastLine) continue;
      const y = this.line(L.scale.y(v.price));
      c.strokeStyle = v.color; c.lineWidth = 1; c.setLineDash([2, 3]);
      c.beginPath(); c.moveTo(0, y); c.lineTo(this.time.width, y); c.stroke(); c.setLineDash([]);
    }
  }

  private paintAxis(c: CanvasRenderingContext2D, L: Laid) {
    const T = this.theme, W = this.time.width, s = L.scale;
    // Tags: every level in view, every level that does not keep while out of view (at the edge, with an
    // arrow), then the series' last values on top.
    const tags: { y: number; text: string; color: string; textColor: string; edge?: string }[] = [];
    for (const l of L.pane.levels ?? []) {
      const y = s.y(l.price), out = y < s.top || y > s.top + s.height;
      if (out && l.keep !== false) continue;
      const at = clamp(y, s.top + EDGE_TAG, s.top + s.height - EDGE_TAG);
      tags.push({ y: at, text: out ? `${y < s.top ? '▲' : '▼'} ${L.fmt(l.price)}` : L.fmt(l.price), color: l.color, textColor: l.textColor ?? T.background, edge: out ? l.id : undefined });
    }
    for (const v of this.lastValues(L)) if (v.series.lastTag) tags.push({ y: clamp(s.y(v.price), s.top + EDGE_TAG, s.top + s.height - EDGE_TAG), text: L.fmt(v.price), color: v.color, textColor: T.background });
    c.save(); c.beginPath(); c.rect(W, s.top, AXIS_W, s.height); c.clip();
    c.fillStyle = T.text; c.textAlign = 'left'; c.font = `11px ${T.font}`;
    // A price label that a tag would cover is left out.
    for (const v of s.ticks()) {
      const y = s.y(v);
      if (y > s.top + 8 && y < s.top + s.height - 6 && !tags.some((t) => Math.abs(t.y - y) < 14)) c.fillText(L.fmt(v), W + 7, y);
    }
    // Tags close in price are stacked, so none hides another; the last values, drawn last, stay on top.
    const order = [...tags].sort((p, q) => p.y - q.y);
    for (let k = 1; k < order.length; k++) order[k].y = Math.max(order[k].y, order[k - 1].y + 2 * EDGE_TAG);
    const over = order.length ? order[order.length - 1].y - (s.top + s.height - EDGE_TAG) : 0;
    if (over > 0) for (const t of order) t.y = Math.max(s.top + EDGE_TAG, t.y - over);
    for (const t of tags) {
      c.fillStyle = t.color; c.beginPath(); c.roundRect(W + 1, t.y - EDGE_TAG, AXIS_W - 2, 2 * EDGE_TAG, 3); c.fill();
      // A long tag (an edge tag's arrow and price) gets a smaller font rather than being cut off.
      const room = AXIS_W - 10, size = c.measureText(t.text).width > room ? 9 : 11;
      c.font = `${size}px ${T.font}`;
      c.fillStyle = t.textColor; c.fillText(t.text, W + 6, t.y + 0.5, room);
      c.font = `11px ${T.font}`;
      if (t.edge) this.spots.push({ kind: 'level', id: t.edge, x: W, y: t.y - EDGE_TAG, w: AXIS_W, h: 2 * EDGE_TAG });
    }
    c.restore();
  }

  private paintOverlay() {
    const c = this.ctx(this.overlay), T = this.theme, W = this.time.width, n = this.bars.length;
    c.clearRect(0, 0, this.w, this.h);
    this.paintRange(c);
    let px: number | null = null, py: number | null = null, follow = false;
    if (this.pointer && this.pointer.x < W && this.pointer.y < this.plotH) ({ x: px, y: py } = this.pointer);
    else if (this.keyIndex !== null) px = this.time.x(this.keyIndex);
    else if (this.external !== null && n) {
      // Another chart's minute: on the candle holding it, at its close, in the first pane.
      const k = this.candleOf(this.external);
      if (k >= 0 && this.laid.length) { px = this.time.x(k); py = this.laid[0].scale.y(this.bars.close[k]); follow = true; }
    }
    this.tellHover(this.pointer ? this.hoverAt(this.pointer) : null);
    if (px === null || !n) { this.tellCross(null); return; }
    const i = clamp(Math.round(this.time.index(px)), 0, n - 1), x = this.line(this.time.x(i));
    c.strokeStyle = T.crosshair; c.lineWidth = 1; c.setLineDash([4, 4]);
    c.beginPath(); c.moveTo(x, 0); c.lineTo(x, this.plotH);
    const L = py === null ? null : this.laid.find((q) => py >= q.scale.top && py < q.scale.top + q.scale.height);
    if (L && py !== null) { const y = this.line(py); c.moveTo(0, y); c.lineTo(W, y); }
    c.stroke(); c.setLineDash([]);
    c.font = `11px ${T.font}`; c.textBaseline = 'middle';
    if (L && py !== null) {
      c.fillStyle = T.crosshairLabel; c.beginPath(); c.roundRect(W + 1, py - 9, AXIS_W - 2, 18, 3); c.fill();
      c.fillStyle = T.crosshairText; c.textAlign = 'left'; c.fillText(L.fmt(L.scale.value(py)), W + 6, py + 0.5);
    }
    const label = this.fmtFull.format(new Date(this.bars.time[i] * 1000));
    const lw = c.measureText(label).width + 14, lx = clamp(x - lw / 2, 0, Math.max(0, W - lw));
    c.fillStyle = T.crosshairLabel; c.beginPath(); c.roundRect(lx, this.plotH + 2, lw, TIME_H - 4, 3); c.fill();
    c.fillStyle = T.crosshairText; c.textAlign = 'center'; c.fillText(label, lx + lw / 2, this.plotH + TIME_H / 2);
    this.tellCross(follow ? null : i);
  }

  /** The stretch being dragged, or the one last picked, shaded across the plot from candle edge to candle edge. */
  private paintRange(c: CanvasRenderingContext2D) {
    const d = this.drag, n = this.bars.length;
    let a: number, b: number;
    if (d?.kind === 'range') [a, b] = [Math.min(d.i0, d.i1), Math.max(d.i0, d.i1)];
    else if (this.range && n) [a, b] = [this.candleOf(this.range.from), this.candleOf(this.range.to)];
    else return;
    if (a < 0 || b < 0) return;
    const half = this.time.spacing / 2, x0 = Math.max(0, this.time.x(a) - half), x1 = Math.min(this.time.width, this.time.x(b) + half);
    if (x1 <= x0) return;
    c.save();
    if (this.theme.selection) c.fillStyle = this.theme.selection; else { c.fillStyle = this.theme.crosshair; c.globalAlpha = 0.14; }
    c.fillRect(x0, 0, x1 - x0, this.plotH);
    c.restore();
  }

  /** A marker on the candle under the pointer first, else a level within LEVEL_HIT pixels or its edge tag. */
  private hoverAt(p: { x: number; y: number }): Hover | null {
    const W = this.time.width;
    for (const sp of this.spots) if (sp.kind !== 'marker' && p.x >= sp.x && p.x <= sp.x + sp.w && p.y >= sp.y && p.y <= sp.y + sp.h) return { kind: sp.kind, id: sp.id, x: p.x, y: p.y };
    if (p.x >= W || p.y >= this.plotH || !this.bars.length) return null;
    const L = this.paneAt(p.y);
    if (!L) return null;
    const i = clamp(Math.round(this.time.index(p.x)), 0, this.bars.length - 1);
    const m = (L.pane.markers ?? []).find((q) => q.id && this.candleOf(q.time) === i);
    if (m) return { kind: 'marker', id: m.id!, x: p.x, y: p.y };
    let best: Level | null = null, gap = LEVEL_HIT + 0.01;
    for (const l of L.pane.levels ?? []) {
      const d = Math.abs(L.scale.y(l.price) - p.y);
      if (l.id && d < gap) { best = l; gap = d; }
    }
    return best ? { kind: 'level', id: best.id!, x: p.x, y: p.y } : null;
  }

  private tellHover(h: Hover | null) {
    const key = h ? `${h.kind}:${h.id}:${Math.round(h.x)}:${Math.round(h.y)}` : null;
    if (key === this.hoverShown) return;
    this.hoverShown = key;
    this.onHover?.(h);
  }

  private tellCross(i: number | null) {
    if (i === this.crossShown) return;
    this.crossShown = i;
    this.onCrosshair?.(i);
  }

  // ---- interaction

  private pos(e: { clientX: number; clientY: number }) { const r = this.overlay.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  private paneAt(y: number) { return this.laid.find((L) => y >= L.scale.top && y < L.scale.top + L.scale.height) ?? null; }
  private dividerAt(y: number) { return this.laid.findIndex((L, k) => k > 0 && Math.abs(y - L.scale.top) <= DIVIDER_HIT); }

  private down(e: PointerEvent) {
    this.overlay.focus({ preventScroll: true });
    const p = this.pos(e);
    this.overlay.setPointerCapture(e.pointerId);
    this.pointers.set(e.pointerId, p);
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      clearTimeout(this.press);
      this.drag = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), spacing: this.time.spacing, mid: (a.x + b.x) / 2 };
      return;
    }
    const k = this.dividerAt(p.y);
    if (k > 0) { this.drag = { kind: 'divider', a: this.laid[k - 1], b: this.laid[k] }; return; }
    if (p.x >= this.time.width && p.y < this.plotH) { const L = this.paneAt(p.y)!; this.drag = { kind: 'yscale', y: p.y, laid: L, from: { min: L.scale.min, max: L.scale.max } }; return; }
    if (p.y >= this.plotH) { this.drag = { kind: 'xscale', x: p.x, spacing: this.time.spacing }; return; }
    if (this.asking && this.bars.length) {
      const i = clamp(Math.round(this.time.index(p.x)), 0, this.bars.length - 1);
      this.drag = { kind: 'range', i0: i, i1: i }; this.range = null; this.pointer = p; this.paint(false);
      return;
    }
    const touch = e.pointerType === 'touch';
    this.drag = { kind: 'pan', x: p.x, y: p.y, moved: false, touch };
    // On touch a finger pans; holding it still first shows the crosshair instead.
    if (touch) this.press = window.setTimeout(() => { if (this.drag?.kind === 'pan' && !this.drag.moved) { this.drag = { kind: 'cross' }; this.pointer = p; this.paint(false); } }, LONG_PRESS_MS);
  }

  private move(e: PointerEvent) {
    const p = this.pos(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    const d = this.drag;
    if (!d) {
      this.pointer = p; this.keyIndex = null;
      this.overlay.style.cursor = this.dividerAt(p.y) > 0 ? 'row-resize' : p.x >= this.time.width && p.y < this.plotH ? 'ns-resize' : p.y >= this.plotH ? 'ew-resize' : this.asking ? 'col-resize' : 'crosshair';
      this.paint(false);
      return;
    }
    switch (d.kind) {
      case 'pinch': {
        const [a, b] = [...this.pointers.values()];
        if (!b) return;
        const want = clamp(d.spacing * (Math.hypot(a.x - b.x, a.y - b.y) / d.dist), TimeScale.MIN_SPACING, TimeScale.MAX_SPACING);
        this.time.zoomAt(d.mid, want / this.time.spacing); this.paint(true); return;
      }
      case 'pan': {
        if (!d.moved && Math.abs(p.x - d.x) + Math.abs(p.y - d.y) > 4) { d.moved = true; clearTimeout(this.press); }
        if (!d.moved) return;
        this.time.pan(p.x - d.x); d.x = p.x;
        this.pointer = d.touch ? null : p;
        this.paint(true); return;
      }
      case 'cross': this.pointer = p; this.paint(false); return;
      case 'range': d.i1 = clamp(Math.round(this.time.index(p.x)), 0, this.bars.length - 1); this.pointer = p; this.paint(false); return;
      case 'xscale': {
        const want = clamp(d.spacing * Math.exp((p.x - d.x) * 0.006), TimeScale.MIN_SPACING, TimeScale.MAX_SPACING);
        this.time.zoomAt(this.time.width, want / this.time.spacing); this.paint(true); return;
      }
      case 'yscale': d.laid.scale.zoom(d.from, Math.exp((p.y - d.y) * 0.006)); this.paint(true); return;
      case 'divider': {
        const a = d.a.scale, b = d.b.scale, both = a.height + b.height, ah = clamp(p.y - a.top, MIN_PANE, both - MIN_PANE);
        const wa = this.weightOf(d.a.id), wb = this.weightOf(d.b.id);
        this.weights.set(d.a.id, ((wa + wb) * ah) / both); this.weights.set(d.b.id, ((wa + wb) * (both - ah)) / both);
        this.paint(true);
      }
    }
  }

  private weightOf(id: string) { const p = this.panes.find((x) => x.id === id)!; return this.weights.get(id) ?? p.weight ?? (p === this.panes[0] ? 3 : 1); }

  private up(e: PointerEvent) {
    const d = this.drag;
    this.pointers.delete(e.pointerId);
    clearTimeout(this.press);
    if (this.pointers.size) return;
    this.drag = null;
    if (d?.kind === 'cross') { this.pointer = null; this.paint(false); }
    else if (d?.kind === 'range') {
      const [a, b] = [Math.min(d.i0, d.i1), Math.max(d.i0, d.i1)];
      this.range = { from: this.bars.time[a], to: this.bars.time[b] };
      if (e.pointerType !== 'mouse') this.pointer = null;
      this.paint(false);
      this.onRange?.(this.range.from, this.range.to);
    }
    else if (d?.kind === 'pan' && !d.moved) {
      const p = this.pos(e);
      this.onSelect?.(this.hoverAt(p));
      // A tap on touch also shows the crosshair where it landed.
      if (d.touch) { this.pointer = p; this.paint(false); }
    }
  }

  private wheel(e: WheelEvent) {
    e.preventDefault();
    const p = this.pos(e);
    if (e.ctrlKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.time.zoomAt(Math.min(p.x, this.time.width), Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0018)));
    else this.time.pan(-e.deltaX);
    this.paint(true);
  }

  private dbl(e: MouseEvent) {
    const p = this.pos(e);
    if (p.x >= this.time.width && p.y < this.plotH) { const L = this.paneAt(p.y); if (L) L.scale.manual = null; this.paint(true); }
    else if (p.y >= this.plotH) { this.time.fit(); this.paint(true); }
  }

  private key(e: KeyboardEvent) {
    const n = this.bars.length;
    if (!n) return;
    if (e.key === '+' || e.key === '=') { this.time.zoomAt(this.time.width * 0.8, 1.2); this.paint(true); return; }
    if (e.key === '-') { this.time.zoomAt(this.time.width * 0.8, 1 / 1.2); this.paint(true); return; }
    if (e.key === 'Escape') { this.keyIndex = null; this.paint(false); return; }
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const dir = e.key === 'ArrowLeft' ? -1 : 1;
    if (e.shiftKey) { this.time.pan(-dir * 5 * this.time.spacing); this.paint(true); return; }
    // The keyboard's crosshair steps candle by candle; onCrosshair tells the caller where it is.
    this.pointer = null;
    this.keyIndex = clamp((this.keyIndex ?? n - 1) + dir, 0, n - 1);
    const x = this.time.x(this.keyIndex);
    if (x < 0 || x > this.time.width) { this.time.centre(this.keyIndex); this.paint(true); } else this.paint(false);
  }
}
