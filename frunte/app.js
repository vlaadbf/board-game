import { band, figure, word } from '../shared/stitch.js';
import { button, esc, stepper, taleText, toggle } from '../shared/html.js';
import { isMuted, muteText, setMuted } from '../shared/mute.js';
import { say, stop, unlock, useVoice } from '../shared/narrator.js';
import { wakeSounds } from '../shared/notes.js';
import { count, draw, mood, points, Tilt, upOf } from './engine.js';
import { LINES } from './lines.js';
import { play } from './sounds.js';
import { CATEGORIES } from './words.js';

const app = document.getElementById('app');
const KEY = 'frunte.state';
const MAX_PEOPLE = 16;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
// ce rămâne de la o rundă la alta și după ce închizi jocul
const state = {
  people: [{ name: '', score: 0 }, { name: '', score: 0 }],
  turn: 0, category: CATEGORIES[0].id, seconds: 60, tilt: true, voice: true, seen: {}, ...load(),
};
// de pe vremea când se juca pe echipe
if (state.teams) {
  state.people = state.teams.map((t) => ({ ...t, name: /^Echipa \d+$/.test(t.name) ? '' : t.name }));
  delete state.teams;
}
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* navigare privată */ } };

let phase = 'setup'; // setup, ready, count, play, end
let round = null;    // { left, endsAt, word, results, answer }
let byTilt = false;  // runda asta merge pe înclinare
let noSensor = false;
let tilt = null;
let side = 1;        // pe ce latură stă telefonul, când ecranul nu se rotește singur
let line = '';
let timers = [];
let wake = null;

const category = () => CATEGORIES.find((c) => c.id === state.category) || CATEGORIES[0];
const person = () => state.people[state.turn] || state.people[0];
const nameOf = (p) => p.name.trim() || `Jucătorul ${state.people.indexOf(p) + 1}`;
const words = (n) => count(n, 'cuvânt', 'cuvinte');
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
const quiet = () => { timers.forEach(clearTimeout); timers = []; };
const pickLine = (kind) => {
  const keys = Object.keys(LINES).filter((k) => k.replace(/\d+$/, '') === kind);
  return keys[Math.floor(Math.random() * keys.length)];
};
const speak = (key) => { if (state.voice && !isMuted()) say(key, LINES[key]); };

// --- ecrane

const frame = (inner) => `<div class="top"><span></span>${button('mute', muteText(), { cls: '' })}</div>${band(0.1)}<div class="sheet">${inner}</div>${band(0.1)}`;

function setup() {
  const scored = state.people.some((p) => p.score);
  return `${frame(`
    <div class="title">${word('PE FRUNTE', { px: 5.2 })}</div>
    <p class="tale">Ții telefonul la frunte. Ceilalți văd cuvântul și îl explică sau îl mimează, tu ghicești.</p>
    <div class="stack"><h2><span data-now>${esc(nameOf(person()))}</span>, alege o categorie</h2>
      <div class="cats">${CATEGORIES.map((c) => `<button class="cat" data-act="category" data-arg="${c.id}" data-key="category${c.id}" aria-pressed="${c.id === category().id}">
        ${figure(c.figure, { px: 2.6 })}<span><b>${c.name}</b><br>${words(c.words.length)}</span></button>`).join('')}</div></div>
    <div class="stack"><h2>Cine joacă</h2>
      <ul class="names people">${state.people.map((p, i) => `<li>
        <input type="text" maxlength="14" value="${esc(p.name)}" placeholder="${esc(nameOf(p))}" data-person="${i}" data-key="person${i}" aria-label="Numele ${i + 1}" autocomplete="off">
        <b class="score" aria-label="puncte">${p.score}</b>
        ${state.people.length > 1 ? `<button data-act="remove" data-arg="${i}" data-key="remove${i}" aria-label="Scoate ${esc(nameOf(p))}">Scoate</button>` : ''}</li>`).join('')}</ul>
      ${state.people.length < MAX_PEOPLE ? button('add', 'Adaugă pe cineva', { cls: 'second' }) : ''}
      ${scored ? button('clear', 'Șterge punctele', { cls: 'second' }) : ''}</div>
    <div><h2>Regulile</h2>
      ${stepper('seconds', 'Secunde pe rundă', state.seconds, 'Mai puține secunde', 'Mai multe secunde')}
      ${toggle('tilt', 'Răspunzi cu', state.tilt, 'Înclinare', 'Butoane')}
      ${toggle('voice', 'Povestitorul', state.voice, 'Pornit', 'Oprit')}
      <p class="quiet note">${state.tilt ? 'Ai ghicit: apleci ecranul spre podea. Pas: îl dai pe spate, spre tavan.' : 'Cineva de lângă tine apasă „Corect” sau „Pas”.'}</p></div>
    <a class="button quiet" href="../">Toate jocurile</a>`)}
    <div class="start">${button('start', `Începe:&nbsp;<span data-now>${esc(nameOf(person()))}</span>`)}</div>`;
}

