// Sunete scurte, făcute pe loc. Pornesc doar după o atingere, deci
// wakeSounds() se cheamă din click.
import { isMuted } from './mute.js';

let ctx;

export function wakeSounds() {
  // altfel, pe iPhone nu se aude nimic cu telefonul pe silențios
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  ctx.resume();
}

export function note(frequency, after, length, level, type = 'triangle') {
  if (!ctx || isMuted()) return;
  const at = ctx.currentTime + after;
  const o = new OscillatorNode(ctx, { type, frequency });
  const g = new GainNode(ctx, { gain: 0 });
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(level, at + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, at + length);
  o.connect(g).connect(ctx.destination);
  o.start(at);
  o.stop(at + length);
}
