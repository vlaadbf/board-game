import { figure } from '../shared/stitch.js';
import { act, actions, button, card, cardOpen, esc, frame, game, hostBar, isHost, lobby, many, openGame, person, stepper, taleText, toggle, view } from '../shared/table.js';
import { autoImpostors, Game, GUESS_MAX, maxImpostors, MIN_PLAYERS } from './engine.js';
import { LINES } from './lines.js';
import { CATEGORIES } from './words.js';

const HOODED = 'citizen-priveghi';
const tale = () => taleText(LINES[view.narr.key]);
const several = () => view.impostorCount > 1;

function table() {
  const { settings, players } = view;
  const scored = players.some((p) => p.score);
  return lobby({
    guest: 'Așteptăm ca gazda să împartă cărțile. Toți primiți același cuvânt secret, în afară de impostor.',
    rules: `<div><h2>Regulile</h2>
      ${stepper('impostors', 'Impostori', view.impostorCount + (settings.impostors ? '' : ' auto'), 'Mai puțini', 'Mai mulți')}
      ${stepper('laps', 'Ture de indicii', settings.laps, 'Mai puține ture', 'Mai multe ture')}
      ${stepper('minutes', 'Minute de discuție', settings.talkMin, 'Mai puține minute', 'Mai multe minute')}
      ${toggle('hint', 'Impostorul vede categoria', settings.hint, 'Da', 'Nu')}</div>
    <div class="stack"><h2>Cuvinte din</h2><div class="chips">${CATEGORIES.map((c) =>
      `<button data-act="category" data-arg="${c.id}" data-key="category${c.id}" aria-pressed="${!settings.off.includes(c.id)}">${c.name}</button>`).join('')}</div></div>
    ${scored ? `<div class="stack"><h2>Punctele de până acum</h2>${scores()}${button('clear', 'Șterge punctele', { cls: 'second' })}</div>` : ''}`,
  });
}

// Cele două cărți arată la fel de la distanță, ca vecinul să nu te ghicească
// după culoare sau desen.
function cardFront({ me }) {
  const others = several() ? ` Sunt ${view.impostorCount} impostori la masă.` : '';
  return `${figure('candle', { px: 6 })}
    <span>${me.category ? esc(me.category) : 'Categoria e ascunsă'}</span>
    <h1>${me.impostor ? 'Impostor' : esc(me.word)}</h1>
    <span>${me.impostor ? 'Nu știi cuvântul. Ascultă și prefă-te.' : 'Acesta e cuvântul. Nu îl rosti.'}${others}</span>`;
}

function clues() {
  const { order, turn, lap, settings, me } = view;
  const now = person(order[turn]);
  const mine = now?.id === me.id;
  const name = now ? esc(now.name) : 'Cineva plecat';
  return frame(`<p>Tura ${lap} din ${settings.laps}</p>
    <div class="stack"><h1>${mine ? 'E rândul tău.' : `Vorbește ${name}.`}</h1>
    <p class="tale">${mine ? 'Spune cu voce tare un singur cuvânt care se leagă de cel secret.' : 'Ascultă cuvântul și ține-l minte.'}</p></div>
    <ol class="names order">${order.map((id, i) => {
      const p = person(id);
      return p ? `<li ${i === turn ? 'aria-current="step"' : ''} class="${i < turn ? 'said' : ''}"><span>${esc(p.name)}</span><span class="note">${i < turn ? 'a vorbit' : i === turn ? 'acum' : p.away ? 'fără semnal' : ''}</span></li>` : '';
    }).join('')}</ol>
    <div class="push stack">${mine ? button('said', 'Am spus') : isHost() ? button('next', 'Treci la următorul', { cls: 'second' }) : ''}</div>`);
}

