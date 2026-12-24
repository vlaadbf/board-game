import { figure } from '../shared/stitch.js';
import { wakeSounds } from '../shared/notes.js';
import { act, button, card, cardOpen, esc, frame, game, isHost, lobby, many, openGame, person, render, taleText, toggle, view } from '../shared/table.js';
import { Game, HUNT_MS, kindsFor, MASKS, MAX_PLAYERS, MIN_PLAYERS, PACES, TRAITOR_FROM } from './engine.js';
import { LINES } from './lines.js';
import { countdown, quiet, ringing } from './sounds.js';
import { DOORS, MASK, nameOf, THINGS } from './things.js';

let chosen = null;    // obiectul atins, doar pe telefonul acesta
let refusing = false; // a încercat să respingă apelul

const nameById = (id) => esc(person(id)?.name || 'Cineva plecat');
const lineOf = (key) => [key].flat().map((k) => LINES[k]).join(' ');
const tale = () => (view.narr ? taleText(lineOf(view.narr.key)) : '');
const picked = () => view.me.hand.find((x) => x.id === chosen);
const alive = () => view.me.state === 'alive';
const waiting = (text) => `<p class="push quiet">${text}</p>`;
const and = (list) => list.join(', ').replace(/, ([^,]*)$/, ' și $1');
const seconds = (ms) => many(Math.max(1, Math.round(ms / 1000)), 'secundă', 'secunde');

const HOW = `Fiecare păzește o intrare. Pe rând, trageți un obiect sau faceți schimb cu cineva, până aveți ce cere intrarea și o închideți. Când sună, cel căutat are ${HUNT_MS / 1000} de secunde să facă rost de ce i se cere. Țineți sonorul pornit: orice telefon poate suna.`;

function table() {
  const { settings, players } = view;
  const n = Math.max(players.length, MIN_PLAYERS);
  return lobby({
    guest: `Așteptăm ca gazda să stingă lumina. ${HOW}`,
    rules: `<div class="stack"><h2>Cum se joacă</h2><p>${HOW}</p></div>
    <div><h2>Regulile</h2>
      ${toggle('traitor', `Cineva e de partea lui${players.length < TRAITOR_FROM ? `<br><span class="quiet">de la ${TRAITOR_FROM} jucători</span>` : ''}`, settings.traitor, 'Da', 'Nu')}
      ${toggle('ghosts', 'Cine e luat', settings.ghosts, 'Devine strigoi', 'Iese din joc')}
      ${toggle('ban', 'Cuvânt interzis la telefon', settings.ban, 'Da', 'Nu')}</div>
    <div class="stack"><h2>Cât de des sună</h2>
      <div class="choice three">${PACES.map((p) => `<button data-act="pace" data-arg="${p}" data-key="pace${p}" aria-pressed="${settings.pace === p}">${{ rar: 'Rar', normal: 'Normal', des: 'Des' }[p]}</button>`).join('')}</div>
      <p class="quiet">La ${many(n, 'jucător', 'jucători')} intră ${kindsFor(n)} feluri de obiecte din ${Object.keys(THINGS).length}. La fiecare joc se schimbă.</p></div>`,
  });
}

// Cartea arată la fel de la distanță, fie că ești sau nu de partea lui.
function cardFront({ me }) {
  const door = me.door ? DOORS[me.door].name : 'Nicio intrare';
  const next = me.plan && (me.plan.type === 'want' ? `Următorul apel: ${nameById(me.plan.who)}. Va cere ${THINGS[me.plan.kind].two}.`
    : me.plan.type === 'near' ? `Următorul apel: sunt lângă ${DOORS[me.plan.door].at}.` : 'Următorul apel: caută măștile.');
  return `${figure('phone', { px: 6 })}<span>Păzești</span><h1>${door}</h1>
    ${view.traitorIn ? `<span><b>${me.spy ? 'Ești de partea lui.' : 'Ești de partea casei.'}</b><br>${me.spy ? (next || 'Nu lăsa să se închidă intrările.') : 'Unul dintre voi minte. Închideți intrările.'}</span>` : `<span>Aici ai nevoie de ${needText()}.</span>`}`;
}
const needText = () => and(Object.entries(view.me.need || {}).map(([k, n]) => (n > 1 ? THINGS[k].two : THINGS[k].name.toLowerCase())));

