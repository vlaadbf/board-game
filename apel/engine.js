// Regulile de la Apelul. Rulează doar pe telefonul gazdei; ceilalți primesc din
// viewFor() exact cât au voie să vadă: ce ține fiecare, ce i s-a cerut la
// telefon și cine e trădătorul rămân secrete.
import { mostVoted, Seats, shuffle } from '../shared/seats.js';
import { DOORS, MASK, THINGS } from './things.js';

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 8;
export const TRAITOR_FROM = 5;
export const HAND = 4;
export const MASKS = 3;      // cu atâtea măști în mână pierzi tot
export const HUNT_MS = 30000;
const MASK_SHARE = 0.13;     // câte din obiectele trase sunt măști
const EASY = 1;            // câte intrări, pe jucător, cer doar două obiecte
const LUCK = 0.4;           // cât de des tragi chiar ce îți lipsește
const VOTE_MS = 60000;
const CHECK_MS = 20000;
const NEWS_MS = 45000;
const RING_MS = { want: 20000, near: 12000, masks: 6000 };
const DEMAND_MS = 30000; // vocea vorbește vreo 20 de secunde
// cât trece între apeluri: la începutul nopții și spre dimineață
const PACE = { rar: [180000, 110000], normal: [115000, 70000], des: [85000, 48000] };
export const PACES = Object.keys(PACE);

export const doorsFor = (n) => Math.min(n + 2, 8); // mai multe ar lungi noaptea prea mult
export const kindsFor = (n) => Math.min(Object.keys(THINGS).length, n + 4);
export const lossesFor = (n) => Math.ceil(n / 2);

export class Game extends Seats {
  constructor(options) {
    super(options, {
      round: 0, settings: { traitor: false, ghosts: true, ban: true, pace: 'normal', together: true },
      kinds: [], left: [], shut: [], need: {}, order: [], turn: 0, uid: 0, offers: [],
      traitor: null, caught: false, taken: 0, plan: null, call: null, news: null, ringAt: 0, votes: {}, log: [], over: null,
    });
  }
  get max() { return MAX_PLAYERS; }
  seat() { return { hand: [], door: null, state: 'alive', ready: false, told: null }; }

  // --- cine și ce
  living() { return this.s.players.filter((p) => p.state === 'alive'); }
  here(list) { return list.filter((p) => !this.isAway(p.id)); }
  pick(list) { return list[Math.floor(this.rnd() * list.length)]; }
  count(p, kind) { return p.hand.filter((x) => x.kind === kind).length; }
  speaker() { return this.player(this.s.order[this.s.turn % this.s.order.length]); }
  usesTraitor() { return this.s.settings.traitor && this.s.players.length >= TRAITOR_FROM; }
  fresh() {
    if (this.rnd() < MASK_SHARE) return MASK;
    // ce cer intrările deschise iese ceva mai des
    const wanted = this.living().filter((p) => p.door).flatMap((p) => Object.keys(this.s.need[p.door]));
    return this.pick([...this.s.kinds, ...wanted]);
  }
  give(p, kind = this.fresh()) { p.hand.push({ id: ++this.s.uid, kind }); }
  fill(p, to = HAND) { while (p.hand.length < to) this.give(p); }
  drop(p, kind, n) {
    for (let i = 0; i < n; i++) p.hand.splice(p.hand.findIndex((x) => x.kind === kind), 1);
  }
  canShut(p) {
    return p.state === 'alive' && !!p.door && Object.entries(this.s.need[p.door]).every(([kind, n]) => this.count(p, kind) >= n);
  }

