// Tot ce are un joc în jurul regulilor lui: intrarea cu cod sau QR, masa,
// bara de sus, povestitorul și legătura cu telefonul gazdei. Un joc cheamă
// openGame() cu regulile și ecranele proprii.
import { band, figure, word } from './stitch.js';
import { cleanCode, hostRoom, joinRoom, loadIdentity } from './net.js';
import qrcode from './vendor/qrcode.mjs';
import { say, stop, unlock, useVoice } from './narrator.js';
import { ambience } from './ambience.js';
import { codeFor, gameOf } from './games.js';

const app = document.getElementById('app');
const KEEP_MS = 12 * 3600 * 1000;

const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => (v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k));
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const many = (n, one, more) => (n === 1 ? `1 ${one}` : `${n} ${more}`);
const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

export let view = null; // ce vede telefonul acesta acum
export let game = null; // regulile, doar pe telefonul gazdei
export let cardOpen = false;
let g;                  // jocul dat la openGame()
let HOST_KEY;
let JOIN_KEY;
let identity;
let room = null;        // legătura cu celelalte telefoane
let viewAt = 0;
let code = '';
let seq = Date.now();
let online = true;
let message = '';       // ce afișăm pe ecranul de intrare când ceva nu merge
let peeking = false;
let spoken = 0;
let needsTap = false;
let noVoice = false;
let muted = false;
let shown = '';
let wake = null;

// --- desen

function draw(html, dark = false) {
  document.body.classList.toggle('dark', dark);
  document.querySelector('meta[name=theme-color]').content = dark ? '#0b0203' : '#070607';
  if (html === shown) return;
  // păstrează cursorul și poziția paginii între două desenări
  const active = document.activeElement?.dataset?.key;
  shown = html;
  app.innerHTML = html;
  if (active) app.querySelector(`[data-key="${CSS.escape(active)}"]`)?.focus({ preventScroll: true });
}
export const button = (act, text, { cls = 'main', arg = '', disabled = false } = {}) =>
  `<button class="${cls}" data-act="${act}" data-arg="${esc(arg)}" data-key="${act}${esc(arg)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
const fray = () => (view && g.fray ? g.fray(view) : 0.1);
export const frame = (inner) => `${band(fray())}<div class="sheet">${inner}</div>${band(fray())}`;
export const person = (id) => view.players.find((p) => p.id === id);
export const isHost = () => !!game;
export const hostBar = (...items) => (isHost() ? `<div class="push host">${items.join('')}</div>` : '<p class="push quiet">Gazda merge mai departe când sunteți gata.</p>');
// „s-au” nu se rupe la capăt de rând
export const taleText = (text) => `<p class="tale">${text.replace(/\S+-\S+/g, '<span class="nb">$&</span>')}</p>`;

function welcome() {
  const linked = cleanCode(location.hash.slice(1));
  const name = load(JOIN_KEY)?.name || load(HOST_KEY)?.name || load('sdj.name') || '';
  draw(frame(`
    ${word(g.title.toUpperCase(), { px: g.titlePx })}
    <p class="tale">${linked ? 'Ești invitat la masă. Cum te strigăm?' : g.welcome}</p>
    ${message ? `<p role="alert"><b>${esc(message)}</b></p>` : ''}
    <form class="stack push" id="enter">
      <label for="name">Numele tău</label>
      <input id="name" type="text" maxlength="14" autocomplete="nickname" value="${esc(name)}" required>
      <label for="code">Codul mesei</label>
      <input class="code" id="code" type="text" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(linked)}">
      <button class="main" name="go" value="join">Intră la masă</button>
      <button class="second" name="go" value="host">Deschide o masă nouă</button>
    </form>
    <a class="button quiet" href="../">Toate jocurile</a>`));
}

function waiting(text) {
  draw(frame(`<h1>${text}</h1><p>Codul mesei: <b>${esc(code)}</b></p><p class="quiet">Dacă durează mai mult de câteva secunde, verifică să fie deschis jocul pe telefonul gazdei.</p><div class="push stack">${button('leave', 'Renunță', { cls: 'second' })}</div>`));
}

function qrSvg() {
  const qr = qrcode(0, 'M');
  qr.addData(inviteUrl());
  qr.make();
  return qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true, alt: { text: 'Cod QR pentru intrarea la masă' } });
}
const inviteUrl = () => `${location.origin}${location.pathname}#${code}`;

