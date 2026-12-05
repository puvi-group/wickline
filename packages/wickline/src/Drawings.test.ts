import { describe, expect, it } from 'vitest';
import { fibPrices, handleAt, noteBox, onDrawing, rayEnd, toSegment, type Drawing } from './Drawings.ts';

const two = (kind: Drawing['kind']): Drawing => ({ kind, points: [{ time: 0, price: 100 }, { time: 60, price: 200 }] });

describe('drawings', () => {
  it('puts the retracement levels between the two points, 0 at the second', () => {
    expect(fibPrices(two('fib')).map((p) => Math.round(p * 10) / 10)).toEqual([200, 176.4, 161.8, 150, 138.2, 121.4, 100]);
  });

  it('carries a ray on to the plot edge in its own direction', () => {
    expect(rayEnd({ x: 100, y: 100 }, { x: 200, y: 50 }, 500)).toEqual({ x: 500, y: -100 });
    expect(rayEnd({ x: 300, y: 100 }, { x: 200, y: 100 }, 500)).toEqual({ x: 0, y: 100 });
    // A ray whose second point is already past the edge keeps that point.
    expect(rayEnd({ x: 100, y: 0 }, { x: 600, y: 0 }, 500)).toEqual({ x: 600, y: 0 });
  });

  it('measures the distance to a segment, ends included', () => {
    expect(toSegment({ x: 50, y: 10 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(10);
    expect(toSegment({ x: 130, y: 40 }, { x: 0, y: 0 }, { x: 100, y: 0 })).toBe(50);
  });

  it('hits a line within a few pixels, and a rectangle anywhere inside', () => {
    const P = [{ x: 0, y: 0 }, { x: 100, y: 100 }];
    expect(onDrawing(two('trend'), P, { x: 52, y: 48 }, 500)).toBe(true);
    expect(onDrawing(two('trend'), P, { x: 80, y: 20 }, 500)).toBe(false);
    expect(onDrawing(two('ray'), P, { x: 300, y: 302 }, 500)).toBe(true);
    expect(onDrawing(two('rect'), P, { x: 80, y: 20 }, 500)).toBe(true);
    expect(onDrawing({ kind: 'hline', points: [{ time: 0, price: 1 }] }, [{ x: 10, y: 40 }], { x: 400, y: 43 }, 500)).toBe(true);
    expect(onDrawing(two('fib'), P, { x: 300, y: 61 }, 500, 5, [0, 23.6, 38.2, 50, 61.8, 78.6, 100])).toBe(true);
  });

  it('puts a note left of its point near the right edge, so its words stay on the plot', () => {
    expect(noteBox({ x: 100, y: 50 }, 80, 500)).toMatchObject({ x: 104, left: false });
    expect(noteBox({ x: 460, y: 50 }, 80, 500)).toMatchObject({ x: 376, left: true });
  });

  it('finds the handle under the pointer', () => {
    expect(handleAt([{ x: 0, y: 0 }, { x: 100, y: 100 }], { x: 103, y: 98 })).toBe(1);
    expect(handleAt([{ x: 0, y: 0 }, { x: 100, y: 100 }], { x: 50, y: 50 })).toBe(-1);
  });
});