  // --- acțiuni de la jucători
  apply(id, a) {
    const p = this.player(id);
    if (!p) return false;
    const { s } = this;
    const { phase, call } = s;
    if (a.type === 'leave' && phase === 'lobby' && id !== s.hostId) {
      s.players = s.players.filter((x) => x !== p);
      return true;
    }
    if (a.type === 'ready' && ['card', 'news'].includes(phase)) { p.ready = true; return true; }
    if (phase === 'turn' && this.speaker() === p) {
      if (a.type === 'draw') return this.draw(p, a.item);
      if (a.type === 'shut') return this.shut(p);
      if (a.type === 'gift' && p.state === 'ghost') return this.gift(p, a.to, a.item);
      if (a.type === 'pass' && p.state === 'ghost') { this.pass(); return true; }
    }
    if (a.type === 'offer') return this.offer(p, a.to, a.item);
    if (a.type === 'cancel') return this.cancel(p, a.to);
    if (a.type === 'answer') return this.answerOffer(p, a.from, a.item);
    if (phase === 'ring' && a.type === 'pickup' && call.who === id) { this.pickup(); return true; }
    if (phase === 'demand' && a.type === 'hunt' && call.who === id) { this.hunt(); return true; }
    if (phase === 'check' && a.type === 'heard' && id !== call.who && p.state === 'alive') { s.votes[id] = !!a.yes; return true; }
    if (phase === 'accuse' && a.type === 'accuse' && p.state === 'alive' && this.suspects(id).includes(a.target)) { s.votes[id] = a.target; return true; }
    return false;
  }
  draw(p, item) {
    if (p.state !== 'alive') return false;
    if (p.hand.length >= HAND) {
      const i = p.hand.findIndex((x) => x.id === item && x.kind !== MASK);
      if (i < 0) return false;
      p.hand.splice(i, 1);
    }
    const missing = p.door ? Object.entries(this.s.need[p.door]).filter(([kind, n]) => this.count(p, kind) < n).map(([kind]) => kind) : [];
    this.give(p, missing.length && this.rnd() < LUCK ? this.pick(missing) : undefined);
    this.pass();
    return true;
  }
  shut(p) {
    if (!this.canShut(p)) return false;
    for (const [kind, n] of Object.entries(this.s.need[p.door])) this.drop(p, kind, n);
    this.s.shut.push(p.door);
    this.s.log.push({ how: 'shut', id: p.id, door: p.door });
    p.door = null;
    if (this.s.shut.length >= doorsFor(this.s.players.length)) { this.finish('win'); return true; }
    this.guard();
    this.fill(p);
    if (this.stale()) this.plan();
    return true; // rămâne rândul lui
  }
  gift(p, to, item) {
    const q = this.player(to);
    const i = p.hand.findIndex((x) => x.id === item);
    if (!q || q.state !== 'alive' || i < 0) return false;
    q.hand.push(...p.hand.splice(i, 1));
    this.give(p);
    this.pass();
    return true;
  }

  // --- schimburile: cine oferă nu știe ce primește, iar celălalt la fel
  mayTrade(p) {
    const { phase, call } = this.s;
    return p.state === 'alive' && ((phase === 'turn' && this.speaker() === p) || (phase === 'hunt' && call.who === p.id));
  }
  partners(p) { return this.s.players.filter((q) => q !== p && q.hand.length && q.state !== 'out'); }
  offer(p, to, item) {
    const { offers, phase } = this.s;
    if (!this.mayTrade(p) || !this.partners(p).some((q) => q.id === to) || !p.hand.some((x) => x.id === item)) return false;
    if (offers.some((o) => o.to === to || o.item === item) || (phase === 'turn' && offers.length)) return false;
    p.told = null;
    offers.push({ from: p.id, to, item });
    return true;
  }
  cancel(p, to) {
    const { s } = this;
    const was = s.offers.length;
    s.offers = s.offers.filter((o) => o.from !== p.id || o.to !== to);
    return s.offers.length < was;
  }
  answerOffer(q, from, item) { // item lipsă = refuz
    const { s } = this;
    const o = s.offers.find((x) => x.to === q.id && x.from === from);
    if (!o) return false;
    const p = this.player(from);
    const theirs = q.hand.findIndex((x) => x.id === item);
    if (item && theirs < 0) return false;
    s.offers = s.offers.filter((x) => x !== o);
    if (!item) { p.told = { no: q.id }; return true; }
    const [got] = q.hand.splice(theirs, 1);
    const [gave] = p.hand.splice(p.hand.findIndex((x) => x.id === o.item), 1);
    p.hand.push(got);
    q.hand.push(gave);
    p.told = { got: got.kind, from: q.id };
    q.told = { got: gave.kind, from: p.id };
    if (s.phase === 'turn') this.pass();
    return true;
  }

