# wickline

A candle chart for the browser, written from scratch on Canvas 2D, and the indicators to go with it.

- **`wickline`**: candles, lines, shaded bands and histograms in stacked panes, price levels, shaded bands, markers, callouts,
  zones, links and an event strip; pan, zoom, pinch, scale drags and a crosshair (mouse, touch and
  arrow keys); crisp at any pixel ratio. No dependencies.
- **`wickline-indicators`**: SMA, EMA, Bollinger Bands, MACD, ATR, RSI, Supertrend, VWAP, the previous
  session's levels and the opening range. Each is a pure function over a whole history and a streaming
  calculator for live candles. No dependencies, no DOM, so it runs in a browser, Node or a worker.

Free forever, under the MIT licence. If it helps you, a donation keeps it going:
[GitHub Sponsors](https://github.com/sponsors/puvi-group).

## Install

Both packages are on GitHub Packages. Its npm registry asks for a token even for a public package, so once:

1. Make a GitHub personal access token (classic) with the `read:packages` scope.
2. Point the `@puvi-group` scope at GitHub, in your project's or your home `.npmrc`:

   ```ini
   @puvi-group:registry=https://npm.pkg.github.com
   //npm.pkg.github.com/:_authToken=${GITHUB_TOKEN}
   ```

   with the token in the `GITHUB_TOKEN` environment variable, so it stays out of the file.

Then:

```sh
npm install @puvi-group/wickline @puvi-group/wickline-indicators
```

## A chart in a page

```html
<div id="chart" style="height: 480px"></div>
```

```js
import { Chart } from '@puvi-group/wickline';
import { ema, rsi } from '@puvi-group/wickline-indicators';

// A made-up session of one-minute candles from 09:15 India time (03:45 UTC).
const start = Date.UTC(2026, 11, 4, 3, 45) / 1000;
const bars = [];
let price = 25000;
for (let i = 0; i < 375; i++) {
  const open = price, close = open + Math.sin(i / 9) * 7 + Math.cos(i / 4) * 5 + 0.4;
  bars.push({ time: start + i * 60, open, high: Math.max(open, close) + 4, low: Math.min(open, close) - 4, close });
  price = close;
}
const closes = bars.map((b) => b.close);

const chart = new Chart(document.getElementById('chart'), {
  timeZone: 'Asia/Kolkata',
  theme: {
    background: '#ffffff', grid: '#eef0f3', border: '#d9dde3', text: '#5b6170', up: '#1a7f4b', down: '#c4352b',
    crosshair: '#8a90a0', crosshairLabel: '#2b2f38', crosshairText: '#ffffff', font: '12px ui-monospace, monospace',
  },
});
chart.setData(bars);
chart.setPanes([
  {
    id: 'price',
    series: [{ type: 'candles', lastTag: true }, { type: 'line', values: ema(closes, 21), color: '#3b6fd8' }],
    levels: [{ price: 25000, label: 'Open', color: '#8a90a0', dashed: true }],
  },
  {
    id: 'rsi', range: [0, 100],
    series: [{ type: 'line', values: rsi(closes, 14), color: '#7a4fc4' }],
    levels: [{ price: 70, color: '#c4352b', dashed: true }, { price: 30, color: '#1a7f4b', dashed: true }],
  },
]);
```

That is `examples/basic/` in this repository: run `npm install && npm run build`, serve the
repository's folder (for example `npx serve .`) and open `/examples/basic/`.

Candle times are seconds since 1970 (UTC). `timeZone` only changes the labels on the time scale.

## Live candles

```js
import { emaStream } from '@puvi-group/wickline-indicators';

const fast = emaStream(21);
const line = bars.map((b) => fast.push(b.close)); // the same numbers as ema(closes, 21)

// Each new price comes as the forming candle: the same `time` while it forms, a later one when the next opens.
function onCandle(bar) {
  const opened = bar.time !== bars[bars.length - 1].time;
  if (opened) bars.push(bar); else bars[bars.length - 1] = bar;
  line[bars.length - 1] = opened ? fast.push(bar.close) : fast.update(bar.close);
  chart.update(bar); // replaces the candle with that time, or adds it after the last
  chart.setPanes([{ id: 'price', series: [{ type: 'candles', lastTag: true }, { type: 'line', values: line, color: '#3b6fd8' }] }]);
}
```

`push` takes a candle that has just opened (or a whole one) and `update` replaces the last value
pushed, so a forming candle can change many times and the stream still ends where the whole history
would. Each step costs a small, fixed amount, however long the history.

## The chart

| Method | What it does |
| --- | --- |
| `new Chart(element, options)` | Draws into `element`, filling it and following its size. Options: `theme`, `timeZone`, `locale`, `interval` (seconds per candle), `label` (for screen readers), and the callbacks below |
| `setData(bars, interval?)` | All the candles, oldest first: `{ time, open, high, low, close }` |
| `update(bar)` | The forming candle (same `time` as the last: replaced) or the next one (a later `time`: added); cheaper than `setData` |
| `setPanes(panes)` | The panes, top to bottom (see below). One pane of candles until you set them |
| `setTheme(theme)` | Colours and the font, all plain strings |
| `setEvents(events)` | Dots in a strip under the time scale: `{ id, time, color }` |
| `showCrosshair(time)` | Puts the crosshair on a time, to link two charts; `null` hides it |
| `setAsking(on)` | While on, a drag across candles calls `onRange(from, to)` instead of panning |
| `showRange(from, to)` | Shades a stretch of candles; `null` clears it |
| `setTool(kind)` | The reader draws one drawing of that kind (`'hline'`, `'trend'`, `'ray'`, `'rect'`, `'fib'`, `'text'`), then `onToolDone` is called; `null` for none |
| `setDrawings(drawings)` | The reader's drawings, such as those saved last time: `{ kind, points: [{ time, price }], text? }` (one point for a level and a note, two for the rest) |
| `setMagnet(on)` | While on (the default), a point placed within 8 px of a candle's open, high, low or close snaps to it |
| `deleteSelected()` | Removes the drawing the reader picked, as the Delete key does |
| `reset()` | Fits every candle in view and puts the price scales back on autoscale |
| `destroy()` | Removes the canvases and stops listening |

Callbacks in the options: `onCrosshair(index)`, `onHover(hit)`, `onSelect(hit)` (a click or tap on
anything with an `id`), `onRange(from, to)`, and `onLayout(panes)`: each pane's `{ id, top, height, width }`
in CSS pixels whenever they change, to lay a legend or anything else over a pane.

Drawings: `onDrawings(drawings)` gets the whole list after the reader adds, moves, reshapes or deletes one
(save it, and give it back with `setDrawings` next time); `onToolDone()` when a tool has drawn its drawing or
Escape cancelled it; and `onNeedText(done)` when a note is placed: ask the reader for its words and call
`done(text)` (an empty text drops the note). A picked drawing shows handles that drag to reshape it, and
dragging its line moves it. Each point is a time and a price, so drawings stay put through zoom, pan and a
change of candle size. They are drawn in `theme.drawing`, or the text colour if it is not given.

A pane is `{ id, series, weight?, range?, format?, levels?, band?, markers?, callouts?, zones?, links? }`:

| Part | Shape |
| --- | --- |
| `series` | Drawn in order. `{ type: 'candles', lastTag?, lastLine? }`; `{ type: 'line', values, color, width?, dash?, colors?, lastTag? }`; `{ type: 'fill', upper, lower, color }`, the space between two lines shaded (Bollinger Bands); `{ type: 'hist', values, color, colors? }`, bars from zero (a MACD histogram). `values`, `upper` and `lower` have one number per candle (`NaN` for none) |
| `weight` | Its share of the height; the first pane 3, the others 1, until the reader drags a divider |
| `range` | Prices always kept in view, such as `[0, 100]` for RSI |
| `levels` | Prices across the pane, named and tagged on the scale: `{ price, color, label?, dashed?, keep?, id? }`. One that does not `keep` shows as an arrow on the scale's edge while out of view |
| `band` | A shaded range of prices: `{ low, high, color }` |
| `markers` | `{ time, color, place: 'above' \| 'below', shape: 'circle' \| 'arrowUp' \| 'arrowDown', text?, id? }` |
| `callouts` | A short note pinned to a candle at a price: `{ id, time, price, text, color, place, selected? }` |
| `zones` | A span of candles shaded: `{ from, to, color, low?, high? }` |
| `links` | A line between two moments: `{ from: { time, price }, to: { time, price }, color, dashed? }` |

## The indicators

Each has a whole-history function, returning one value per input (`NaN` until there is enough history),
and a stream with `push` and `update`.

| Indicator | Functions | Definition | Checked against |
| --- | --- | --- | --- |
| Simple moving average | `sma`, `smaStream` | The mean of the last n | TA-Lib's published values on IBM's 1999 closes |
| Exponential moving average | `ema`, `emaStream` | Seeded with the SMA of the first n, then α = 2 / (n + 1); skips `NaN`, so it can run over another indicator | TA-Lib's published values on IBM's 1999 closes |
| Bollinger Bands | `bollinger`, `bollingerStream` | SMA ± k population standard deviations (20, 2) | StockCharts ChartSchool's worked example |
| MACD | `macd`, `macdStream` | EMA 12 − EMA 26, signal EMA 9, histogram the difference | Built from the EMA above; see the note below |
| Average true range | `atr`, `atrStream` | Wilder's smoothing of the true range | StockCharts ChartSchool's worked example |
| Relative strength index | `rsi`, `rsiStream` | Wilder's (1978), with his smoothing | TA-Lib's published values on IBM's 1999 closes |
| Supertrend | `supertrend`, `supertrendStream` | ATR bands round the candle's midpoint that only tighten, flipping on a close through them (10, 3) | Hand-built cases (no published worked example exists) |
| VWAP | `vwap`, `vwapStream` | Σ(typical price × volume) / Σ volume since the session opened, the typical price (high + low + close) / 3, with the volume-weighted standard deviation for bands; takes `Ohlcv` candles, a missing volume adding nothing | A worked example computed by hand in the test (TA-Lib has no VWAP) |
| Previous session | `previousDay`, `previousDayStream` | The last session's high, low and close | Hand-built cases |
| Opening range | `openingRanges`, `openingRangeStream` | The high and low of the session's first minutes (15) | Hand-built cases |

Session levels take a `Session`, `{ offset, open }` in minutes (the zone's offset from UTC and the minute
the session opens); `NSE` (09:15 India time) is the default. `group(candles, n)` turns one-minute
candles into n-minute ones on the session's grid.

**MACD and its seed.** Every EMA here starts on its own first n values, as the definition reads. TA-Lib
starts MACD's 12-period EMA on the 26-period one's first candle instead, so its first values differ: on
its test series TA-Lib publishes −1.9738 where `macd` gives −2.1835, and the tests reproduce TA-Lib's
number that way. The difference fades as the seed washes out.

Every stream is tested against its whole-history function, pushed candle by candle and with each
candle updated while it forms. The worked examples are in `packages/wickline-indicators/src/fixtures`,
with where each comes from.

## Licence

MIT. Use it, change it and sell it; keep the licence text with the code. No attribution on the chart,
no logo.
