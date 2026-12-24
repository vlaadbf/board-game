// Masa: cine stă la ea, cine mai are semnal și ce acțiuni au ajuns deja.
// Regulile fiecărui joc extind clasa asta și rulează doar pe telefonul gazdei.
export const MAX_PLAYERS = 16;
const AWAY_MS = 30000;

export const secureRandom = () => crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
export const shuffle = (list, rnd) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
// Cei cu cele mai multe voturi; mai mulți, dacă e egalitate.
export function mostVoted(ids) {
  const count = {};
  for (const id of ids) count[id] = (count[id] || 0) + 1;
  const max = Math.max(0, ...Object.values(count));
  return Object.keys(count).filter((id) => count[id] === max);
}

// Un joc dă starea de început în `fresh` și oferă: seat() cu ce primește un om
// nou, apply(id, acțiune), advance() și viewFor(id).
export class Seats {
  constructor({ saved, hostId, now = Date.now, rnd = secureRandom, onChange = () => {} }, fresh) {
    this.now = now;
    this.rnd = rnd;
    this.onChange = onChange;
    this.s = saved || { rev: 0, hostId, phase: 'lobby', players: [], narr: null, narrNo: 0, since: now(), deadline: null, acks: {}, ...fresh };
    this.heard = {};
    for (const p of this.s.players) this.heard[p.id] = now();
  }

  get rev() { return this.s.rev; }
  get max() { return MAX_PLAYERS; } // un joc poate cere mai puțini
  get players() { return this.s.players; }
  player(id) { return this.s.players.find((p) => p.id === id); }
  changed() { this.s.rev++; this.onChange(); }

  // --- intrarea în cameră
  join({ pid, pub, name }) {
    const known = this.player(pid);
    if (known) {
      if (known.pub !== pub) return null;
      this.seen(pid);
      return known;
    }
    if (this.refusal({ pid, pub, name })) return null;
    const base = String(name || '').replace(/\s+/g, ' ').trim().slice(0, 14) || 'Jucător';
    let unique = base;
    for (let i = 2; this.s.players.some((p) => p.name.toLowerCase() === unique.toLowerCase()); i++) unique = `${base} ${i}`;
    const p = { id: String(pid), pub: String(pub), name: unique, ...this.seat() };
    this.s.players.push(p);
    this.heard[p.id] = this.now();
    this.changed();
    return p;
  }
  refusal({ pid }) {
    if (this.player(pid)) return 'taken';
    if (this.s.phase !== 'lobby') return 'started';
    if (this.s.players.length >= this.max) return 'full';
    return null;
  }
  seen(id) {
    const was = this.isAway(id);
    this.heard[id] = this.now();
    if (was) this.changed();
  }
  isAway(id) { return id !== this.s.hostId && this.now() - (this.heard[id] || 0) > AWAY_MS; }

  // --- acțiuni de la jucători
  act(id, acts) {
    let did = false;
    for (const a of acts) {
      if (a.seq <= (this.s.acks[id] || 0)) continue;
      this.s.acks[id] = a.seq;
      did = this.apply(id, a) || did;
    }
    if (did) { this.advance(); this.changed(); }
  }
  remove(id) {
    if (this.s.phase !== 'lobby' || id === this.s.hostId) return;
    this.s.players = this.s.players.filter((p) => p.id !== id);
    this.changed();
  }

  narrate(key) { if (key) this.s.narr = { no: ++this.s.narrNo, key }; }
  tick() {
    const away = this.s.players.map((p) => +this.isAway(p.id)).join('');
    const flip = away !== this.awayWas;
    this.awayWas = away;
    if (this.advance() || flip) this.changed();
  }
}