const thing = (kind) => `${figure(kind, { px: 3.2 })}<span>${nameOf(kind)}</span>`;
function hand({ still = false } = {}) {
  const need = { ...view.me.need };
  return `<div class="hand">${view.me.hand.map((x) => {
    const useful = need[x.kind] > 0 && need[x.kind]-- > 0;
    return still ? `<span class="thing ${useful ? 'useful' : ''}">${thing(x.kind)}</span>`
      : `<button class="thing ${useful ? 'useful' : ''}" data-act="choose" data-arg="${x.id}" data-key="choose${x.id}" aria-pressed="${x.id === chosen}">${thing(x.kind)}</button>`;
  }).join('')}</div>`;
}
function doorBox() {
  const { me } = view;
  if (!alive()) return '';
  if (!me.door) return '<div class="lock"><b>Nu mai ai ce păzi</b><span>Ajută-i pe ceilalți să închidă.</span></div>';
  const list = Object.entries(me.need).flatMap(([k, n]) => {
    const have = me.hand.filter((x) => x.kind === k).length;
    return Array.from({ length: n }, (_, i) => `<span class="${i < have ? 'have' : ''}">${figure(k, { px: 2 })}${THINGS[k].name}</span>`);
  });
  return `<div class="lock"><b>${DOORS[me.door].name}</b><div class="needs">${list.join('')}</div></div>`;
}
const night = () => `<div class="night"><span>Intrări închise: <b>${view.shut.length} din ${view.doors}</b></span><span>Luați: <b>${view.taken} din ${view.losses}</b></span></div>
  <div class="doors" aria-hidden="true">${Array.from({ length: view.doors }, (_, i) => `<i class="${i < view.shut.length ? 'shut' : ''}"></i>`).join('')}</div>`;

function told() {
  const { told: t } = view.me;
  if (!t) return '';
  return `<p class="told" role="status">${t.no ? `${nameById(t.no)} nu ți-a dat nimic.` : `Ai primit de la ${nameById(t.from)}: <b>${nameOf(t.got)}</b>.`}</p>`;
}
// Cui îi ceri: câte un buton de om, activ după ce ai ales ce dai în loc.
function people(label, action = 'offer') {
  const x = picked();
  const busy = new Set(view.me.offers.map((o) => o.to));
  const given = view.me.offers.some((o) => o.item === chosen);
  const list = view.players.filter((p) => p.id !== view.me.id && (action === 'gift' ? p.state === 'alive' : p.state !== 'out' && p.cards));
  return `<div class="stack"><b>${x ? label(nameOf(x.kind)) : 'Alege întâi un obiect de-al tău.'}</b>
    <div class="people">${list.map((p) => (busy.has(p.id) ? button('cancel', `${esc(p.name)}: aștept`, { cls: 'second waiting', arg: p.id })
      : button(action, esc(p.name), { cls: 'second', arg: p.id, disabled: !x || given || (view.phase === 'turn' && busy.size > 0) }))).join('')}</div></div>`;
}

function asked(from) {
  const x = picked();
  return frame(`${view.phase === 'hunt' ? `<p>${nameById(from)} e la telefon cu el. <b data-clock></b></p>` : ''}
    <h1>${nameById(from)} îți cere ceva. Ce îi dai?</h1>${hand()}
    <p>Primești în loc un obiect, dar nu știi care.</p>
    <div class="push stack">${button('answer', x ? `Dau: ${nameOf(x.kind)}` : 'Alege un obiect', { arg: from, disabled: !x })}${button('refuse', 'Nu dau nimic', { cls: 'second', arg: from })}</div>`);
}