function ready() {
  return frame(`${figure('forehead', { px: 8 })}
    <h1>${round.word ? 'Runda e pe pauză' : 'Telefonul la frunte'}</h1>
    ${byTilt ? '' : noSensor ? '<p role="status"><b>Telefonul nu ne lasă să simțim înclinarea, așa că jucați cu butoane.</b></p>' : ''}
    <div class="stack tale">${byTilt
    ? '<p>Ține-l pe lat, cu ecranul spre ceilalți. Runda pornește singură.</p><p><b>Ai ghicit:</b> apleacă ecranul spre podea.<br><b>Pas:</b> dă-l pe spate, spre tavan.</p>'
    : '<p>Ține-l cu ecranul spre ceilalți. Cineva de lângă tine apasă „Corect” sau „Pas”.</p>'}</div>
    <div class="push stack">${button('go', byTilt ? 'Pornește acum' : 'Pornește')}${button('quit', 'Renunță', { cls: 'second' })}</div>`);
}

const stage = (inner, cls = '') => `<div class="stage ${byTilt ? 'sideways' : ''} ${cls}" style="--turn:${side * 90}deg">${inner}</div>`;

function playing() {
  const { answer } = round;
  const shown = answer ? { ok: 'Corect', pass: 'Pas' }[answer] : round.word;
  return stage(`
    <div class="bar"><span data-clock role="timer"></span><span>${points(round.results)}</span></div>
    <div class="word" data-fit><span>${esc(shown)}</span></div>
    <div class="foot">${byTilt ? '' : `${button('pass', 'Pas', { cls: 'second', disabled: !!answer })}${button('ok', 'Corect', { disabled: !!answer })}`}
      <button class="halt" data-act="halt">Oprește</button></div>`, answer || '');
}

function end() {
  const n = points(round.results);
  const nextName = nameOf(state.people[(state.turn + 1) % state.people.length]);
  const ranked = [...state.people].sort((a, b) => b.score - a.score);
  return frame(`<h1>${n ? `${words(n)} ${n === 1 ? 'ghicit' : 'ghicite'}` : 'Niciun cuvânt ghicit'}</h1>
    ${taleText(LINES[line])}
    ${round.results.length ? `<div><h2>${esc(nameOf(person()))}</h2><p class="quiet">Dacă s-a notat greșit, atinge cuvântul.</p>
      <ul class="names results">${round.results.map((r, i) => `<li><button data-act="fix" data-arg="${i}" data-key="fix${i}" aria-pressed="${r.ok}"><span>${esc(r.word)}</span><span>${r.ok ? 'corect' : r.late ? 'fără timp' : 'pas'}</span></button></li>`).join('')}</ul></div>` : ''}
    ${state.people.length > 1 ? `<div><h2>Puncte</h2><ul class="names">${ranked.map((p) => `<li><span>${esc(nameOf(p))}</span><b class="score">${p.score}</b></li>`).join('')}</ul></div>` : ''}
    <div class="push stack">${button('next', state.people.length > 1 ? `Urmează: ${esc(nextName)}` : 'Încă o rundă')}</div>`);
}