  // --- comenzile gazdei
  configure({ settings }) {
    if (this.s.phase !== 'lobby') return;
    Object.assign(this.s.settings, settings);
    this.changed();
  }
  start() {
    const { s } = this;
    if (!['lobby', 'over'].includes(s.phase) || s.players.length < MIN_PLAYERS) return;
    const n = s.players.length;
    const all = shuffle(Object.keys(THINGS).filter((k) => k !== 'candle'), this.rnd);
    const kinds = ['candle', ...all.slice(0, kindsFor(n) - 1)]; // lumânarea te scapă când e aproape
    const doors = shuffle(Object.keys(DOORS), this.rnd).slice(0, doorsFor(n));
    const easy = Math.round(n * EASY); // primele sunt mai ușoare
    const ids = s.players.map((p) => p.id);
    Object.assign(s, {
      kinds, left: doors, shut: [], order: shuffle(ids, this.rnd), turn: 0, offers: [], caught: false, taken: 0,
      call: null, news: null, plan: null, votes: {}, log: [], over: null, round: s.round + 1,
      need: Object.fromEntries(doors.map((d, i) => {
        const [a, b] = shuffle(kinds, this.rnd);
        return [d, i < easy ? { [a]: 1, [b]: 1 } : { [a]: 2, [b]: 1 }];
      })),
      traitor: this.usesTraitor() ? this.pick(ids) : null,
    });
    for (const p of s.players) Object.assign(p, this.seat());
    this.guard();
    for (const p of s.players) this.fill(p);
    this.enter('card', s.round === 1 ? 'intro' : 'again');
    this.changed();
  }
  next() { // butonul de continuare al gazdei
    const { phase } = this.s;
    if (phase === 'card') this.toTurn();
    else if (phase === 'turn') this.pass();
    else if (phase === 'news') this.afterNews();
    else return;
    this.changed();
  }
  toLobby() {
    if (this.s.phase !== 'over') return;
    for (const p of this.s.players) Object.assign(p, this.seat());
    this.enter('lobby');
    this.changed();
  }

  // --- desfășurarea
  enter(phase, line, ms = 0) {
    Object.assign(this.s, { phase, since: this.now(), deadline: ms ? this.now() + ms : null, narr: null, offers: [] });
    for (const p of this.s.players) Object.assign(p, { ready: false, told: null });
    this.narrate(line);
  }
  guard() { // cine nu mai are ce păzi primește o intrare liberă
    for (const p of this.living()) if (!p.door && this.s.left.length) p.door = this.s.left.shift();
  }
  toTurn() {
    const { s } = this;
    const night = s.shut.length / doorsFor(s.players.length);
    const [slow, fast] = PACE[s.settings.pace];
    s.ringAt = this.now() + (slow + (fast - slow) * night) * (0.6 + this.rnd() * 0.8);
    this.plan();
    this.enter('turn');
    this.settle();
  }
  pass() {
    this.s.turn++;
    this.s.offers = [];
    this.s.since = this.now();
    this.settle();
  }
  settle() { // sare peste cine nu poate juca acum
    const { s } = this;
    if (this.stale()) this.plan(); // trădătorul vede mereu apelul care chiar urmează
    for (let i = 0; i < s.order.length; i++) {
      const p = this.speaker();
      if (p.state !== 'out' && !this.isAway(p.id) && (p.state === 'alive' || p.hand.length)) return;
      s.turn++;
    }
  }