// Masa înainte de joc. `guest` e ce citesc ceilalți cât așteaptă, `rules` ce
// poate schimba gazda.
export function lobby({ guest, rules }) {
  const { players, settings } = view;
  const need = g.minPlayers - players.length;
  const list = `<ul class="names">${players.map((p) => `<li>${g.seatFigure(p)}<span>${esc(p.name)}</span>
    ${p.id === view.hostId ? '<span class="note">gazda</span>' : isHost() ? button('remove', 'Scoate', { cls: '', arg: p.id }) : p.away ? '<span class="note">fără semnal</span>' : ''}</li>`).join('')}</ul>`;
  const invite = `<div class="invite"><div class="stack"><span>Codul mesei</span><span class="code-big">${esc(code)}</span></div><div class="qr">${qrSvg()}</div></div>${button('share', 'Trimite invitația', { cls: 'second' })}`;
  if (!isHost()) {
    return frame(`<h1>Ești la masă, ${esc(view.me.name)}.</h1><p>${guest}</p>${invite}<h2>La masă: ${players.length}</h2>${list}`);
  }
  return frame(`${invite}
    <div><h2>La masă: ${players.length}</h2>${list}</div>
    ${rules}
    <div class="stack"><h2>Unde se aude povestitorul</h2>
      <div class="choice"><button data-act="together" data-arg="1" aria-pressed="${settings.together}">Doar pe telefonul meu</button><button data-act="together" data-arg="" aria-pressed="${!settings.together}">Pe toate telefoanele</button></div>
      <p class="quiet">${settings.together ? 'Bun când sunteți în aceeași cameră.' : 'Bun când jucați de la distanță.'}</p>
      ${button('voice', 'Ascultă povestitorul', { cls: 'second' })}
      ${noVoice ? '<p role="status">Telefonul acesta nu are voce în română. Replicile apar scrise pe ecran.</p>' : ''}</div>
    <div class="push stack">${button('start', need > 0 ? `Mai e nevoie de ${many(need, 'jucător', 'jucători')}` : 'Începe jocul', { disabled: need > 0 })}</div>`);
}
export const stepper = (act, label, value, less, more) =>
  `<div class="setting"><span>${label}</span><span class="step"><button data-act="${act}" data-arg="-1" data-key="${act}-1" aria-label="${less}">−</button><output>${value}</output><button data-act="${act}" data-arg="1" data-key="${act}1" aria-label="${more}">+</button></span></div>`;
export const toggle = (arg, label, on, yes, no) =>
  `<div class="setting"><span>${label}</span><button class="switch" data-act="toggle" data-arg="${arg}" data-key="toggle${arg}" aria-pressed="${on}">${on ? yes : no}</button></div>`;

export function render() {
  if (!view) return;
  const inGame = view.phase !== 'lobby';
  const speaks = isHost() || !view.settings.together;
  const top = `<div class="top"><span>${inGame ? esc(code) : ''}</span><span>
    ${inGame && g.canPeek(view) ? button('peek', 'Cartea mea', { cls: '' }) : ''}
    ${speaks ? button('mute', muted ? 'Pornește vocea' : 'Oprește vocea', { cls: '' }) : ''}
    ${button('leave', 'Ieși', { cls: '' })}</span></div>`;
  const silent = !isHost() && room?.hostSilentFor?.() > 15000;
  const warn = !online ? 'Fără internet. Încerc să mă reconectez.' : silent ? 'Telefonul gazdei nu răspunde. Să țină jocul deschis pe ecran.' : '';
  const tap = needsTap && speaks && !muted && view.narr ? `<div class="sheet" style="flex:none;padding-bottom:0">${button('speak', 'Atinge ca să auzi povestitorul')}</div>` : '';
  const body = peeking ? frame(`${card(true, 'unpeek')}<div class="push stack">${button('unpeek', 'Ascunde cartea')}</div>`) : g.screen(view);
  draw(`${top}${warn ? `<div class="warn" role="status">${warn}</div>` : ''}${tap}${body}`, !!g.dark?.(view));
  tickClock();
}
export const card = (open = cardOpen, act = 'flip') => (open
  ? `<button class="card" data-act="${act}" data-key="${act}">${g.cardFront(view)}</button>`
  : `<button class="card back" data-act="${act}" data-key="${act}">${figure(g.cardBack(view), { px: 11 })}<span>Atinge ca să vezi cartea</span></button>`);