function render() {
  const key = document.activeElement?.dataset?.key;
  const onStage = phase === 'count' || phase === 'play';
  document.body.classList.toggle('staged', onStage);
  if (phase === 'setup') app.innerHTML = setup();
  else if (phase === 'ready') app.innerHTML = ready();
  else if (phase === 'count') app.innerHTML = stage(`<div class="word" data-fit><span>${round.count}</span></div>`);
  else if (phase === 'play') app.innerHTML = playing();
  else app.innerHTML = end();
  if (key) app.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true });
  fit();
  tickClock();
}

// Cel mai mare corp de literă cu care încape cuvântul: se citește din cealaltă
// parte a camerei. Cuvintele nu se rup la mijloc.
function fit() {
  const box = app.querySelector('[data-fit]');
  if (!box) return;
  const text = box.firstElementChild;
  let low = 24;
  let high = 260;
  while (high - low > 2) {
    const size = (low + high) / 2;
    text.style.fontSize = `${size}px`;
    if (text.scrollWidth <= box.clientWidth && text.offsetHeight <= box.clientHeight) low = size;
    else high = size;
  }
  text.style.fontSize = `${low}px`;
}

function tickClock() {
  const el = app.querySelector('[data-clock]');
  if (el) el.textContent = Math.max(0, Math.ceil((round.endsAt - Date.now()) / 1000));
}

function go(to) {
  phase = to;
  render();
  if (phase !== 'play') scrollTo(0, 0);
}

// --- runda

async function askSensor() {
  if (!('DeviceOrientationEvent' in window)) return false;
  // iPhone întreabă, și doar imediat după o atingere
  if (DeviceOrientationEvent.requestPermission) {
    try { if (await DeviceOrientationEvent.requestPermission() !== 'granted') return false; } catch { return false; }
  }
  return new Promise((done) => {
    const heard = (e) => { if (e.beta != null) finish(true); };
    const finish = (ok) => { removeEventListener('deviceorientation', heard); clearTimeout(limit); done(ok); };
    const limit = setTimeout(finish, 1200, false);
    addEventListener('deviceorientation', heard);
  });
}

function onTilt(e) {
  if (e.beta == null || !byTilt || !['ready', 'count', 'play'].includes(phase)) return;
  const up = upOf(e.beta, e.gamma);
  if (Math.abs(up.x) > 0.5 && Math.sign(up.x) !== side) {
    side = Math.sign(up.x);
    app.querySelector('.stage')?.style.setProperty('--turn', `${side * 90}deg`);
  }
  const { answer, upright, onForehead } = tilt.push(up, Date.now());
  if (phase === 'ready' && onForehead) countdown();
  else if (phase === 'play') {
    if (round.answer) { if (upright && Date.now() - round.answeredAt > 450) nextWord(); }
    else if (answer) give(answer);
  }
}
addEventListener('deviceorientation', onTilt);

async function keepAwake() {
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* bateria e pe economisire */ }
}

let starting = false;
async function start() {
  if (starting) return;
  starting = true;
  const sensor = state.tilt ? askSensor() : false; // înainte de orice altă așteptare
  try { unlock(); wakeSounds(); } catch { /* fără sunet, dar runda pornește */ }
  byTilt = await sensor;
  noSensor = state.tilt && !byTilt;
  starting = false;
  keepAwake();
  tilt = new Tilt();
  round = { left: state.seconds * 1000, results: [], word: '', answer: null };
  save();
  go('ready');
  speak(pickLine('ready'));
}