function vote() {
  const { me, players } = view;
  const pick = me.pick && esc(person(me.pick)?.name || '');
  return frame(`<h1>Cine e impostorul?</h1>${tale()}
    <p>Au votat ${players.filter((p) => p.done).length} din ${players.length}. Mai sunt <b data-clock></b>. La egalitate, impostorul scapă.</p>
    <div class="pick">${players.filter((p) => p.id !== me.id).map((p) => `
      <button class="person" data-act="pick" data-arg="${p.id}" data-key="pick${p.id}" aria-pressed="${me.pick === p.id}" ${me.locked ? 'disabled' : ''}>${figure(HOODED, { px: 3.4 })}<span>${esc(p.name)}</span></button>`).join('')}</div>
    <div class="push stack">${me.locked ? `<p>Ai votat: <b>${pick}</b>. Voturile se văd la sfârșit.</p>` : button('lock', pick ? `Votez: ${pick}` : 'Alege pe cineva', { disabled: !pick })}</div>`);
}

function guess() {
  const { me, last } = view;
  const caught = esc(person(last.out).name);
  if (last.out !== me.id) {
    return frame(`${figure('mask', { px: 8 })}<h1>${caught} purta masca.</h1>${tale()}<p>Mai are o șansă să ghicească: <b data-clock></b>. Nu spuneți nimic.</p>`);
  }
  return frame(`<h1>Te-au prins. Care era cuvântul?</h1><p>Dacă îl știi, scrie-l și câștigi. Mai ai <b data-clock></b>.</p>
    ${me.category ? `<p>Categoria: <b>${esc(me.category)}</b></p>` : ''}
    <form class="stack" data-act="guess">
      <label for="guess">Cuvântul</label>
      <input id="guess" name="guess" type="text" data-key="guess" data-input="draft" maxlength="${GUESS_MAX}" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" ${me.locked ? 'disabled' : ''}>
      <p class="quiet">Merge și fără diacritice, la plural sau cu o mică greșeală.</p>
      <button class="main" ${me.locked ? 'disabled' : ''}>Acesta e cuvântul</button>
    </form>`);
}

function scores() {
  const points = view.last?.points || {};
  const list = [...view.players].sort((a, b) => b.score - a.score);
  return `<ul class="names">${list.map((p) => `<li>${figure(p.impostor ? 'mask' : HOODED, { px: 1.6 })}<span>${esc(p.name)}</span>
    <span class="note">${points[p.id] ? `+${points[p.id]} ` : ''}<b class="score">${p.score}</b></span></li>`).join('')}</ul>`;
}

function result() {
  const { last, me, players } = view;
  const guilty = players.filter((p) => p.impostor).map((p) => esc(p.name)).join(' și ');
  const title = { found: 'Impostorul a pierdut', stolen: 'Impostorul a ghicit', escaped: 'Impostorul a scăpat', tie: 'Impostorul a scăpat' }[last.how];
  const out = person(last.out);
  const why = {
    found: last.guess ? `A fost prins și a scris „${esc(last.guess)}”.` : 'A fost prins și nu a scris niciun cuvânt.',
    stolen: `A fost prins, dar a scris „${esc(last.guess || '')}”.`,
    escaped: `Ați ales pe altcineva: ${out ? esc(out.name) : ''}.`,
    tie: 'Voturile au ieșit la egalitate.',
  }[last.how];
  const votes = players.filter((p) => person(last.votes[p.id])).map((p) => `<li><span>${esc(p.name)}</span><span class="note">a ales pe ${esc(person(last.votes[p.id]).name)}</span></li>`).join('');
  // numele și cuvântul apar după prima frază a povestitorului
  return frame(`<h1>${title}</h1>${tale()}
    <div class="fate late" style="animation-delay:${Math.round((3500 - view.age) / 100) / 10}s">${figure('mask', { px: 4 })}<div class="stack"><div><span>${several() ? 'Impostorii' : 'Impostorul'}</span><h1>${guilty}</h1></div><div><span>Cuvântul</span><h2>${esc(me.word)}</h2></div></div></div>
    <p>${why}</p>
    <div><h2>Puncte</h2>${scores()}<p class="quiet">Un vot bun aduce 1 punct. Impostorul care câștigă ia 2.</p></div>
    ${votes ? `<div><h2>Cum s-a votat</h2><ul class="names">${votes}</ul></div>` : ''}
    ${isHost() ? `<div class="push host">${button('start', 'Încă o rundă')}${button('lobby', 'Schimbă regulile sau jucătorii', { cls: 'second' })}</div>` : '<p class="push quiet">Gazda poate porni încă o rundă.</p>'}`);
}

