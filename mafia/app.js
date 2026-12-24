import { figure, roleFigure } from '../shared/stitch.js';
import { button, card, cardOpen, esc, frame, game, hostBar, isHost, lobby, many, openGame, person, stepper, taleText, toggle, view } from '../shared/table.js';
import { stop } from '../shared/narrator.js';
import { autoKillers, Game, maxKillers, MIN_PLAYERS } from './engine.js';
import { STORIES, storyById } from './stories.js';

const cap = (s) => s[0].toUpperCase() + s.slice(1);

function table() {
  const { settings, story } = view;
  const chosen = storyById(story);
  return lobby({
    guest: `Așteptăm ca gazda să înceapă. Povestea aleasă: <b>${chosen.title}</b>.`,
    rules: `<div class="stack"><h2>Povestea</h2><div class="stories">${STORIES.map((s) => `<button class="story" data-act="story" data-arg="${s.id}" data-key="story${s.id}" aria-pressed="${s.id === story}">${figure(`story-${s.id}`, { px: 3 })}<span><b>${s.title}</b>${s.pitch}</span></button>`).join('')}</div></div>
    <div><h2>Regulile</h2>
      ${stepper('killers', chosen.roles.killer.plural, view.killerCount + (settings.killers ? '' : ' auto'), 'Mai puțini', 'Mai mulți')}
      ${['doctor', 'cop'].map((r) => toggle(r, chosen.roles[r].name, settings[r], 'Joacă', 'Nu joacă')).join('')}
      ${stepper('minutes', 'Minute de discuție', settings.dayMin, 'Mai puține minute', 'Mai multe minute')}
    </div>`,
  });
}

function cardFront({ me, story, players }) {
  const r = storyById(story).roles[me.role];
  const mates = players.filter((p) => p.role === 'killer' && p.id !== me.id).map((p) => esc(p.name));
  return `${roleFigure(me.role, story, { px: 10 })}<h1>${r.name}</h1><span>${r.does}</span>
    ${me.role === 'killer' && mates.length ? `<span>Ești împreună cu <b>${mates.join(', ')}</b>.</span>` : ''}`;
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

const tale = () => taleText(storyById(view.story).lines[view.narr.key]);
function fate() {
  const p = person(view.last.out);
  if (!p) return '';
  // numele apare după ce povestitorul își termină, cât de cât, replica
  const delay = view.phase === 'dawn' ? 13000 : 4000;
  return `<div class="fate late" style="animation-delay:${Math.round((delay - view.age) / 100) / 10}s">${roleFigure(p.role, view.story, { px: 4 })}<div><h1>${esc(p.name)}</h1><span>${roleName(p)}</span></div></div>`;
}

function vote() {
  const { me } = view;
  const count = (id) => view.players.filter((p) => p.vote === id).map((p) => esc(p.name));
  const mark = (p) => { const by = count(p.id); return by.length ? `<span class="votes" aria-label="${many(by.length, 'vot', 'voturi')}">${by.length}</span><span class="mark">${by.join(', ')}</span>` : ''; };
  const pick = me.pick === 'nobody' ? 'nimeni' : me.pick && esc(person(me.pick).name);
  const none = count('nobody');
  const done = view.players.filter((p) => p.alive && p.done).length;
  const total = view.players.filter((p) => p.alive).length;
  return frame(`${taleText(storyById(view.story).lines.vote)}
    <p>Au votat ${done} din ${total}. Mai sunt <b data-clock></b>.</p>
    ${people(mark, { off: (p) => !me.alive || p.id === me.id })}
    <button class="nobody" data-act="pick" data-arg="nobody" data-key="picknobody" aria-pressed="${me.pick === 'nobody'}" ${me.alive && !me.locked ? '' : 'disabled'}>Pe nimeni${none.length ? ` (${none.length})` : ''}</button>
    <div class="push stack">${!me.alive ? '<p>Ai ieșit din joc, deci nu mai votezi.</p>' : me.locked ? `<p>Ai votat: <b>${pick}</b>.</p>` : button('lock', pick ? `Votez: ${pick}` : 'Alege pe cineva', { disabled: !pick })}</div>`);
}

function screen() {
  const { phase, me } = view;
  const story = storyById(view.story);
  switch (phase) {
    case 'lobby': return table();
    case 'intro': return frame(`${figure(`story-${story.id}`, { px: 8 })}<div><h1>${story.title}</h1><p class="quiet">${story.place}</p></div>${tale()}${hostBar(button('next', 'Împarte cărțile'))}`);
    case 'roles': {
      const done = view.players.filter((p) => p.done).length;
      return frame(`<p>${esc(me.name)}, asta e cartea ta. Nu o arăta nimănui.</p>${card()}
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

openGame({
  id: 'mafia',
  title: 'Mafia',
  titlePx: 9,
  welcome: 'Stingeți lumina. Unul deschide masa, ceilalți intră cu un cod. Fiecare își ține cartea pe telefonul lui.',
  minPlayers: MIN_PLAYERS,
  Game,
  voice: new URL('./audio/', import.meta.url),
  line: (v, key) => [`${v.story}/${key}`, storyById(v.story).lines[key]],
  sounds: {
    intro: { level: 0.16 }, roles: { level: 0.1 }, night: { level: 0.2, night: true }, dawn: { level: 0.07, bell: true },
    vote: { level: 0.08 }, verdict: { level: 0.12, bell: true }, end: { level: 0.1 },
  },
  screen,
  cardFront,
  cardBack: (v) => `story-${v.story}`,
  seatFigure: () => roleFigure('citizen', view.story, { px: 1.6 }),
  // Fiecare om pierdut mai destramă puțin cusătura.
  fray: (v) => 0.1 + 0.9 * (v.players.filter((p) => !p.alive).length / v.players.length),
  dark: (v) => v.phase === 'night',
  canPeek: (v) => !['roles', 'intro', 'end'].includes(v.phase) && v.me.alive,
  buzz: (v, was) => v.phase !== was.phase && ['dawn', 'vote'].includes(v.phase),
  actions: {
    story(id) { stop(); game.configure({ story: id }); },
    toggle(role) { game.configure({ settings: { [role]: !view.settings[role] } }); },
    minutes(d) { game.configure({ settings: { dayMin: Math.min(10, Math.max(1, view.settings.dayMin + Number(d))) } }); },
    killers(d) {
      const n = view.players.length;
      const next = Math.min(maxKillers(n), Math.max(1, view.killerCount + Number(d)));
      game.configure({ settings: { killers: next === autoKillers(n) ? 0 : next } });
    },
    again() { game.toLobby(); },
  },
});
