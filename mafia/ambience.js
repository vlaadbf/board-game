// Fundalul sonor, generat pe loc: vânt și un sunet grav noaptea, un clopot
// dimineața. Fără fișiere, deci pornește instant.
let ctx;
let bed;

function build() {
  ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)();
  bed = ctx.createGain();
  bed.gain.value = 0;
  bed.connect(ctx.destination);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const wind = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
  const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: 420, Q: 5 });
  const gust = new OscillatorNode(ctx, { frequency: 0.07 });
  const reach = new GainNode(ctx, { gain: 220 });
  gust.connect(reach).connect(band.frequency);
  wind.connect(band).connect(new GainNode(ctx, { gain: 0.5 })).connect(bed);

  // două note aproape egale, care „bat” una împotriva celeilalte
  const low = new GainNode(ctx, { gain: 0.35 });
  low.connect(bed);
  const drones = [82, 86.9, 123].map((frequency) => new OscillatorNode(ctx, { type: 'triangle', frequency }));
  drones.forEach((o) => o.connect(low));
  [wind, gust, ...drones].forEach((n) => n.start());
}

function bell() {
  [220, 277, 440, 607, 880].forEach((frequency, i) => {
    const o = new OscillatorNode(ctx, { frequency });
    const g = new GainNode(ctx, { gain: 0 });
    g.gain.setValueAtTime(0.16 / (i + 1), ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 5 - i * 0.7);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 5);
  });
}

const LEVEL = { intro: 0.16, roles: 0.1, night: 0.2, dawn: 0.07, vote: 0.08, verdict: 0.12, end: 0.1 };
let now = null;
export function ambience(phase) {
  if (phase === now) return;
  now = phase;
  if (!ctx) {
    if (!LEVEL[phase]) return;
    build();
  }
  ctx.resume();
  bed.gain.setTargetAtTime(LEVEL[phase] || 0, ctx.currentTime, 1.2);
  if (phase === 'dawn' || phase === 'verdict') bell();
}
