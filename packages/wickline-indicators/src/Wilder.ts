import { nans, stepper, type Ohlc, type Stream } from './Stream.ts';

/**
 * J. Welles Wilder's indicators (New Concepts in Technical Trading Systems, 1978), with his smoothing:
 * the first value is the mean of the first n, then avg = (prev × (n − 1) + current) / n.
 * - ATR: the smoothed true range; the first candle's true range is its high − low.
 * - RSI: 100 − 100 / (1 + average gain / average loss) over the changes from close to close.
 * - Supertrend (after Olivier Seban): ATR bands around the candle's midpoint that only tighten, the line
 *   flipping sides on a close through it. `dir` is 1 (up, the line under the price), −1 (down) or 0
 *   before there is an ATR.
 */

const trueRange = (b: Ohlc, prevClose: number | null) =>
  prevClose === null ? b.high - b.low : Math.max(b.high - b.low, Math.abs(b.high - prevClose), Math.abs(b.low - prevClose));

export function atr(b: readonly Ohlc[], n: number): number[] {
  const out = nans(b.length);
  if (b.length < n) return out;
  let a = 0;
  for (let i = 0; i < n; i++) a += trueRange(b[i], i ? b[i - 1].close : null);
  a /= n;
  out[n - 1] = a;
  for (let i = n; i < b.length; i++) { a = (a * (n - 1) + trueRange(b[i], b[i - 1].close)) / n; out[i] = a; }
  return out;
}

type AtrState = { k: number; prevClose: number | null; a: number };
const atrStep = (n: number) => (s: AtrState, b: Ohlc): readonly [AtrState, number] => {
  const k = s.k + 1, tr = trueRange(b, s.prevClose);
  if (k < n) return [{ k, prevClose: b.close, a: s.a + tr }, NaN];
  const a = k === n ? (s.a + tr) / n : (s.a * (n - 1) + tr) / n;
  return [{ k, prevClose: b.close, a }, a];
};
export const atrStream = (n: number): Stream<Ohlc, number> => stepper({ k: 0, prevClose: null, a: 0 }, atrStep(n));

export function rsi(v: readonly number[], n: number): number[] {
  const out = nans(v.length);
  if (v.length <= n) return out;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = v[i] - v[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  out[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < v.length; i++) {
    const d = v[i] - v[i - 1];
    g = (g * (n - 1) + Math.max(d, 0)) / n;
    l = (l * (n - 1) + Math.max(-d, 0)) / n;
    out[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  }
  return out;
}

type RsiState = { k: number; prev: number; g: number; l: number };
export const rsiStream = (n: number): Stream<number, number> => stepper<RsiState, number, number>({ k: 0, prev: NaN, g: 0, l: 0 }, (s, x) => {
  const k = s.k + 1;
  if (k === 1) return [{ k, prev: x, g: 0, l: 0 }, NaN];
  const d = x - s.prev, up = Math.max(d, 0), down = Math.max(-d, 0);
  if (k <= n) return [{ k, prev: x, g: s.g + up, l: s.l + down }, NaN];
  const g = k === n + 1 ? (s.g + up) / n : (s.g * (n - 1) + up) / n, l = k === n + 1 ? (s.l + down) / n : (s.l * (n - 1) + down) / n;
  return [{ k, prev: x, g, l }, l === 0 ? 100 : 100 - 100 / (1 + g / l)];
});

export type SupertrendPoint = { line: number; dir: -1 | 0 | 1 };

export function supertrend(b: readonly Ohlc[], n = 10, mult = 3): { line: number[]; dir: number[] } {
  const a = atr(b, n), line = nans(b.length), dir = new Array<number>(b.length).fill(0);
  let fu = NaN, fl = NaN, onUpper: boolean | null = null;
  for (let i = 0; i < b.length; i++) {
    if (Number.isNaN(a[i])) continue;
    const mid = (b[i].high + b[i].low) / 2, bu = mid + mult * a[i], bl = mid - mult * a[i];
    const pc = i > 0 ? b[i - 1].close : b[i].close;
    fu = Number.isNaN(fu) || bu < fu || pc > fu ? bu : fu;
    fl = Number.isNaN(fl) || bl > fl || pc < fl ? bl : fl;
    // The first candle with an ATR starts on the side its close is on.
    if (onUpper === null) onUpper = b[i].close < mid;
    else if (onUpper && b[i].close > fu) onUpper = false;
    else if (!onUpper && b[i].close < fl) onUpper = true;
    line[i] = onUpper ? fu : fl;
    dir[i] = onUpper ? -1 : 1;
  }
  return { line, dir };
}

type StState = { atr: AtrState; fu: number; fl: number; onUpper: boolean | null; prevClose: number | null };
export function supertrendStream(n = 10, mult = 3): Stream<Ohlc, SupertrendPoint> {
  const step = atrStep(n);
  return stepper<StState, Ohlc, SupertrendPoint>({ atr: { k: 0, prevClose: null, a: 0 }, fu: NaN, fl: NaN, onUpper: null, prevClose: null }, (s, b) => {
    const [as, a] = step(s.atr, b);
    if (Number.isNaN(a)) return [{ ...s, atr: as, prevClose: b.close }, { line: NaN, dir: 0 }];
    const mid = (b.high + b.low) / 2, bu = mid + mult * a, bl = mid - mult * a, pc = s.prevClose ?? b.close;
    const fu = Number.isNaN(s.fu) || bu < s.fu || pc > s.fu ? bu : s.fu;
    const fl = Number.isNaN(s.fl) || bl > s.fl || pc < s.fl ? bl : s.fl;
    const onUpper = s.onUpper === null ? b.close < mid : s.onUpper && b.close > fu ? false : !s.onUpper && b.close < fl ? true : s.onUpper;
    return [{ atr: as, fu, fl, onUpper, prevClose: b.close }, { line: onUpper ? fu : fl, dir: onUpper ? -1 : 1 }];
  });
}
