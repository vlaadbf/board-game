// Regulile Impostorului. Rulează doar pe telefonul gazdei; ceilalți primesc din
// viewFor() exact cât au voie să vadă.
import { mostVoted, Seats, shuffle } from '../shared/seats.js';
import { CATEGORIES } from './words.js';

export const MIN_PLAYERS = 3;
export const GUESSES = 8;
const VOTE_MS = 90000;
const GUESS_MS = 60000;
const SKIP_MS = 700; // gazda și cel care vorbește pot apăsa deodată

export const autoImpostors = (n) => (n < 8 ? 1 : n < 13 ? 2 : 3);
export const maxImpostors = (n) => Math.max(1, Math.floor((n - 1) / 3));

export class Game extends Seats {
  constructor(options) {
    super(options, {
      round: 0, settings: { impostors: 0, laps: 2, talkMin: 2, hint: true, off: [], together: true },
      word: null, category: null, impostors: [], order: [], turn: 0, used: [],
      picks: {}, locked: {}, options: [], last: null,
    });
  }
  seat() { return { score: 0, ready: false }; }
  isImpostor(id) { return this.s.impostors.includes(id); }

  // --- acțiuni de la jucători
  apply(id, a) {
    const p = this.player(id);
    if (!p) return false;
    const { phase, picks, locked } = this.s;
    if (a.type === 'leave' && phase === 'lobby' && id !== this.s.hostId) {
      this.s.players = this.s.players.filter((x) => x !== p);
      return true;
    }
    if (a.type === 'ready' && phase === 'card') { p.ready = true; return true; }
    if (a.type === 'said' && phase === 'clues' && this.speaker() === id) { this.pass(); return true; }
    if (locked[id] || !this.canPick(id)) return false;
    if (a.type === 'pick' && this.choices(id).includes(a.target)) { picks[id] = a.target; return true; }
    if (a.type === 'lock' && picks[id]) { locked[id] = true; return true; }
    return false;
  }
  canPick(id) { return this.s.phase === 'vote' || (this.s.phase === 'guess' && id === this.s.last.out); }
  choices(id) {
    return this.s.phase === 'guess' ? this.s.options : this.s.players.map((p) => p.id).filter((x) => x !== id);
  }

  // --- comenzile gazdei
  configure({ settings }) {
    if (this.s.phase !== 'lobby') return;
    Object.assign(this.s.settings, settings);
    this.changed();
  }
  impostorCount() {
    const n = this.s.players.length;
    return Math.min(this.s.settings.impostors || autoImpostors(n), maxImpostors(n));
  }
  start() {
    const { s } = this;
    if (!['lobby', 'result'].includes(s.phase) || s.players.length < MIN_PLAYERS) return;
    this.draw();
    const ids = s.players.map((p) => p.id);
    s.impostors = shuffle(ids, this.rnd).slice(0, this.impostorCount());
    s.order = shuffle(ids, this.rnd);
    s.turn = 0;
    s.last = null;
    for (const p of s.players) p.ready = false;
    s.round++;
    this.enter('card', s.round === 1 ? 'intro' : this.variant('again'));
    this.changed();
  }
  next() { // butonul de continuare al gazdei
    const { phase } = this.s;
    if (phase === 'card') this.enter('clues', this.variant('clues'));
    else if (phase === 'clues') {
      if (this.now() - this.s.since < SKIP_MS) return;
      this.pass();
    } else if (phase === 'talk') this.enter('vote', this.variant('vote'), VOTE_MS);
    else return;
    this.changed();
  }
  moreTime() {
    if (this.s.phase !== 'talk') return;
    this.s.deadline = Math.max(this.s.deadline, this.now()) + 60000;
    this.changed();
  }
  toLobby() {
    if (this.s.phase !== 'result') return;
    this.enter('lobby');
    this.changed();
  }
  clearScores() {
    for (const p of this.s.players) p.score = 0;
    this.changed();
  }

