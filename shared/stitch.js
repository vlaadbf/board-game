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

export const figure = (name, opts) => stitch(FIGURES[name], opts);

// Rolurile pot avea figura lor într-o poveste; altfel, cea comună.
export const roleFigure = (role, story, opts) => figure(FIGURES[`${role}-${story}`] ? `${role}-${story}` : role, opts);

export function word(text, opts) {
  const rows = Array.from({ length: 7 }, (_, i) =>
    [...text].map((ch) => LETTERS[ch][i].replaceAll('1', 'r').replaceAll('0', '.')).join('.'));
  return stitch(rows, { ...opts, label: opts?.label ?? text });
}

// Bandă care se repetă pe toată lățimea ecranului.
const BAND = ['r.......', 'rr.....r', '.rr...rr', '..rr.rr.', 'b..rrr..', '..rr.rr.', '.rr...rr', 'rr.....r', 'r.......'];
let bandNo = 0;
export function band() {
  const id = `band${bandNo++ % 50}`;
  const p = (ch) => BAND.map((r, y) => [...r].map((c, x) => (c === ch ? cross(x, y) : '')).join('')).join('');
  return `<svg class="stitch band" aria-hidden="true" width="100%" height="45"><defs><pattern id="${id}" width="32" height="36" patternUnits="userSpaceOnUse" patternTransform="scale(1.25)"><path d="${p('r')}" stroke="var(--thread-a)"/><path d="${p('b')}" stroke="var(--thread-b)"/></pattern></defs><rect width="100%" height="45" fill="url(#${id})"/></svg>`;
}
