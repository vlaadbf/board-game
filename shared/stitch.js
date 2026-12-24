import { FIGURES, LETTERS } from './stitch-data.js';

const cross = (x, y) => `M${x * 4 + 0.6} ${y * 4 + 0.6}l2.8 2.8m0-2.8l-2.8 2.8`;

// Desenează un model ca SVG. Culorile vin din CSS (--thread-a, --thread-b),
// așa că aceeași figură merge și pe pânză albă, și pe pânză roșie.
export function stitch(rows, { px = 4, label = '', cls = '' } = {}) {
  const w = Math.max(...rows.map((r) => r.length));
  const paths = [['r', 'a'], ['b', 'b']].map(([ch, thread]) => {
    let d = '';
    rows.forEach((row, y) => [...row].forEach((c, x) => { if (c === ch) d += cross(x, y); }));
    return d && `<path d="${d}" stroke="var(--thread-${thread})"/>`;
  }).join('');
  const a11y = label ? `role="img" aria-label="${label}"` : 'aria-hidden="true"';
  return `<svg class="stitch ${cls}" ${a11y} width="${w * px}" height="${rows.length * px}" viewBox="0 0 ${w * 4} ${rows.length * 4}">${paths}</svg>`;
}

// un model lipsă lasă locul gol, nu tot ecranul
export const figure = (name, opts) => stitch(FIGURES[name] || [''], opts);

// Rolurile pot avea figura lor într-o poveste; altfel, cea comună.
export const roleFigure = (role, story, opts) => figure(FIGURES[`${role}-${story}`] ? `${role}-${story}` : role, opts);

export function word(text, opts) {
  const rows = Array.from({ length: 7 }, (_, i) =>
    [...text].map((ch) => LETTERS[ch][i].replaceAll('1', 'r').replaceAll('0', '.')).join('.'));
  return stitch(rows, { ...opts, label: opts?.label ?? text });
}

// Banda de sus și de jos. `fray` spune cât s-a destrămat: 0 întreagă, 1 aproape
// dusă. Aceeași valoare dă mereu același desen, ca ecranul să nu tremure.
const BAND = ['r.......', 'rr.....r', '.rr...rr', '..rr.rr.', 'b..rrr..', '..rr.rr.', '.rr...rr', 'rr.....r', 'r.......'];
const COLS = 96;
const noise = (n) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return v - Math.floor(v); };
export function band(fray = 0) {
  const holes = Array.from({ length: Math.round(2 + fray * 9) }, (_, i) =>
    ({ x: noise(i + 1) * COLS, y: noise(i + 41) * 9, r: 2 + noise(i + 81) * (2 + fray * 9) }));
  const d = { r: '', b: '' };
  const rows = BAND.map((r) => r.repeat(COLS / r.length));
  rows.forEach((row, y) => [...row].forEach((c, x) => {
    const torn = holes.some((h) => Math.hypot(x - h.x, y - h.y) < h.r + noise(x * 9 + y) * 1.6 - 0.8);
    if (c !== '.' && !torn) d[c] += cross(x, y);
  }));
  // fire desprinse, atârnând din rupturi
  const loose = holes.map((h, i) => {
    const x = Math.round(h.x * 4);
    const len = Math.round(16 + noise(i + 7) * (14 + fray * 50));
    const bend = Math.round(noise(i + 23) * 16 - 8);
    return `M${x} 26q${bend} ${Math.round(len / 2)} ${Math.round(bend / 3)} ${len}`;
  }).join('');
  return `<div class="band" aria-hidden="true"><svg class="stitch" width="480" height="45" viewBox="0 0 384 36"><path d="${d.r}" stroke="var(--thread-a)"/><path d="${d.b}" stroke="var(--thread-b)"/><path d="${loose}" stroke="var(--thread-a)" stroke-width="1"/></svg></div>`;
}
