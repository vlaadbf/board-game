// Regulile jocului. Rulează doar pe telefonul gazdei; ceilalți primesc din
// viewFor() exact cât au voie să vadă.
import { mostVoted, Seats, shuffle } from '../shared/seats.js';

export const MIN_PLAYERS = 4;
const NIGHT_MS = 90000;
const NIGHT_MIN_MS = 26000; // noaptea nu se termină înainte să apuce povestitorul să vorbească
const VOTE_MS = 90000;

export const autoKillers = (n) => (n < 7 ? 1 : n < 11 ? 2 : n < 15 ? 3 : 4);
export const maxKillers = (n) => Math.max(1, Math.floor((n - 1) / 2));

export class Game extends Seats {
  constructor(options) {
    super(options, {
      round: 0, story: 'priveghi',
      settings: { killers: 0, doctor: true, cop: true, dayMin: 3, together: true },
      picks: {}, locked: {}, checks: {}, lastSave: null, last: null, winner: null,
    });
  }
  seat() { return { alive: true, role: null, ready: false }; }
  get alive() { return this.s.players.filter((p) => p.alive); }

  apply(id, a) {
    const p = this.player(id);
    if (!p) return false;
    const { phase, locked, picks } = this.s;
    if (a.type === 'ready' && phase === 'roles') { p.ready = true; return true; }
    if (a.type === 'leave' && phase === 'lobby' && id !== this.s.hostId) {
      this.s.players = this.s.players.filter((x) => x !== p);
      return true;
    }
    if (!p.alive || locked[id] || (phase !== 'night' && phase !== 'vote')) return false;
    if (a.type === 'pick' && this.canPick(p, a.target)) { picks[id] = a.target; return true; }
    if (a.type === 'lock' && picks[id]) {
      locked[id] = true;
      if (phase === 'night' && p.role === 'cop') {
        const t = this.player(picks[id]);
        (this.s.checks[id] ||= []).push({ round: this.s.round, target: t.id, killer: t.role === 'killer' });
      }
      return true;
    }
    return false;
  }
  canPick(p, target) {
    if (this.s.phase === 'vote' && target === 'nobody') return true;
    const t = this.player(target);
    if (!t || !t.alive) return false;
    if (this.s.phase === 'night' && p.role === 'doctor') return target !== this.s.lastSave;
    if (this.s.phase === 'night' && p.role === 'killer') return t.role !== 'killer';
    return target !== p.id;
  }

  // --- comenzile gazdei
  configure(patch) {
    if (this.s.phase !== 'lobby') return;
    if (patch.story) this.s.story = patch.story;
    Object.assign(this.s.settings, patch.settings);
    this.changed();
  }
  killerCount() {
    const n = this.s.players.length;
    return Math.min(this.s.settings.killers || autoKillers(n), maxKillers(n));
  }
  start() {
    const n = this.s.players.length;
    if (this.s.phase !== 'lobby' || n < MIN_PLAYERS) return;
    const { doctor, cop } = this.s.settings;
    const deck = [...Array(this.killerCount()).fill('killer'), ...(doctor ? ['doctor'] : []), ...(cop ? ['cop'] : [])];
    while (deck.length < n) deck.push('citizen');
    const cards = shuffle(deck, this.rnd);
    this.s.players.forEach((p, i) => Object.assign(p, { role: cards[i], alive: true, ready: false }));
    Object.assign(this.s, { round: 0, checks: {}, lastSave: null, last: null, winner: null });
    this.enter('intro', 'intro');
    this.changed();
  }
  next() { // butonul de continuare al gazdei
    const { phase } = this.s;
    if (phase === 'intro') this.enter('roles');
    else if (phase === 'dawn') this.s.winner ? this.finish() : this.enter('day', null, this.s.settings.dayMin * 60000);
    else if (phase === 'day') this.enter('vote', 'vote', VOTE_MS);
    else if (phase === 'verdict') this.s.winner ? this.finish() : this.nightfall();
    else if (phase === 'roles') this.nightfall();
    else if (phase === 'night') this.resolveNight();
    else if (phase === 'vote') this.resolveVote();
    else return;
    this.changed();
  }
  moreTime() {
    if (this.s.phase !== 'day') return;
    this.s.deadline = Math.max(this.s.deadline, this.now()) + 60000;
    this.changed();
  }
  toLobby() {
    for (const p of this.s.players) Object.assign(p, { alive: true, role: null, ready: false });
    Object.assign(this.s, { winner: null, last: null, checks: {} });
    this.enter('lobby');
    this.changed();
  }

