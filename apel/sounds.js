// Soneria și ultimele secunde. Sună telefonul celui căutat, nu al gazdei.
import { note } from '../shared/notes.js';

let timers = [];
const later = (fn, ms) => timers.push(setTimeout(fn, ms));

export function quiet() {
  timers.forEach(clearTimeout);
  timers = [];
}
export function ringing() {
  quiet();
  // clopoțelul unui telefon vechi: două note care se bat cap în cap
  for (let i = 0; i < 18; i++) note(i % 2 ? 1050 : 840, i * 0.055, 0.1, 0.32);
  timers.push(setTimeout(ringing, 2600));
}
export function countdown(left) {
  quiet();
  for (let s = 10; s > 0; s--) {
    if (left >= s * 1000) later(() => { note(120, 0, 0.16, 0.6); if (s < 4) note(960, 0, 0.06, 0.15); }, left - s * 1000);
  }
}
