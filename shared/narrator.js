// Povestitorul: redă înregistrarea dacă există, altfel vocea românească a
// telefonului. Dacă nu e niciuna, textul rămâne pe ecran.

const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const audio = new Audio();
audio.preload = 'auto';
let clips = new Set();
let token = 0;

let folder;
let ready;

// `dir` e folderul cu înregistrări al jocului.
export function useVoice(dir) {
  folder = dir;
  ready = fetch(new URL('manifest.json', dir))
    .then((r) => (r.ok ? r.json() : []))
    .then((list) => { clips = new Set(list); })
    .catch(() => {});
}

// Telefoanele dau voie sunetului doar după o atingere, deci se cheamă din click.
export function unlock() {
  audio.src = SILENCE;
  audio.play().catch(() => {});
  if (globalThis.speechSynthesis) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
}

const romanianVoice = () => speechSynthesis.getVoices().find((v) => /^ro\b/i.test(v.lang.replace('_', '-')));
globalThis.speechSynthesis?.getVoices(); // unele browsere încarcă vocile abia la prima cerere

export function stop() {
  token++;
  audio.pause();
  globalThis.speechSynthesis?.cancel();
}

// Întoarce 'played', 'blocked' (trebuie o atingere) sau 'silent' (nu există voce).
export async function say(clip, text) {
  stop();
  const mine = token;
  await ready;
  if (mine !== token) return 'played';
  if (clips.has(clip)) {
    audio.src = new URL(`${clip}.mp3`, folder).href;
    try { await audio.play(); return 'played'; } catch (e) {
      if (e.name === 'NotAllowedError') return 'blocked';
      if (e.name === 'AbortError') return 'played';
    }
  }
  if (!globalThis.speechSynthesis) return 'silent';
  const voice = romanianVoice();
  if (!voice) return 'silent';
  // propoziție cu propoziție: Chrome taie replicile lungi citite dintr-o bucată
  for (const part of text.match(/[^.?!:]+[.?!:]*/g)) {
    const u = new SpeechSynthesisUtterance(part.trim());
    Object.assign(u, { voice, lang: 'ro-RO', rate: 0.88, pitch: 0.8 });
    speechSynthesis.speak(u);
  }
  return 'played';
}