function tickClock() {
  if (view?.left == null) return;
  const left = Math.max(0, view.left - (Date.now() - viewAt));
  app.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clock(left); });
}

// --- starea nouă de la gazdă

const speaking = () => (isHost() || !view.settings.together) && !muted;
function setAmbience() {
  const phase = view && speaking() ? view.phase : null;
  ambience(phase, g.sounds[phase]);
}

async function narrate() {
  const { narr } = view;
  if (!narr) { stop(); return; }
  if (!speaking()) return;
  const result = await say(...g.line(view, narr.key));
  needsTap = result === 'blocked';
  if (result === 'silent') noVoice = true;
  if (needsTap) render();
}

function onView(next) {
  const was = view;
  view = next;
  viewAt = Date.now();
  if (next.phase !== was?.phase || next.round !== was?.round) {
    cardOpen = false;
    peeking = false;
    scrollTo(0, 0);
  }
  if (was && g.buzz(next, was)) navigator.vibrate?.(200);
  render();
  setAmbience();
  const no = next.narr?.no || 0;
  if (no !== spoken || next.phase !== was?.phase) {
    const fresh = no !== spoken && (was || next.age < 15000);
    spoken = no;
    if (!no || fresh) narrate();
  }
}

// --- intrare și ieșire

async function keepAwake() {
  try { wake = await navigator.wakeLock?.request('screen'); } catch { /* bateria e pe economisire */ }
}
document.addEventListener('visibilitychange', () => { if (room && document.visibilityState === 'visible') keepAwake(); });

function setOnline(ok) { if (ok !== online) { online = ok; render(); } }

async function openTable(name, saved) {
  code = saved?.code || codeFor(g.id);
  message = '';
  history.replaceState(null, '', `#${code}`);
  const refresh = () => {
    save(HOST_KEY, { code, name, at: Date.now(), state: game.s });
    onView(game.viewFor(identity.pid));
    room?.broadcast?.();
  };
  game = new g.Game({ saved: saved?.state, hostId: identity.pid });
  if (!saved) game.join({ pid: identity.pid, pub: identity.pub, name });
  game.onChange = refresh;
  room = await hostRoom({ code, identity, game, onStatus: setOnline });
  refresh();
  keepAwake();
}

async function joinTable(name, to) {
  code = to;
  message = '';
  save(JOIN_KEY, { code, name, at: Date.now() });
  history.replaceState(null, '', `#${code}`);
  waiting('Te căutăm un loc la masă.');
  const refused = {
    started: 'Jocul a început deja la masa asta. Poți intra la runda următoare.',
    full: 'Masa e plină.', kicked: 'Gazda te-a scos de la masă.', taken: 'Telefonul acesta e deja la masă cu alt cont.',
  };
  room = await joinRoom({
    code, identity, name, onView, onStatus: setOnline,
    onRefuse: (why) => leave(refused[why] || 'Nu ai putut intra la masă.'),
    onClosed: () => leave('Gazda a închis masa.'),
  });
  keepAwake();
}

function leave(why = '') {
  stop();
  ambience(null);
  room?.close?.();
  if (game) save(HOST_KEY, null);
  else save(JOIN_KEY, { ...load(JOIN_KEY), code: '' });
  wake?.release?.();
  room = game = view = wake = null;
  spoken = 0;
  peeking = needsTap = false;
  message = why;
  history.replaceState(null, '', location.pathname);
  welcome();
}