  // --- apelurile
  wants(p) { // ce i se poate cere, ca să aibă de unde face rost
    const pool = [p, ...this.here(this.partners(p))];
    return this.s.kinds.filter((k) => this.count(p, k) < 2 && pool.reduce((n, q) => n + this.count(q, k), 0) >= 2);
  }
  plan() { // hotărât dinainte, ca trădătorul să îl poată afla
    const { s } = this;
    const last = s.call?.who;
    const first = !s.log.some((x) => x.how !== 'shut');
    const dice = this.rnd();
    const pool = this.here(this.living());
    const who = this.pick(pool.length > 1 ? pool.filter((p) => p.id !== last) : pool);
    if (!who) { s.plan = { type: 'masks', who: null }; return; }
    const kinds = this.wants(who);
    if (kinds.length && (first || dice < 0.62)) { s.plan = { type: 'want', who: who.id, kind: this.pick(kinds) }; return; }
    if (dice < 0.82) {
      const guards = pool.filter((p) => p.door);
      const target = guards.length && (this.rnd() < 0.7 || !s.shut.length) ? this.pick(guards) : null;
      if (target || s.shut.length) { s.plan = { type: 'near', who: target?.id || null, door: target?.door || this.pick(s.shut) }; return; }
    }
    s.plan = { type: 'masks', who: null };
  }
  stale() { // planul nu mai ține după ce s-au mutat obiectele sau s-a închis intrarea
    const { plan } = this.s;
    const p = plan.who && this.player(plan.who);
    if (plan.who && (p.state !== 'alive' || this.isAway(p.id))) return true;
    if (plan.type === 'want') return !this.wants(p).includes(plan.kind);
    return plan.type === 'near' && plan.who && p.door !== plan.door;
  }
  ring() {
    const { s } = this;
    if (this.stale()) this.plan();
    s.call = { ...s.plan };
    s.plan = null;
    this.enter('ring', null, RING_MS[s.call.who ? s.call.type : 'masks']);
  }
  pickup() {
    const { call } = this.s;
    if (call.type === 'want') {
      call.hello = `hello${1 + Math.floor(this.rnd() * 4)}`;
      this.enter('demand', 'demand', DEMAND_MS);
    } else if (call.type === 'near') this.near();
    else this.masks();
  }
  hunt() { this.enter('hunt', null, HUNT_MS); }
  near() {
    const { call } = this.s;
    const p = call.who && this.player(call.who);
    if (!p) { this.report({ how: 'shut-near', door: call.door }, [`near-${call.door}`, 'shut']); return; }
    const lit = this.count(p, 'candle') > 0;
    if (lit) { this.drop(p, 'candle', 1); this.fill(p); } else this.rob(p);
    this.report({ how: lit ? 'lit' : 'dark', id: p.id, door: call.door }, [`near-${call.door}`, lit ? 'lit' : 'dark']);
  }
  masks() {
    const hit = this.living().filter((p) => this.count(p, MASK) >= MASKS);
    hit.forEach((p) => this.rob(p));
    this.report({ how: 'masks', ids: hit.map((p) => p.id) }, ['masks', ...(hit.length ? [] : ['nobody'])]);
  }
  rob(p) { p.hand = []; this.fill(p, 2); }
  report(news, line) {
    this.s.news = news;
    this.s.log.push(news);
    this.enter('news', line, NEWS_MS);
  }
  endHunt(ok) {
    const { s } = this;
    s.call.left = Math.max(0, s.deadline - this.now());
    if (!ok) { this.take('late'); return; }
    if (s.settings.ban) { s.votes = {}; this.enter('check', null, CHECK_MS); return; }
    this.save();
  }
  save() {
    const { call } = this.s;
    this.report({ how: 'saved', id: call.who, kind: call.kind, left: call.left }, `saved${1 + this.s.round % 2}`);
  }
  take(why) {
    const { s } = this;
    const p = this.player(s.call.who);
    s.taken++;
    if (p.door) { s.left.push(p.door); p.door = null; }
    p.state = s.settings.ghosts ? 'ghost' : 'out';
    if (!s.settings.ghosts) p.hand = [];
    this.guard();
    this.report({ how: 'taken', why, id: p.id, kind: s.call.kind }, why === 'spoke' ? ['spoke', 'taken2'] : 'taken1');
  }
  afterNews() {
    const { s } = this;
    if (s.taken >= lossesFor(s.players.length)) { this.finish(s.traitor && !s.caught ? 'betray' : 'lose'); return; }
    if (s.news.how === 'taken' && s.traitor && !s.caught) {
      s.votes = {};
      this.enter('accuse', 'accuse', VOTE_MS);
      return;
    }
    this.toTurn();
  }
  suspects(id) { return ['nobody', ...this.s.players.filter((p) => p.id !== id && p.state !== 'out').map((p) => p.id)]; }
  resolveAccuse() {
    const { s } = this;
    const top = mostVoted(Object.values(s.votes));
    const id = top.length === 1 && top[0] !== 'nobody' ? top[0] : null;
    if (!id) { this.report({ how: 'unsure' }, 'unsure'); return; }
    const p = this.player(id);
    if (id !== s.traitor) { this.rob(p); this.report({ how: 'wrong', id }, 'wrong'); return; }
    s.caught = true;
    if (p.door) { s.left.push(p.door); p.door = null; }
    Object.assign(p, { state: 'out', hand: [] });
    this.guard();
    this.report({ how: 'caught', id }, 'caught');
  }
  finish(how) {
    this.s.over = how;
    this.enter('over', how);
  }
  advance() {
    const { s } = this;
    const late = s.deadline && this.now() >= s.deadline;
    const p = s.call?.who && this.player(s.call.who);
    switch (s.phase) {
      case 'card':
        if (!this.here(s.players).every((x) => x.ready)) return false;
        this.toTurn();
        return true;
      case 'turn':
        if (this.now() >= s.ringAt) { this.ring(); return true; }
        if (!this.isAway(this.speaker().id)) return false;
        this.pass();
        return true;
      case 'ring':
        if (!late) return false;
        this.pickup();
        return true;
      case 'demand':
        if (!late) return false;
        this.hunt();
        return true;
      case 'hunt':
        if (this.count(p, s.call.kind) >= 2) { this.endHunt(true); return true; }
        if (!late) return false;
        this.endHunt(false);
        return true;
      case 'check': {
        const jury = this.here(this.living()).filter((x) => x !== p);
        const yes = Object.values(s.votes).filter(Boolean).length;
        if (!late && !jury.every((x) => x.id in s.votes)) return false;
        if (yes * 2 > jury.length) this.take('spoke');
        else this.save();
        return true;
      }
      case 'news':
        if (!late && !this.here(s.players).every((x) => x.ready)) return false;
        this.afterNews();
        return true;
      case 'accuse':
        if (!late && !this.here(this.living()).every((x) => x.id in s.votes)) return false;
        this.resolveAccuse();
        return true;
      default: return false;
    }
  }