function turn() {
  const { me, turn: now } = view;
  if (me.asked.length) return asked(me.asked[0]);
  if (me.state === 'out') return frame(`${night()}<h1>Te uiți din întuneric.</h1><p>Nu mai joci, dar nici nu ai voie să le spui ce știi.</p>${waiting(`E rândul: ${nameById(now)}.`)}`);
  const x = picked();
  if (now !== me.id) {
    return frame(`${night()}<h1>Rândul: ${nameById(now)}.</h1>${told()}${doorBox()}
      <div class="stack"><b>Ai la tine</b>${hand({ still: true })}</div>
      ${alive() ? '<p>Spuneți-vă ce vă trebuie. Nu arătați telefonul.</p>' : '<p>Ești strigoi. Nu vorbi.</p>'}
      ${isHost() ? `<div class="push stack">${button('next', 'Treci la următorul', { cls: 'second' })}</div>` : ''}`);
  }
  if (!alive()) {
    return frame(`${night()}<h1>Strigoiule, e rândul tău.</h1><p>Dă un obiect cui vrei tu, fără să vorbești.</p>${hand()}
      ${people((n) => `Dau: ${n}. Cui?`, 'gift')}<div class="push stack">${button('pass', 'Nu dau nimic', { cls: 'second' })}</div>`);
  }
  const full = me.hand.length >= 4;
  const stuck = x?.kind === MASK;
  const drawText = me.offers.length ? 'Aștept răspunsul' : !full ? 'Trage un obiect' : !x ? 'Alege ce lași jos' : stuck ? 'Masca nu se lasă jos' : `Las: ${nameOf(x.kind)}. Trag altul`;
  return frame(`${night()}<h1>E rândul tău.</h1>${told()}${doorBox()}
    <div class="stack"><b>Ai la tine</b>${hand()}</div>
    ${me.canShut ? button('shut', 'Închide intrarea') : ''}
    ${people((n) => `Dau: ${n}. Cer ceva de la:`)}
    <div class="push stack">${button('draw', drawText, { cls: me.canShut ? 'second' : 'main', disabled: me.offers.length > 0 || (full && (!x || stuck)) })}</div>`);
}

