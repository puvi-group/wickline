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
