/**
 * A reader's own drawings on the candles: a level, a trend line, a ray, a rectangle, a Fibonacci
 * retracement and a note. Each point is a time (seconds) and a price, so a drawing stays put through
 * zoom, pan and a change of candle size. Here is the geometry, in pixels, that the chart draws and hit
 * tests with; the chart turns points into pixels.
 */

export type DrawingKind = 'hline' | 'trend' | 'ray' | 'rect' | 'fib' | 'text';
export type DrawPoint = { time: number; price: number };
/** `text` is a note's words. A level and a note have one point; the rest two. */
export type Drawing = { kind: DrawingKind; points: DrawPoint[]; text?: string };
export type XY = { x: number; y: number };

export const POINTS: Record<DrawingKind, 1 | 2> = { hline: 1, text: 1, trend: 2, ray: 2, rect: 2, fib: 2 };
/** The retracement's levels, from the second point (0) to the first (1). */
export const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

/** Each Fibonacci level's price: the move from the second point back towards the first. */
export const fibPrices = (d: Drawing): number[] => FIB.map((f) => d.points[1].price + (d.points[0].price - d.points[1].price) * f);

/** Where a ray from `a` through `b` leaves the plot, `width` wide: on past `b`, never short of it. */
export function rayEnd(a: XY, b: XY, width: number): XY {
  const dx = b.x - a.x, dy = b.y - a.y;
  if (dx === 0) return { x: b.x, y: b.y + Math.sign(dy) * 1e4 };
  const t = Math.max(1, dx > 0 ? (width - a.x) / dx : -a.x / dx);
  return { x: a.x + dx * t, y: a.y + dy * t };
}

/** The distance from `p` to the segment `a`–`b`. */
export function toSegment(p: XY, a: XY, b: XY): number {
  const dx = b.x - a.x, dy = b.y - a.y, len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** A note's box: left of its point when the words would run past the plot's right edge. */
export function noteBox(at: XY, textWidth: number, width: number): { x: number; y: number; w: number; h: number; left: boolean } {
  const left = at.x + 4 + textWidth > width - 4;
  return { x: left ? at.x - 4 - textWidth : at.x + 4, y: at.y - 9, w: textWidth, h: 18, left };
}

/**
 * Whether `p` is on a drawing whose points are `P` in pixels, within `near` pixels of a line. `fibYs` are a
 * retracement's levels in pixels; `textWidth` a note's words.
 */
export function onDrawing(d: Drawing, P: XY[], p: XY, width: number, near = 5, fibYs: number[] = [], textWidth = 0): boolean {
  switch (d.kind) {
    case 'hline': return Math.abs(p.y - P[0].y) <= near;
    case 'trend': return toSegment(p, P[0], P[1]) <= near;
    case 'ray': return toSegment(p, P[0], rayEnd(P[0], P[1], width)) <= near;
    case 'rect': {
      const x0 = Math.min(P[0].x, P[1].x), x1 = Math.max(P[0].x, P[1].x), y0 = Math.min(P[0].y, P[1].y), y1 = Math.max(P[0].y, P[1].y);
      return p.x >= x0 - near && p.x <= x1 + near && p.y >= y0 - near && p.y <= y1 + near;
    }
    case 'fib': return p.x >= Math.min(P[0].x, P[1].x) - near && fibYs.some((y) => Math.abs(p.y - y) <= near);
    case 'text': { const b = noteBox(P[0], textWidth, width); return p.x >= b.x - 2 && p.x <= b.x + b.w + 2 && p.y >= b.y && p.y <= b.y + b.h; }
  }
}

/** The point handle under `p` (its index), or -1. */
export const handleAt = (P: XY[], p: XY, r = 7): number => P.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) <= r);
