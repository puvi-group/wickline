/** A candle with its start in seconds since the epoch (UTC). */
export type Ohlc = { t: number; open: number; high: number; low: number; close: number };

/**
 * A streaming calculator: `push` a closed (or newly opened) candle's value and get the indicator for it;
 * `update` replaces the last pushed value, for the candle still forming, and gets the indicator again.
 * Both cost the same small, fixed amount whatever the history's length.
 */
export type Stream<I, O> = { push(x: I): O; update(x: I): O };

/**
 * A stream from a pure step over a small state: the state before the last push is kept, so `update`
 * steps from it again. An `update` before any `push` is a push.
 */
export function stepper<S, I, O>(init: S, step: (s: S, x: I) => readonly [S, O]): Stream<I, O> {
  let base = init, cur = init, any = false;
  const push = (x: I): O => { base = cur; any = true; const [s, o] = step(base, x); cur = s; return o; };
  return {
    push,
    update: (x) => { if (!any) return push(x); const [s, o] = step(base, x); cur = s; return o; },
  };
}

export const nans = (n: number): number[] => new Array<number>(n).fill(NaN);