function ring() {
  const { call } = view;
  if (call.all || call.mine) {
    return frame(`<div class="ringing">${figure('phone', { px: 9 })}</div><div class="stack mid"><h1>Număr ascuns</h1>
      <p>${call.all ? 'Sună toate telefoanele.' : refusing ? 'Pe el nu îl poți respinge.' : 'te sună'}</p></div>
      ${call.all ? '' : `<div class="push people">${button('refusecall', 'Respinge', { cls: 'second' })}${button('pickup', 'Răspunde')}</div>`}`);
  }
  return frame(`<div class="ringing">${figure('phone', { px: 9 })}</div><div class="stack mid"><h1>Sună un telefon.</h1><p>Îl caută pe cineva cu numele ${nameById(call.who)}. Tăceți toți.</p></div>`);
}
function demand() {
  const { call, settings } = view;
  if (!call.mine) {
    return frame(`<div class="mid">${figure('mask', { px: 9 })}</div><div class="stack mid"><h1>${nameById(call.who)} ascultă.</h1><p>Nu știți ce vrea de la voi. Pregătiți-vă.</p></div>`);
  }
  return frame(`<div class="mid">${figure('mask', { px: 7 })}</div><p class="quiet">Ține telefonul la ureche.</p>${tale()}
    ${settings.ban ? `<p class="no">Nu spune „${THINGS[call.kind].ban}”</p>` : ''}
    <div class="push stack">${button('hunt', 'Am înțeles, pornește timpul')}</div>`);
}
function hunt() {
  const { call, me, settings } = view;
  if (me.asked.length) return asked(me.asked[0]);
  if (!call.mine) {
    return frame(`<div class="clock" data-clock role="timer"></div><h1>${nameById(call.who)} are nevoie de ceva.</h1>${told()}
      <p>${alive() ? 'Ascultați ce cere. Când vă alege, dați-i obiectul potrivit.' : 'Dacă te alege, îi poți da un obiect. Nu vorbi.'}</p>${me.hand.length ? hand({ still: true }) : ''}`);
  }
  const have = me.hand.filter((x) => x.kind === call.kind).length;
  return frame(`<div class="clock" data-clock role="timer"></div><h1>Fă rost de ${THINGS[call.kind].two}</h1><p>Ai ${have} din 2.</p>
    ${settings.ban ? `<p class="no">Nu spune „${THINGS[call.kind].ban}”</p>` : ''}${told()}
    ${hand()}${people((n) => `Dau: ${n}. Cer de la:`)}`);
}
function check() {
  const { call, me, players } = view;
  const ban = THINGS[call.kind].ban;
  if (call.mine) return frame(`<h1>Ai făcut rost.</h1><p>Ceilalți hotărăsc acum dacă ai spus „${ban}”.</p>${waiting('Nu te certa cu ei. Încă.')}`);
  const wait = !alive() ? 'Hotărăsc cei vii.' : me.vote !== null ? `Au răspuns ${players.filter((p) => p.done).length}.` : '';
  return frame(`<h1>${nameById(call.who)} a spus „${ban}”?</h1><p>Era cuvântul interzis. Dacă mai mulți ziceți da, apelul e pierdut. Mai aveți <b data-clock></b>.</p>
    ${wait ? waiting(wait) : `<div class="push people">${button('heard', 'Da, l-am auzit', { cls: 'second', arg: 'yes' })}${button('heard', 'Nu')}</div>`}`);
}

function newsText(n) {
  const who = n.id && nameById(n.id);
  const mine = n.id === view.me.id;
  switch (n.how) {
    case 'saved': return ['candle', mine ? 'Ai scăpat.' : `${who} a scăpat.`, `Cu ${seconds(n.left)} rămase. Voia ${THINGS[n.kind].two}.`];
    case 'taken': return ['grave', mine ? 'Te-a luat.' : `${who} nu mai e printre voi.`,
      `${n.why === 'spoke' ? 'Cuvântul interzis a fost rostit.' : `Voia ${THINGS[n.kind].two}.`} ${view.settings.ghosts ? (mine ? 'Ești strigoi: nu mai ai voie să vorbești, dar poți da obiecte când îți vine rândul.' : 'De acum tace, dar vă poate da obiecte.') : (mine ? 'Ai ieșit din joc.' : 'A ieșit din joc.')}`];
    case 'shut-near': return ['padlock', `${DOORS[n.door].name}: închis.`, 'A încercat și nu a putut intra.'];
    case 'lit': return ['candle', mine ? 'Ai stins o lumânare.' : `${who} a stins o lumânare.`, `Era la voi: ${DOORS[n.door].name.toLowerCase()}. Nu v-a văzut.`];
    case 'dark': return ['mask', mine ? 'A intrat pe la tine.' : `A intrat pe la ${who}.`, `${DOORS[n.door].name}: deschis, și nicio lumânare de stins. ${mine ? 'Ai pierdut' : 'S-a pierdut'} tot ce era acolo.`];
    case 'masks': return ['mask', 'V-a văzut.', n.ids.length ? `${and(n.ids.map(nameById))}: cel puțin ${MASKS} măști. Toate obiectele s-au dus.` : `Nimeni nu avea ${MASKS} măști. De data asta.`];
    case 'caught': return ['mask', `${who} era de partea lui.`, 'Iese din joc. Mai aveți doar intrările de închis.'];
    case 'wrong': return ['grave', mine ? 'Te-au acuzat degeaba.' : `${who} era de partea voastră.`, `${mine ? 'Ai pierdut' : 'Pierde'} toate obiectele. Cel care minte e încă la masă.`];
    default: return ['mask', 'Nu v-ați înțeles.', 'Cel care minte e încă la masă.'];
  }
}
function news() {
  const [fig, title, text] = newsText(view.news);
  const { me, players } = view;
  return frame(`<div class="mid">${figure(fig, { px: 7 })}</div><h1>${title}</h1><p>${text}</p>${tale()}
    <div class="push stack">${me.ready ? `<p>Au citit ${players.filter((p) => p.done).length} din ${players.length}.</p>` : button('ready', 'Mai departe')}
    ${isHost() && me.ready ? button('next', 'Mergi fără să mai aștepți', { cls: 'second' }) : ''}</div>`);
}
function accuse() {
  const { me, players } = view;
  if (!alive()) return frame(`<h1>Cine îi deschide?</h1>${tale()}${waiting('Votează cei vii. Tu taci.')}`);
  return frame(`<h1>Cine îi deschide?</h1>${tale()}<p>Unul dintre voi e de partea lui. Dacă greșiți, cel acuzat își pierde obiectele. Mai aveți <b data-clock></b>.</p>
    <div class="pick">${players.filter((p) => p.id !== me.id && p.state !== 'out').map((p) => `
      <button class="person" data-act="accuse" data-arg="${p.id}" data-key="accuse${p.id}" aria-pressed="${me.vote === p.id}">${figure(p.state === 'ghost' ? 'grave' : 'citizen-priveghi', { px: 3.2 })}<span>${esc(p.name)}</span></button>`).join('')}</div>
    <button class="nobody" data-act="accuse" data-arg="nobody" data-key="accusenobody" aria-pressed="${me.vote === 'nobody'}">Pe nimeni</button>
    <p class="push quiet">Au votat ${players.filter((p) => p.done).length}.</p>`);
}