  // --- desfășurarea
  variant(key) { return `${key}${1 + this.s.round % 2}`; }
  enter(phase, line, ms = 0) {
    Object.assign(this.s, { phase, picks: {}, locked: {}, since: this.now(), deadline: ms ? this.now() + ms : null, narr: null });
    this.narrate(line);
  }
  // Un cuvânt nou; se repetă doar după ce s-au jucat toate cele alese.
  draw() {
    const { s } = this;
    const open = CATEGORIES.filter((c) => !s.settings.off.includes(c.id));
    const all = (open.length ? open : CATEGORIES).flatMap((c) => c.words.map((word) => ({ word, category: c })));
    let left = all.filter((x) => !s.used.includes(x.word));
    if (!left.length) {
      s.used = s.used.filter((w) => !all.some((x) => x.word === w));
      left = all.filter((x) => x.word !== s.word);
    }
    const { word, category } = left[Math.floor(this.rnd() * left.length)];
    const others = shuffle(category.words.filter((w) => w !== word), this.rnd).slice(0, GUESSES - 1);
    Object.assign(s, { word, category: category.name, options: shuffle([word, ...others], this.rnd) });
    s.used.push(word);
  }
  speaker() { return this.s.order[this.s.turn % this.s.order.length]; }
  pass() {
    const { s } = this;
    s.turn++;
    s.since = this.now();
    if (s.turn >= s.order.length * s.settings.laps) this.enter('talk', this.variant('talk'), s.settings.talkMin * 60000);
  }
  advance() {
    const { phase, locked, deadline } = this.s;
    const here = this.s.players.filter((p) => !this.isAway(p.id));
    const late = deadline && this.now() >= deadline;
    if (phase === 'card' && here.every((p) => p.ready)) { this.enter('clues', this.variant('clues')); return true; }
    if (phase === 'vote' && (late || here.every((p) => locked[p.id]))) { this.resolveVote(); return true; }
    if (phase === 'guess' && (late || locked[this.s.last.out])) { this.resolveGuess(); return true; }
    return false;
  }
  // La expirarea timpului contează și alegerile neconfirmate.
  resolveVote() {
    const votes = { ...this.s.picks };
    const first = mostVoted(Object.values(votes));
    const out = first.length === 1 ? first[0] : null;
    this.s.last = { out, votes };
    if (out && this.isImpostor(out)) this.enter('guess', 'guess', GUESS_MS);
    else this.finish(out ? 'escaped' : 'tie');
  }
  resolveGuess() {
    const guess = this.s.picks[this.s.last.out] || null;
    this.s.last.guess = guess;
    this.finish(guess === this.s.word ? 'stolen' : 'found');
  }
  finish(how) {
    const { last } = this.s;
    last.how = how;
    last.points = {};
    for (const p of this.s.players) {
      const won = this.isImpostor(p.id) ? (how === 'found' ? 0 : 2) : +this.isImpostor(last.votes[p.id]);
      last.points[p.id] = won;
      p.score += won;
    }
    this.enter('result', how === 'tie' ? 'tie' : this.variant(how));
  }

  // --- ce vede un jucător
  viewFor(id) {
    const { s } = this;
    const me = this.player(id);
    const over = s.phase === 'result';
    const dealt = s.phase !== 'lobby';
    const impostor = dealt && this.isImpostor(id);
    return {
      rev: s.rev, ack: s.acks[id] || 0, phase: s.phase, round: s.round, hostId: s.hostId,
      settings: s.settings, impostorCount: this.impostorCount(), narr: s.narr,
      left: s.deadline ? Math.max(0, s.deadline - this.now()) : null, age: this.now() - s.since,
      me: {
        id, name: me.name, ready: me.ready, impostor, pick: s.picks[id] || null, locked: !!s.locked[id],
        word: dealt && (over || !impostor) ? s.word : null,
        category: dealt && (over || !impostor || s.settings.hint) ? s.category : null,
      },
      players: s.players.map((p) => ({
        id: p.id, name: p.name, away: this.isAway(p.id), score: p.score,
        done: s.phase === 'card' ? p.ready : s.phase === 'vote' ? !!s.locked[p.id] : false,
        impostor: over ? this.isImpostor(p.id) : null,
      })),
      order: dealt ? s.order : [],
      lap: dealt ? Math.floor(s.turn / s.order.length) + 1 : 0,
      turn: dealt ? s.turn % s.order.length : 0,
      options: s.phase === 'guess' && id === s.last.out ? s.options : [],
      // în timpul ghicitului se știe doar cine a fost prins
      last: over ? s.last : s.phase === 'guess' ? { out: s.last.out } : null,
    };
  }
}
