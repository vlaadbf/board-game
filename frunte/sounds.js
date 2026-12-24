// Semnalele scurte. Cine ghicește nu vede ecranul, deci trebuie să audă ce s-a
// înregistrat și cât mai e.
let ctx;

export function wakeSounds() {
  // altfel, pe iPhone nu se aude nimic cu telefonul pe silențios
  if (navigator.audioSession) navigator.audioSession.type = 'playback';
  ctx ??= new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  ctx.resume();
}

function note(frequency, after, length, level, type = 'triangle') {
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

const SOUNDS = {
  ok() { note(587, 0, 0.18, 0.4); note(880, 0.11, 0.4, 0.4); },
  pass() { note(220, 0, 0.16, 0.45); note(165, 0.12, 0.35, 0.45); },
  count() { note(330, 0, 0.22, 0.4); },
  go() { note(660, 0, 0.5, 0.45); },
  tick() { note(120, 0, 0.14, 0.6); note(980, 0, 0.05, 0.12); },
  end() { [147, 176, 294, 415, 590].forEach((f, i) => note(f, 0, 4 - i * 0.6, 0.4 / (i + 1), 'sine')); },
};
export const play = (name) => { if (ctx) SOUNDS[name](); };