function result() {
  const { over, log, shut, doors, traitor, players } = view;
  const saved = log.filter((x) => x.how === 'saved');
  const close = saved.length ? saved.reduce((a, b) => (b.left < a.left ? b : a)) : null;
  const box = (title, text) => `<div class="lock"><b>${title}</b><span>${text}</span></div>`;
  const taken = log.filter((x) => x.how === 'taken').map((x) => nameById(x.id));
  return frame(`<h1>${over === 'win' ? 'Ați supraviețuit.' : 'A intrat în casă.'}</h1>${tale()}
    ${night()}
    ${over === 'win' ? '' : `<p>${doors - shut.length === 1 ? 'Mai era o singură intrare deschisă.' : `Mai erau ${doors - shut.length} intrări deschise.`}</p>`}
    ${traitor ? box('De partea lui', nameById(traitor)) : ''}
    ${taken.length ? box('I-a luat', and(taken)) : ''}
    ${close ? box('Cel mai aproape de moarte', `${nameById(close.id)}, cu ${seconds(close.left)} rămase`) : ''}
    <ul class="names">${players.map((p) => `<li>${figure(p.state === 'alive' ? 'citizen-priveghi' : 'grave', { px: 1.6 })}<span>${esc(p.name)}</span><span class="note">${many(log.filter((x) => x.how === 'shut' && x.id === p.id).length, 'intrare închisă', 'intrări închise')}</span></li>`).join('')}</ul>
    ${isHost() ? `<div class="push host">${button('start', 'Încă o noapte')}${button('lobby', 'Schimbă regulile sau jucătorii', { cls: 'second' })}</div>` : '<p class="push quiet">Gazda poate porni încă o noapte.</p>'}`);
}