function screen() {
  const { phase, me, players } = view;
  switch (phase) {
    case 'lobby': return table();
    case 'card': return frame(`<div class="stack"><h1>Runda ${view.round}</h1><p>${esc(me.name)}, asta e cartea ta. Nu o arăta nimănui.</p></div>${card()}
      <div class="push stack">${me.ready ? `<p>Așteptăm să-și vadă toți cartea: ${players.filter((p) => p.done).length} din ${players.length}.</p>` : button('ready', 'Am văzut, ascunde cartea', { disabled: !cardOpen })}
      ${isHost() && me.ready ? button('next', 'Începe fără să mai aștepți', { cls: 'second' }) : ''}</div>${tale()}`);
    case 'clues': return clues();
    case 'talk': return frame(`<h1>Cine se preface?</h1><div class="clock" data-clock role="timer"></div>${tale()}
      ${several() ? `<p>La masă sunt ${many(view.impostorCount, 'impostor', 'impostori')}. E destul să prindeți unul.</p>` : ''}${hostBar(button('next', 'Treceți la vot'), button('more', 'Încă un minut', { cls: 'second' }))}`);
    case 'vote': return vote();
    case 'guess': return guess();
    default: return result();
  }
}

const set = (settings) => game.configure({ settings });
const within = (min, max, n) => Math.min(max, Math.max(min, n));
const myTurn = (v) => v.phase === 'clues' && v.order[v.turn] === v.me.id;

openGame({
  id: 'impostor',
  title: 'Impostorul',
  titlePx: 5.5,
  welcome: 'Toți primesc același cuvânt secret, în afară de unul. Fiecare spune un indiciu, apoi votați cine se preface.',
  minPlayers: MIN_PLAYERS,
  Game,
  voice: new URL('./audio/', import.meta.url),
  line: (v, key) => [key, LINES[key]],
  sounds: {
    card: { level: 0.12 }, clues: { level: 0.05 }, talk: { level: 0.05 }, vote: { level: 0.12 },
    guess: { level: 0.2, night: true }, result: { level: 0.1, bell: true },
  },
  screen,
  cardFront,
  cardBack: () => 'mask',
  seatFigure: () => figure(HOODED, { px: 1.6 }),
  dark: (v) => v.phase === 'guess',
  canPeek: (v) => !['card', 'guess', 'result'].includes(v.phase),
  buzz: (v, was) => (myTurn(v) && !myTurn(was)) || (v.phase !== was.phase && ['vote', 'guess'].includes(v.phase)),
  actions: {
    said() { act('said'); },
    draft(target) { act('pick', { target }); },
    guess(_, form) {
      const target = form.elements.guess.value.trim();
      if (!target) { form.elements.guess.focus(); return; }
      act('pick', { target });
      actions.lock();
    },
    lobby() { game.toLobby(); },
    clear() { game.clearScores(); },
    toggle(key) { set({ [key]: !view.settings[key] }); },
    laps(d) { set({ laps: within(1, 3, view.settings.laps + Number(d)) }); },
    minutes(d) { set({ talkMin: within(1, 10, view.settings.talkMin + Number(d)) }); },
    impostors(d) {
      const n = view.players.length;
      const next = within(1, maxImpostors(n), view.impostorCount + Number(d));
      set({ impostors: next === autoImpostors(n) ? 0 : next });
    },
    category(id) {
      const { off } = view.settings;
      const next = off.includes(id) ? off.filter((x) => x !== id) : [...off, id];
      if (next.length < CATEGORIES.length) set({ off: next }); // măcar una rămâne
    },
  },
});