  // --- desfășurarea
  enter(phase, line, ms = 0) {
    Object.assign(this.s, { phase, picks: {}, locked: {}, since: this.now(), deadline: ms ? this.now() + ms : null });
    this.s.narr = null;
    this.narrate(line);
  }
  nightfall() {
    this.s.round++;
    this.enter('night', this.s.round === 1 ? 'night1' : 'night2', NIGHT_MS);
  }
  finish() { this.enter('end', this.s.winner === 'town' ? 'winTown' : 'winKillers'); }

  advance() {
    const { phase, locked } = this.s;
    const waiting = (ps) => ps.filter((p) => !this.isAway(p.id));
    if (phase === 'roles' && waiting(this.s.players).every((p) => p.ready)) { this.nightfall(); return true; }
    const done = waiting(this.alive).every((p) => locked[p.id]);
    const late = this.s.deadline && this.now() >= this.s.deadline;
    if (phase === 'night' && (late || (done && this.now() - this.s.since >= NIGHT_MIN_MS))) { this.resolveNight(); return true; }
    if (phase === 'vote' && (late || done)) { this.resolveVote(); return true; }
    return false;
  }
  resolveNight() {
    const { picks } = this.s;
    const of = (role) => this.alive.filter((p) => p.role === role && picks[p.id]).map((p) => picks[p.id]);
    const targets = mostVoted(of('killer'));
    const target = targets[Math.floor(this.rnd() * targets.length)];
    const [saved] = of('doctor');
    this.s.lastSave = saved || null;
    const victim = target && target !== saved ? this.player(target) : null;
    if (victim) victim.alive = false;
    this.settle();
    this.enter('dawn', victim ? `dawnDeath${1 + (this.s.round + 1) % 2}` : 'dawnSaved');
    this.s.last = { out: victim?.id || null };
  }
  resolveVote() {
    const { picks, locked } = this.s;
    const votes = Object.fromEntries(this.alive.filter((p) => locked[p.id]).map((p) => [p.id, picks[p.id]]));
    const top = mostVoted(Object.values(votes));
    const out = top.length === 1 && top[0] !== 'nobody' ? this.player(top[0]) : null;
    if (out) out.alive = false;
    this.settle();
    this.enter('verdict', !out ? 'outNobody' : out.role === 'killer' ? 'outKiller' : 'outInnocent');
    this.s.last = { out: out?.id || null, votes };
  }
  settle() {
    const killers = this.alive.filter((p) => p.role === 'killer').length;
    if (!killers) this.s.winner = 'town';
    else if (killers >= this.alive.length - killers) this.s.winner = 'killers';
  }

  // --- ce vede un jucător
  viewFor(id) {
    const s = this.s;
    const me = this.player(id);
    const over = s.phase === 'end';
    const mates = me.role === 'killer';
    const showVotes = s.phase === 'vote';
    return {
      rev: s.rev, ack: s.acks[id] || 0, phase: s.phase, round: s.round, story: s.story, hostId: s.hostId,
      settings: s.settings, killerCount: this.killerCount(), narr: s.narr,
      left: s.deadline ? Math.max(0, s.deadline - this.now()) : null, age: this.now() - s.since,
      me: { id, name: me.name, alive: me.alive, role: me.role, ready: me.ready, pick: s.picks[id] || null, locked: !!s.locked[id] },
      players: s.players.map((p) => ({
        id: p.id, name: p.name, alive: p.alive, away: this.isAway(p.id),
        role: over || !p.alive || (!me.alive && s.phase !== 'lobby') || (mates && p.role === 'killer') ? p.role : null,
        vote: showVotes && s.locked[p.id] ? s.picks[p.id] : null,
        matePick: mates && s.phase === 'night' && p.role === 'killer' && p.id !== id ? s.picks[p.id] || null : null,
        done: s.phase === 'roles' ? p.ready : s.phase === 'vote' ? !!s.locked[p.id] : false,
      })),
      doneCount: s.phase === 'night' ? this.alive.filter((p) => s.locked[p.id]).length : null,
      checks: me.role === 'cop' ? s.checks[id] || [] : [],
      cannotSave: me.role === 'doctor' ? s.lastSave : null,
      last: s.last,
      // câștigătorul se anunță abia la final, după ce s-a citit ultima replică
      winner: over ? s.winner : null,
      final: !!s.winner,
    };
  }
}