function countdown() {
  wakeSounds();
  quiet();
  stop();
  round.count = 3;
  go('count');
  const step = () => {
    if (round.count === 0) { begin(); return; }
    play('count');
    render();
    later(() => { round.count--; step(); }, 800);
  };
  step();
}

function begin() {
  round.endsAt = Date.now() + round.left;
  round.beat = Math.ceil(round.left / 1000);
  play('go');
  phase = 'play';
  if (round.word && !round.answer) render(); // după pauză, același cuvânt
  else nextWord();
  const beat = () => {
    const left = Math.ceil((round.endsAt - Date.now()) / 1000);
    tickClock();
    if (left <= 0) { finish(); return; }
    if (left <= 10 && left < round.beat) play('tick');
    round.beat = left;
    later(beat, 100);
  };
  beat();
}

function nextWord() {
  const { id, words: all } = category();
  round.answer = null;
  round.word = draw(all, state.seen[id] ??= [], round.results.map((r) => r.word));
  save();
  render();
}

function give(answer) {
  if (phase !== 'play' || round.answer) return;
  const ok = answer === 'ok';
  round.results.push({ word: round.word, ok });
  if (ok) person().score++;
  round.answer = answer;
  round.answeredAt = Date.now();
  save();
  play(answer);
  navigator.vibrate?.(ok ? 80 : [40, 60, 40]);
  render();
  if (!byTilt) later(nextWord, 650);
}

function finish() {
  quiet();
  if (!round.answer && round.word) round.results.push({ word: round.word, ok: false, late: true });
  wake?.release?.();
  wake = null;
  play('end');
  navigator.vibrate?.(500);
  line = pickLine(mood(points(round.results)));
  go('end');
  later(() => speak(line), 1300);
}

// un apel sau ecranul stins opresc ceasul, nu runda
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (phase !== 'setup' && phase !== 'end') keepAwake();
    return;
  }
  stop();
  if (phase !== 'play' && phase !== 'count') return;
  quiet();
  if (phase === 'play') round.left = Math.max(1000, round.endsAt - Date.now());
  tilt = new Tilt();
  go('ready');
});
addEventListener('resize', fit);
document.fonts?.ready.then(fit);

// --- atingeri

const actions = {
  category(id) { state.category = id; save(); render(); },
  add() {
    state.people.push({ name: '', score: 0 });
    save();
    render();
    app.querySelector('.people li:last-child input').focus();
  },
  remove(i) {
    state.people.splice(Number(i), 1);
    if (state.turn > i) state.turn--;
    state.turn %= state.people.length;
    save();
    render();
  },
  clear() { state.people.forEach((p) => { p.score = 0; }); save(); render(); },
  seconds(d) { state.seconds = Math.min(180, Math.max(30, state.seconds + d * 15)); save(); render(); },
  toggle(key) { state[key] = !state[key]; save(); render(); },
  mute() { setMuted(!isMuted()); if (isMuted()) stop(); render(); },
  start,
  go: countdown,
  quit() {
    stop();
    if (round.word) { finish(); return; }
    wake?.release?.();
    wake = null;
    go('setup');
  },
  ok() { give('ok'); },
  pass() { give('pass'); },
  halt() { finish(); },
  fix(i) {
    const r = round.results[i];
    r.ok = !r.ok;
    person().score += r.ok ? 1 : -1;
    save();
    render();
  },
  next() {
    quiet();
    stop();
    state.turn = (state.turn + 1) % state.people.length;
    save();
    go('setup');
  },
};
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el.dataset.arg);
});
app.addEventListener('input', (e) => {
  const i = e.target.dataset.person;
  if (i == null) return;
  state.people[i].name = e.target.value;
  save();
  // fără redesenare, ca tastatura să rămână deschisă
  app.querySelectorAll('[data-now]').forEach((el) => { el.textContent = nameOf(person()); });
});

useVoice(new URL('./audio/', import.meta.url));
render();
navigator.serviceWorker?.register('../sw.js', { scope: '../' });
