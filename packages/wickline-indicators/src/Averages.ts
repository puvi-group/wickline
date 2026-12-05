import { nans, stepper, type Stream } from './Stream.ts';

/**
 * Moving averages, Bollinger Bands and MACD, as their authors published them:
 * - SMA: the mean of the last n values.
 * - EMA: seeded with the SMA of its first n values, then alpha = 2 / (n + 1). It skips NaN, so it can
 *   run over another indicator's output (MACD's signal line runs over the MACD line).
 * - Bollinger Bands: the SMA, and k population standard deviations either side (John Bollinger).
 * - MACD: EMA(fast) − EMA(slow), its signal the EMA of that, the histogram their difference (Gerald Appel).
 * Each is a whole-history function (one value per input, NaN until there is enough) and a stream.
 */

export function sma(v: readonly number[], n: number): number[] {
  const out = nans(v.length);
  let sum = 0;
  for (let i = 0; i < v.length; i++) {
    sum += v[i];
    if (i >= n) sum -= v[i - n];
    if (i >= n - 1) out[i] = sum / n;
  }
  return out;
}

export function smaStream(n: number): Stream<number, number> {
  const buf = new Float64Array(n);
  let count = 0, sum = 0, slot = 0;
  const push = (x: number) => {
    slot = count % n;
    sum += x - (count >= n ? buf[slot] : 0);
    buf[slot] = x;
    count++;
    return count >= n ? sum / n : NaN;
  };
  return {
    push,
    update: (x) => { if (!count) return push(x); sum += x - buf[slot]; buf[slot] = x; return count >= n ? sum / n : NaN; },
  };
}

export function ema(v: readonly number[], n: number): number[] {
  const out = nans(v.length), a = 2 / (n + 1);
  let k = 0, e = 0;
  for (let i = 0; i < v.length; i++) {
    if (Number.isNaN(v[i])) continue;
    k++;
    if (k < n) e += v[i];
    else if (k === n) { e = (e + v[i]) / n; out[i] = e; }
    else { e = v[i] * a + e * (1 - a); out[i] = e; }
  }
  return out;
}

type EmaState = { k: number; e: number };
const emaStep = (n: number) => {
  const a = 2 / (n + 1);
  return (s: EmaState, x: number): readonly [EmaState, number] => {
    if (Number.isNaN(x)) return [s, NaN];
    const k = s.k + 1;
    if (k < n) return [{ k, e: s.e + x }, NaN];
    const e = k === n ? (s.e + x) / n : x * a + s.e * (1 - a);
    return [{ k, e }, e];
  };
};
export const emaStream = (n: number): Stream<number, number> => stepper({ k: 0, e: 0 }, emaStep(n));

export type Bollinger = { middle: number; upper: number; lower: number };

export function bollinger(v: readonly number[], n = 20, k = 2): { middle: number[]; upper: number[]; lower: number[] } {
  const middle = sma(v, n), upper = nans(v.length), lower = nans(v.length);
  for (let i = n - 1; i < v.length; i++) {
    let sq = 0;
    for (let j = i - n + 1; j <= i; j++) sq += (v[j] - middle[i]) ** 2;
    const sd = Math.sqrt(sq / n);
    upper[i] = middle[i] + k * sd;
    lower[i] = middle[i] - k * sd;
  }
  return { middle, upper, lower };
}

/** Costs n steps per value (the deviation is taken over the window, not kept as a running sum, so it never drifts). */
export function bollingerStream(n = 20, k = 2): Stream<number, Bollinger> {
  const buf = new Float64Array(n), avg = smaStream(n);
  let count = 0, slot = 0;
  const bands = (m: number): Bollinger => {
    if (Number.isNaN(m)) return { middle: NaN, upper: NaN, lower: NaN };
    let sq = 0;
    for (let j = 0; j < n; j++) sq += (buf[j] - m) ** 2;
    const sd = Math.sqrt(sq / n);
    return { middle: m, upper: m + k * sd, lower: m - k * sd };
  };
  const push = (x: number) => { slot = count % n; buf[slot] = x; count++; return bands(avg.push(x)); };
  return { push, update: (x) => { if (!count) return push(x); buf[slot] = x; return bands(avg.update(x)); } };
}

export type Macd = { macd: number; signal: number; histogram: number };

export function macd(v: readonly number[], fast = 12, slow = 26, signal = 9): { macd: number[]; signal: number[]; histogram: number[] } {
  const f = ema(v, fast), s = ema(v, slow), line = v.map((_, i) => f[i] - s[i]), sig = ema(line, signal);
  return { macd: line, signal: sig, histogram: line.map((x, i) => x - sig[i]) };
}

export function macdStream(fast = 12, slow = 26, signal = 9): Stream<number, Macd> {
  const f = emaStep(fast), s = emaStep(slow), g = emaStep(signal);
  return stepper({ f: { k: 0, e: 0 }, s: { k: 0, e: 0 }, g: { k: 0, e: 0 } }, (st, x) => {
    const [fs, fv] = f(st.f, x), [ss, sv] = s(st.s, x), line = fv - sv, [gs, gv] = g(st.g, line);
    return [{ f: fs, s: ss, g: gs }, { macd: line, signal: gv, histogram: line - gv }] as const;
  });
}