  // --- ce vede un jucător
  viewFor(id) {
    const { s } = this;
    const me = this.player(id);
    const { phase, call } = s;
    const played = phase !== 'lobby';
    const over = phase === 'over';
    const mine = !!call && call.who === id;
    const calling = ['ring', 'demand', 'hunt'].includes(phase);
    const spy = played && s.traitor === id;
    // cererea o aude doar cel sunat; ceilalți află că vorbește la telefon
    const narr = phase === 'demand' ? (mine ? { ...s.narr, mine: true, key: [call.hello, `want-${call.kind}`, ...(s.settings.ban ? [`ban-${call.kind}`] : [])] } : null) : s.narr;
    const turn = phase === 'turn' ? this.speaker() : null;
    return {
      rev: s.rev, ack: s.acks[id] || 0, phase, round: s.round, hostId: s.hostId, settings: s.settings, narr,
      left: s.deadline ? Math.max(0, s.deadline - this.now()) : null, age: this.now() - s.since,
      doors: played ? doorsFor(s.order.length) : 0, shut: s.shut, taken: s.taken, losses: lossesFor(s.players.length),
      kinds: s.kinds, turn: turn?.id || null, traitorIn: played ? !!s.traitor : this.usesTraitor(), caught: s.caught,
      me: {
        id, name: me.name, ready: me.ready, state: me.state, hand: me.hand, told: me.told,
        door: me.door, need: me.door ? s.need[me.door] : null, canShut: this.canShut(me),
        spy, plan: spy && !s.caught && phase === 'turn' ? s.plan : null, vote: id in s.votes ? s.votes[id] : null,
        offers: s.offers.filter((o) => o.from === id), asked: s.offers.filter((o) => o.to === id).map((o) => o.from),
      },
      call: call && calling ? { who: call.who, all: call.type === 'masks' || !call.who, mine, kind: mine && phase !== 'ring' ? call.kind : null }
        : phase === 'check' ? { who: call.who, mine, kind: call.kind } : null,
      news: phase === 'news' ? s.news : null,
      log: over ? s.log : null, over: s.over, traitor: over || s.caught ? s.traitor : null,
      players: s.players.map((p) => ({
        id: p.id, name: p.name, away: this.isAway(p.id), state: p.state, cards: p.hand.length,
        done: ['check', 'accuse'].includes(phase) ? p.id in s.votes : p.ready,
      })),
    };
  }
}
