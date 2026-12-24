// Regulile, fără ecran: încotro e ținut telefonul, ce cuvinte ies și cât face runda.

// Direcția „în sus” față de telefon: x spre marginea dreaptă, y spre marginea de
// sus, z afară din ecran. Unghiurile brute sar când telefonul stă pe lat, asta nu.
const RAD = Math.PI / 180;
export function upOf(beta, gamma) {
  const b = beta * RAD;
  const c = gamma * RAD;
  return { x: -Math.cos(b) * Math.sin(c), y: Math.sin(b), z: Math.cos(b) * Math.cos(c) };
}

const LEANT = 0.62;    // cam 38 de grade față de vertical
const UPRIGHT = 0.38;  // cam 22 de grade
const HOLD_LEAN = 90;  // ms; o tresărire nu e un răspuns
const HOLD_READY = 700;

// Ecranul spre podea = corect, spre tavan = pas. După un răspuns, telefonul
// trebuie ridicat la loc înainte de următorul.
export class Tilt {
  constructor() { this.armed = false; this.since = {}; }

  held(name, on, now, ms) {
    if (!on) { delete this.since[name]; return false; }
    this.since[name] ??= now;
    return now - this.since[name] >= ms;
  }

  push({ x, z }, now) {
    const upright = Math.abs(z) < UPRIGHT;
    if (upright) this.armed = true;
    const ok = this.held('ok', z < -LEANT, now, HOLD_LEAN);
    const pass = this.held('pass', z > LEANT, now, HOLD_LEAN);
    const onForehead = this.held('ready', upright && Math.abs(x) > 0.75, now, HOLD_READY);
    let answer = null;
    if (this.armed && (ok || pass)) {
      this.armed = false;
      answer = ok ? 'ok' : 'pass';
    }
    return { answer, upright, onForehead };
  }
}

// Scoate un cuvânt care nu a mai fost. Când se termină categoria, o ia de la
// capăt, dar fără cuvintele din runda de acum (`keep`).
export function draw(words, seen, keep = [], random = Math.random) {
  let left = words.filter((w) => !seen.includes(w));
  if (!left.length) {
    seen.splice(0, seen.length, ...keep);
    left = words.filter((w) => !seen.includes(w));
  }
  if (!left.length) left = words;
  const word = left[Math.floor(random() * left.length)];
  seen.push(word);
  return word;
}

export const points = (results) => results.filter((r) => r.ok).length;
export const mood = (n) => (n === 0 ? 'none' : n < 6 ? 'few' : 'lots');

// 1 cuvânt, 5 cuvinte, 20 de cuvinte, 110 cuvinte
export function count(n, one, more) {
  if (n === 1) return `1 ${one}`;
  const tail = n % 100;
  return `${n} ${n && (tail === 0 || tail > 19) ? 'de ' : ''}${more}`;
}
