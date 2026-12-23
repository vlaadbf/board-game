import { band, figure, roleFigure, word } from '../shared/stitch.js';
import { cleanCode, hostRoom, joinRoom, loadIdentity, newCode } from '../shared/net.js';
import qrcode from '../shared/vendor/qrcode.mjs';
import { autoKillers, Game, maxKillers, MIN_PLAYERS } from './engine.js';
import { say, stop, unlock } from './narrator.js';
import { STORIES, storyById } from './stories.js';
import { ambience } from './ambience.js';

const app = document.getElementById('app');
const HOST_KEY = 'mafia.host';
const JOIN_KEY = 'mafia.join';
const KEEP_MS = 12 * 3600 * 1000;

const load = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => (v ? localStorage.setItem(k, JSON.stringify(v)) : localStorage.removeItem(k));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const many = (n, one, more) => (n === 1 ? `1 ${one}` : `${n} ${more}`);
const clock = (ms) => { const s = Math.ceil(ms / 1000); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

let identity;
let room = null;      // legătura cu celelalte telefoane
let game = null;      // doar pe telefonul gazdei
let view = null;
let viewAt = 0;
let code = '';
let seq = Date.now();
let online = true;
let message = '';     // ce afișăm pe ecranul de intrare când ceva nu merge
let cardOpen = false;
let spoken = 0;
let needsTap = false;
let noVoice = false;
let muted = load('mafia.muted') === true;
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
const button = (act, text, { cls = 'main', arg = '', disabled = false } = {}) =>
  `<button class="${cls}" data-act="${act}" data-arg="${esc(arg)}" data-key="${act}${esc(arg)}" ${disabled ? 'disabled' : ''}>${text}</button>`;
// Fiecare om pierdut mai destramă puțin cusătura.
const fray = () => (view ? 0.1 + 0.9 * (view.players.filter((p) => !p.alive).length / view.players.length) : 0.1);
const frame = (inner) => `${band(fray())}<div class="sheet">${inner}</div>${band(fray())}`;
const person = (id) => view.players.find((p) => p.id === id);
const isHost = () => !!game;

function welcome() {
  const linked = cleanCode(location.hash.slice(1));
  const name = load(JOIN_KEY)?.name || load(HOST_KEY)?.name || '';
  draw(frame(`
    ${word('MAFIA', { px: 9 })}
    <p class="tale">${linked ? 'Ești invitat la masă. Cum te strigăm?' : 'Stingeți lumina. Unul deschide masa, ceilalți intră cu un cod. Fiecare își ține cartea pe telefonul lui.'}</p>
    ${message ? `<p role="alert"><b>${esc(message)}</b></p>` : ''}
    <form class="stack push" id="enter">
      <label for="name">Numele tău</label>
      <input id="name" type="text" maxlength="14" autocomplete="nickname" value="${esc(name)}" required>
      <label for="code">Codul mesei</label>
      <input class="code" id="code" type="text" maxlength="5" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${esc(linked)}" ${linked ? '' : 'placeholder=""'}>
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

function lobby() {
  const { players, settings, story } = view;
  const need = MIN_PLAYERS - players.length;
  const chosen = storyById(story);
  const list = `<ul class="names">${players.map((p) => `<li>${roleFigure('citizen', story, { px: 1.6 })}<span>${esc(p.name)}</span>
    ${p.id === view.hostId ? '<span class="note">gazda</span>' : isHost() ? button('remove', 'Scoate', { cls: '', arg: p.id }) : p.away ? '<span class="note">fără semnal</span>' : ''}</li>`).join('')}</ul>`;
  const invite = `<div class="invite"><div class="stack"><span>Codul mesei</span><span class="code-big">${esc(code)}</span></div><div class="qr">${qrSvg()}</div></div>${button('share', 'Trimite invitația', { cls: 'second' })}`;
  if (!isHost()) {
    return frame(`<h1>Ești la masă, ${esc(view.me.name)}.</h1><p>Așteptăm ca gazda să înceapă. Povestea aleasă: <b>${chosen.title}</b>.</p>${invite}<h2>La masă: ${players.length}</h2>${list}`);
  }
  const auto = !settings.killers;
  return frame(`${invite}
    <div><h2>La masă: ${players.length}</h2>${list}</div>
    <div class="stack"><h2>Povestea</h2><div class="stories">${STORIES.map((s) => `<button class="story" data-act="story" data-arg="${s.id}" data-key="story${s.id}" aria-pressed="${s.id === story}">${figure(`story-${s.id}`, { px: 3 })}<span><b>${s.title}</b>${s.pitch}</span></button>`).join('')}</div></div>
    <div><h2>Regulile</h2>
      <div class="setting"><span>${chosen.roles.killer.plural}</span><span class="step"><button data-act="killers" data-arg="-1" aria-label="Mai puțini">−</button><output>${view.killerCount}${auto ? ' auto' : ''}</output><button data-act="killers" data-arg="1" aria-label="Mai mulți">+</button></span></div>
      ${['doctor', 'cop'].map((r) => `<div class="setting"><span>${chosen.roles[r].name}</span><button class="switch" data-act="toggle" data-arg="${r}" aria-pressed="${settings[r]}">${settings[r] ? 'Joacă' : 'Nu joacă'}</button></div>`).join('')}
      <div class="setting"><span>Minute de discuție</span><span class="step"><button data-act="minutes" data-arg="-1" aria-label="Mai puține minute">−</button><output>${settings.dayMin}</output><button data-act="minutes" data-arg="1" aria-label="Mai multe minute">+</button></span></div>
    </div>
    <div class="stack"><h2>Unde se aude povestitorul</h2>
      <div class="choice"><button data-act="together" data-arg="1" aria-pressed="${settings.together}">Doar pe telefonul meu</button><button data-act="together" data-arg="" aria-pressed="${!settings.together}">Pe toate telefoanele</button></div>
      <p class="quiet">${settings.together ? 'Bun când sunteți în aceeași cameră.' : 'Bun când jucați de la distanță.'}</p>
      ${button('voice', 'Ascultă povestitorul', { cls: 'second' })}
      ${noVoice ? '<p role="status">Telefonul acesta nu are voce în română. Replicile apar scrise pe ecran.</p>' : ''}</div>
    <div class="push stack">${button('start', need > 0 ? `Mai e nevoie de ${many(need, 'jucător', 'jucători')}` : 'Începe jocul', { disabled: need > 0 })}</div>`);
}

function card(role) {
  const r = storyById(view.story).roles[role];
  if (!cardOpen) {
    return `<button class="card back" data-act="flip" data-key="flip">${figure('story-' + view.story, { px: 11 })}<span>Atinge ca să vezi cartea</span></button>`;
  }
  const mates = view.players.filter((p) => p.role === 'killer' && p.id !== view.me.id).map((p) => esc(p.name));
  return `<button class="card" data-act="flip" data-key="flip">${roleFigure(role, view.story, { px: 10 })}<h1>${r.name}</h1><span>${r.does}</span>
    ${role === 'killer' && mates.length ? `<span>Ești împreună cu <b>${mates.join(', ')}</b>.</span>` : ''}</button>`;
}

const people = (mark = () => '', opts = {}) => `<div class="pick">${view.players.filter((p) => p.alive && p.id !== opts.skip).map((p) => `
  <button class="person" data-act="pick" data-arg="${p.id}" data-key="pick${p.id}" aria-pressed="${view.me.pick === p.id}" ${opts.off?.(p) || view.me.locked ? 'disabled' : ''}>${roleFigure('citizen', view.story, { px: 3.4 })}<span>${esc(p.name)}${p.id === view.me.id ? ' (tu)' : ''}</span>${mark(p)}</button>`).join('')}</div>`;

function night() {
  const story = storyById(view.story);
  const { me } = view;
  const title = `${cap(story.town)} doarme.`;
  if (!me.alive) return frame(`<h1>${title}</h1><p class="tale">Tu nu mai ai de ce să te temi. Privește în liniște.</p>${roster()}`);
  const ask = { killer: 'Pe cine alegi?', doctor: 'Pe cine veghezi?', cop: 'Pe cine verifici?', citizen: 'Nu poți dormi. Pe cine bănuiești?' }[me.role];
  const pick = person(me.pick);
  if (me.locked) {
    const check = me.role === 'cop' && view.checks.at(-1);
    const found = check?.round === view.round ? `<p class="finding tale"><b>${esc(person(check.target).name)}</b> ${check.killer ? 'este' : 'nu este'} ${story.roles.killer.name.toLowerCase()}.</p>` : '';
    return frame(`<h1>${title}</h1><p class="tale">Ai ales: <b>${esc(pick.name)}</b>. Pune telefonul jos și închide ochii.</p>${found}<p class="push">Au ales ${view.doneCount} din ${view.players.filter((p) => p.alive).length}.</p>`);
  }
  const mates = view.players.filter((p) => p.matePick);
  const mark = (p) => { const by = mates.filter((m) => m.matePick === p.id); return by.length ? `<span class="mark">${by.map((m) => esc(m.name)).join(', ')}</span>` : ''; };
  const off = (p) => (me.role === 'killer' && p.role === 'killer') || (me.role === 'doctor' && p.id === view.cannotSave);
  return frame(`<h1>${title} ${ask}</h1>${people(mark, { skip: me.role === 'doctor' ? null : me.id, off })}
    ${me.role === 'doctor' && view.cannotSave ? '<p>Nu poți veghea același om două nopți la rând.</p>' : ''}
    <div class="push stack">${button('lock', pick ? `Alege: ${esc(pick.name)}` : 'Alege pe cineva', { disabled: !pick })}</div>`);
}

const roleName = (p) => storyById(view.story).roles[p.role]?.name || '';
// Cât ești în joc, lista stă pe ecran la vedere, deci nu-ți arată complicii.
const roster = () => `<ul class="names">${view.players.map((p) => {
  const role = p.role && (!p.alive || !view.me.alive || view.phase === 'end') ? p.role : null;
  return `<li>${p.alive || view.phase === 'end' ? roleFigure(role || 'citizen', view.story, { px: 1.6 }) : figure('grave', { px: 1.8 })}<span class="${p.alive ? '' : 'gone'}">${esc(p.name)}</span><span class="note">${[role && roleName(p), !p.alive && 'a ieșit din joc'].filter(Boolean).join(', ')}</span></li>`;
}).join('')}</ul>`;

// „s-au” nu se rupe la capăt de rând
const unbroken = (text) => text.replace(/\S+-\S+/g, '<span class="nb">$&</span>');
function tale() {
  return `<p class="tale">${unbroken(storyById(view.story).lines[view.narr.key])}</p>`;
}
function fate() {
  const p = person(view.last.out);
  if (!p) return '';
  // numele apare după ce povestitorul își termină, cât de cât, replica
  const delay = view.phase === 'dawn' ? 13000 : 4000;
  return `<div class="fate late" style="animation-delay:${Math.round((delay - view.age) / 100) / 10}s">${roleFigure(p.role, view.story, { px: 4 })}<div><h1>${esc(p.name)}</h1><span>${roleName(p)}</span></div></div>`;
}
const hostBar = (...items) => (isHost() ? `<div class="push host">${items.join('')}</div>` : '<p class="push quiet">Gazda merge mai departe când sunteți gata.</p>');

function vote() {
  const { me } = view;
  const count = (id) => view.players.filter((p) => p.vote === id).map((p) => esc(p.name));
  const mark = (p) => { const by = count(p.id); return by.length ? `<span class="votes" aria-label="${many(by.length, 'vot', 'voturi')}">${by.length}</span><span class="mark">${by.join(', ')}</span>` : ''; };
  const pick = me.pick === 'nobody' ? 'nimeni' : me.pick && esc(person(me.pick).name);
  const none = count('nobody');
  const done = view.players.filter((p) => p.alive && p.done).length;
  const total = view.players.filter((p) => p.alive).length;
  return frame(`<p class="tale">${unbroken(storyById(view.story).lines.vote)}</p>
    <p>Au votat ${done} din ${total}. Mai sunt <b data-clock></b>.</p>
    ${people(mark, { off: (p) => !me.alive || p.id === me.id })}
    <button class="nobody" data-act="pick" data-arg="nobody" data-key="picknobody" aria-pressed="${me.pick === 'nobody'}" ${me.alive && !me.locked ? '' : 'disabled'}>Pe nimeni${none.length ? ` (${none.length})` : ''}</button>
    <div class="push stack">${!me.alive ? '<p>Ai ieșit din joc, deci nu mai votezi.</p>' : me.locked ? `<p>Ai votat: <b>${pick}</b>.</p>` : button('lock', pick ? `Votez: ${pick}` : 'Alege pe cineva', { disabled: !pick })}</div>`);
}

function screen() {
  const { phase, me } = view;
  const story = storyById(view.story);
  switch (phase) {
    case 'lobby': return lobby();
    case 'intro': return frame(`${figure(`story-${story.id}`, { px: 8 })}<div><h1>${story.title}</h1><p class="quiet">${story.place}</p></div>${tale()}${hostBar(button('next', 'Împarte cărțile'))}`);
    case 'roles': {
      const done = view.players.filter((p) => p.done).length;
      return frame(`<p>${esc(me.name)}, asta e cartea ta. Nu o arăta nimănui.</p>${card(me.role)}
        <div class="push stack">${me.ready ? `<p>Așteptăm să-și vadă toți cartea: ${done} din ${view.players.length}.</p>` : button('ready', 'Am văzut, ascunde cartea', { disabled: !cardOpen })}
        ${isHost() && me.ready ? button('next', 'Începe noaptea fără să mai aștepți', { cls: 'second' }) : ''}</div>`);
    }
    case 'night': return night();
    case 'dawn': return frame(`<h1>${view.round === 1 ? 'Prima dimineață' : `Dimineața ${view.round}`}</h1>${tale()}${fate()}${hostBar(button('next', view.final ? 'Vezi cum se termină' : 'Începe discuția'))}`);
    case 'day': return frame(`<h1>Discutați. Cineva minte.</h1><div class="clock" data-clock role="timer"></div>${roster()}${hostBar(button('next', 'Treceți la vot'), button('more', 'Încă un minut', { cls: 'second' }))}`);
    case 'vote': return vote();
    case 'verdict': return frame(`<h1>${view.last.out ? `${cap(story.town)} a hotărât` : 'Niciun vinovat'}</h1>${tale()}${fate()}${hostBar(button('next', view.final ? 'Vezi cum se termină' : 'Se lasă noaptea'))}`);
    default: return frame(`${roleFigure(view.winner === 'town' ? 'citizen' : 'killer', view.story, { px: 8 })}<h1>${view.winner === 'town' ? story.roles.citizen.plural : story.roles.killer.plural} au câștigat</h1>${tale()}${roster()}${isHost() ? `<div class="push host">${button('again', 'Încă o rundă')}</div>` : '<p class="push quiet">Gazda poate porni încă o rundă.</p>'}`);
  }
}

function render() {
  if (!view) return;
  const inGame = view.phase !== 'lobby';
  const speaks = isHost() || !view.settings.together;
  const card = inGame && !['roles', 'intro', 'end'].includes(view.phase) && view.me.alive;
  const top = `<div class="top"><span>${inGame ? esc(code) : ''}</span><span>
    ${card ? button('peek', 'Cartea mea', { cls: '' }) : ''}
    ${speaks ? button('mute', muted ? 'Pornește vocea' : 'Oprește vocea', { cls: '' }) : ''}
    ${button('leave', 'Ieși', { cls: '' })}</span></div>`;
  const silent = !isHost() && room?.hostSilentFor?.() > 15000;
  const warn = !online ? 'Fără internet. Încerc să mă reconectez.' : silent ? 'Telefonul gazdei nu răspunde. Să țină jocul deschis pe ecran.' : '';
  const tap = needsTap && speaks && !muted && view.narr ? `<div class="sheet" style="flex:none;padding-bottom:0">${button('speak', 'Atinge ca să auzi povestitorul')}</div>` : '';
  const dark = view.phase === 'night';
  draw(`${top}${warn ? `<div class="warn" role="status">${warn}</div>` : ''}${tap}${peeking ? frame(`${cardOpenHtml()}<div class="push stack">${button('unpeek', 'Ascunde cartea')}</div>`) : screen()}`, dark);
  tickClock();
}
let peeking = false;
function cardOpenHtml() { const was = cardOpen; cardOpen = true; const html = card(view.me.role).replace('data-act="flip"', 'data-act="unpeek"'); cardOpen = was; return html; }

function tickClock() {
  if (view?.left == null) return;
  const left = Math.max(0, view.left - (Date.now() - viewAt));
  app.querySelectorAll('[data-clock]').forEach((el) => { el.textContent = clock(left); });
}

// --- starea nouă de la gazdă

const speaking = () => (isHost() || !view.settings.together) && !muted;
function setAmbience() { ambience(view && speaking() ? view.phase : null); }

async function narrate() {
  const { narr } = view;
  if (!narr) { stop(); return; }
  if (!speaking()) return;
  const result = await say(view.story, narr.key);
  needsTap = result === 'blocked';
  if (result === 'silent') noVoice = true;
  if (needsTap) render();
}

function onView(next) {
  const phaseWas = view?.phase;
  const roundWas = view?.round;
  view = next;
  viewAt = Date.now();
  if (next.phase !== phaseWas || next.round !== roundWas) {
    cardOpen = false;
    peeking = false;
    scrollTo(0, 0);
    if (phaseWas && ['dawn', 'vote'].includes(next.phase)) navigator.vibrate?.(200);
  }
  render();
  setAmbience();
  const no = next.narr?.no || 0;
  if (no !== spoken || next.phase !== phaseWas) {
    const fresh = no !== spoken && (phaseWas || next.age < 15000);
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
  code = saved?.code || newCode();
  message = '';
  history.replaceState(null, '', `#${code}`);
  const refresh = () => {
    save(HOST_KEY, { code, name, at: Date.now(), state: game.s });
    onView(game.viewFor(identity.pid));
    room?.broadcast?.();
  };
  game = new Game({ saved: saved?.state, hostId: identity.pid });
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

const act = (type, data = {}) => (game ? game.act(identity.pid, [{ seq: ++seq, type, ...data }]) : room.act(type, data));

const actions = {
  flip() { cardOpen = !cardOpen; render(); },
  ready() { cardOpen = false; act('ready'); render(); },
  peek() { peeking = true; render(); },
  unpeek() { peeking = false; render(); },
  pick(target) {
    // arată alegerea pe loc, fără să aștepte drumul până la gazdă
    if (!game) { view = { ...view, me: { ...view.me, pick: target } }; }
    act('pick', { target });
    render();
  },
  lock() {
    if (!game) { view = { ...view, me: { ...view.me, locked: true } }; }
    act('lock');
    render();
  },
  speak() { unlock(); needsTap = false; render(); narrate(); },
  mute() { muted = !muted; save('mafia.muted', muted); if (muted) stop(); else { unlock(); narrate(); } setAmbience(); render(); },
  async voice() {
    noVoice = (await say(view.story, 'intro')) === 'silent';
    render();
  },
  async share() {
    const data = { title: 'Mafia', text: `Hai la Mafia! Codul mesei: ${code}`, url: inviteUrl() };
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
  story(id) { stop(); game.configure({ story: id }); },
  toggle(role) { game.configure({ settings: { [role]: !view.settings[role] } }); },
  together(on) { game.configure({ settings: { together: !!on } }); },
  minutes(d) { game.configure({ settings: { dayMin: Math.min(10, Math.max(1, view.settings.dayMin + Number(d))) } }); },
  killers(d) {
    const n = view.players.length;
    const next = Math.min(maxKillers(n), Math.max(1, view.killerCount + Number(d)));
    game.configure({ settings: { killers: next === autoKillers(n) ? 0 : next } });
  },
  remove(id) { room.kick(id); game.remove(id); },
  start() { unlock(); game.start(); },
  next() { game.next(); },
  more() { game.moreTime(); },
  again() { game.toLobby(); },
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
  unlock();
  if (e.submitter?.value === 'host') { await openTable(name); return; }
  const to = cleanCode(document.getElementById('code').value);
  if (to.length === 5) joinTable(name, to);
  else { message = 'Scrie codul de 5 semne primit de la gazdă.'; history.replaceState(null, '', location.pathname); welcome(); }
});

let beats = 0;
setInterval(() => {
  game?.tick();
  tickClock();
  if (++beats % 6 === 0 && view && !game) render(); // avertismentul despre gazdă
}, 500);

identity = await loadIdentity();
const linked = cleanCode(location.hash.slice(1));
const fresh = (s) => s?.code && Date.now() - s.at < KEEP_MS && (!linked || s.code === linked);
const hosted = load(HOST_KEY);
const joined = load(JOIN_KEY);
if (fresh(hosted)) await openTable(hosted.name, hosted);
else if (fresh(joined) && linked) await joinTable(joined.name, joined.code);
else welcome();
navigator.serviceWorker?.register('../sw.js', { scope: '../' });