export const act = (type, data = {}) => (game ? game.act(identity.pid, [{ seq: ++seq, type, ...data }]) : room.act(type, data));
// arată alegerea pe loc, fără să aștepte drumul până la gazdă
function foresee(me) { if (!game) view = { ...view, me: { ...view.me, ...me } }; }

const actions = {
  flip() { cardOpen = !cardOpen; render(); },
  ready() { cardOpen = false; act('ready'); render(); },
  peek() { peeking = true; render(); },
  unpeek() { peeking = false; render(); },
  pick(target) { foresee({ pick: target }); act('pick', { target }); render(); },
  lock() { foresee({ locked: true }); act('lock'); render(); },
  speak() { unlock(); needsTap = false; render(); narrate(); },
  mute() { muted = !muted; save(`${g.id}.muted`, muted); if (muted) stop(); else { unlock(); narrate(); } setAmbience(); render(); },
  async voice() {
    noVoice = (await say(...g.line(view, 'intro'))) === 'silent';
    render();
  },
  async share() {
    const data = { title: g.title, text: `Hai la ${g.title}! Codul mesei: ${code}`, url: inviteUrl() };
    try {
      if (navigator.share) await navigator.share(data);
      else {
        await navigator.clipboard.writeText(inviteUrl());
        app.querySelector('[data-act=share]').textContent = 'Link copiat';
      }
    } catch { /* a închis fereastra de trimitere */ }
  },
  leave() {
    if (!view || confirm(game ? 'Închizi masa pentru toată lumea?' : 'Ieși de la masă?')) {
      if (view && !game && view.phase === 'lobby') act('leave');
      setTimeout(leave, view && !game ? 300 : 0);
    }
  },
  // doar gazda
  together(on) { game.configure({ settings: { together: !!on } }); },
  remove(id) { room.kick(id); game.remove(id); },
  start() { unlock(); game.start(); },
  next() { game.next(); },
  more() { game.moreTime(); },
};

app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el.dataset.arg);
});
app.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (room || !identity) return;
  const name = document.getElementById('name').value.trim();
  if (!name) return;
  save('sdj.name', name);
  unlock();
  if (e.submitter?.value === 'host') { await openTable(name); return; }
  const to = cleanCode(document.getElementById('code').value);
  if (to.length === 5) { if (!elsewhere(to)) joinTable(name, to); }
  else { message = 'Scrie codul de 5 semne primit de la gazdă.'; history.replaceState(null, '', location.pathname); welcome(); }
});

// Un cod de la alt joc te duce la jocul acela.
function elsewhere(to) {
  if (to.length !== 5 || gameOf(to) === g.id) return false;
  location.replace(`../${gameOf(to)}/#${to}`);
  return true;
}

export async function openGame(def) {
  g = def;
  HOST_KEY = `${g.id}.host`;
  JOIN_KEY = `${g.id}.join`;
  muted = load(`${g.id}.muted`) === true;
  Object.assign(actions, g.actions);
  useVoice(g.voice);
  const linked = cleanCode(location.hash.slice(1));
  if (elsewhere(linked)) return;

  let beats = 0;
  setInterval(() => {
    game?.tick();
    tickClock();
    if (++beats % 6 === 0 && view && !game) render(); // avertismentul despre gazdă
  }, 500);
  // un cod scanat când jocul e deja deschis schimbă doar adresa, nu și pagina
  addEventListener('hashchange', () => { if (!room && !elsewhere(cleanCode(location.hash.slice(1)))) welcome(); });

  identity = await loadIdentity();
  const fresh = (s) => s?.code && Date.now() - s.at < KEEP_MS && (!linked || s.code === linked);
  const hosted = load(HOST_KEY);
  const joined = load(JOIN_KEY);
  if (fresh(hosted)) await openTable(hosted.name, hosted);
  else if (fresh(joined) && linked) await joinTable(joined.name, joined.code);
  else welcome();
  navigator.serviceWorker?.register('../sw.js', { scope: '../' });
}