function screen() {
  const { phase, me, players } = view;
  switch (phase) {
    case 'lobby': return table();
    case 'card': return frame(`<div class="stack"><h1>E noapte.</h1><p>${esc(me.name)}, asta e cartea ta. Nu o arăta nimănui.</p></div>${card()}
      <div class="push stack">${me.ready ? `<p>Așteptăm să-și vadă toți cartea: ${players.filter((p) => p.done).length} din ${players.length}.</p>` : button('ready', 'Am văzut, ascunde cartea', { disabled: !cardOpen })}
      ${isHost() && me.ready ? button('next', 'Începe fără să mai aștepți', { cls: 'second' }) : ''}</div>${tale()}`);
    case 'turn': return turn();
    case 'ring': return ring();
    case 'demand': return demand();
    case 'hunt': return hunt();
    case 'check': return check();
    case 'news': return news();
    case 'accuse': return accuse();
    default: return result();
  }
}

const ringsHere = (v) => v?.phase === 'ring' && (v.call.all || v.call.mine);
const set = (settings) => game.configure({ settings });
const send = (type, data) => { chosen = null; act(type, data); render(); };

addEventListener('pointerdown', wakeSounds); // soneria are nevoie de o atingere dinainte
openGame({
  id: 'apel',
  title: 'Apelul',
  titlePx: 7,
  welcome: `Sunteți închiși într-o cabană, iar afară e cineva care vă sună. Închideți toate intrările până nu vă ia pe rând. Pentru ${MIN_PLAYERS}-${MAX_PLAYERS} jucători.`,
  minPlayers: MIN_PLAYERS,
  Game,
  voice: new URL('./audio/', import.meta.url),
  line: (v, key) => [key, lineOf(key)],
  sounds: {
    card: { level: 0.12 }, turn: { level: 0.05 }, ring: { level: 0.02 }, demand: { level: 0.02 }, hunt: { level: 0.16 },
    check: { level: 0.05 }, news: { level: 0.12 }, accuse: { level: 0.12 }, over: { level: 0.1, bell: true },
  },
  screen,
  cardFront,
  cardBack: () => 'mask',
  seatFigure: () => figure('citizen-priveghi', { px: 1.6 }),
  dark: (v) => ['ring', 'demand', 'hunt'].includes(v.phase) || (v.phase === 'news' && ['taken', 'dark'].includes(v.news.how)) || (v.phase === 'over' && v.over !== 'win'),
  canPeek: (v) => v.traitorIn && v.phase === 'turn' && v.me.state !== 'out',
  buzz: (v, was) => (ringsHere(v) && !ringsHere(was)) || (v.turn === v.me.id && was.turn !== v.me.id) || v.me.asked.length > was.me.asked.length,
  sound(v, was) {
    if (v?.phase !== was?.phase) { chosen = null; refusing = false; }
    if (v && !v.me.hand.some((x) => x.id === chosen)) chosen = null;
    if (ringsHere(v)) { if (!ringsHere(was)) ringing(); }
    else if (v?.phase === 'hunt') { if (was?.phase !== 'hunt' && (v.call.mine || isHost())) countdown(v.left ?? HUNT_MS); }
    else quiet();
  },
  actions: {
    choose(id) { chosen = chosen === Number(id) ? null : Number(id); render(); },
    draw() { send('draw', { item: chosen }); },
    shut() { send('shut'); },
    offer(to) { send('offer', { to, item: chosen }); },
    gift(to) { send('gift', { to, item: chosen }); },
    pass() { send('pass'); },
    cancel(to) { send('cancel', { to }); },
    answer(from) { send('answer', { from, item: chosen }); },
    refuse(from) { send('answer', { from }); },
    refusecall() { refusing = true; render(); },
    pickup() { act('pickup'); },
    hunt() { act('hunt'); },
    heard(yes) { act('heard', { yes: !!yes }); },
    accuse(target) { act('accuse', { target }); },
    lobby() { game.toLobby(); },
    toggle(key) { set({ [key]: !view.settings[key] }); },
    pace(p) { set({ pace: p }); },
  },
});
