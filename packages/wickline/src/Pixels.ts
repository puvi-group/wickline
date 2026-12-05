/**
 * Crisp lines on any screen. A canvas is sized in device pixels and drawn in CSS pixels; a line is
 * sharp only when it covers whole device pixels, so its centre goes on a device pixel's edge (an even
 * width in device pixels) or its middle (an odd width).
 */
export function crisp(v: number, lineWidth: number, dpr: number): number {
  return (Math.round(v * dpr) + (Math.round(lineWidth * dpr) % 2 ? 0.5 : 0)) / dpr;
}

/** A position on a device pixel's edge, for filled shapes. */
export function snap(v: number, dpr: number): number {
  return Math.round(v * dpr) / dpr;
}
