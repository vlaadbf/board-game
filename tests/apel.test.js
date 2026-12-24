import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { doorsFor, Game, HAND, HUNT_MS, kindsFor, lossesFor, MASKS, TRAITOR_FROM } from '../apel/engine.js';
import { LINES } from '../apel/lines.js';
import { DOORS, MASK, THINGS } from '../apel/things.js';
import { codeFor, gameOf } from '../shared/games.js';
import { FIGURES } from '../shared/stitch-data.js';

function table(n, settings = {}) {
  let t = 1_000_000;
  let seq = 0;
  const g = new Game({ hostId: 'p0', now: () => t });
  for (let i = 0; i < n; i++) g.join({ pid: `p${i}`, pub: `k${i}`, name: `J${i}` });
  g.configure({ settings });
  const h = {
    g,
    s: g.s,
    wait(ms) { t += ms; for (const p of g.players) g.heard[p.id] = t; g.tick(); },
    do(id, type, data = {}) { g.act(id, [{ seq: ++seq, type, ...data }]); },
    all(type) { for (const p of [...g.players]) h.do(p.id, type); },
    begin() { g.start(); h.all('ready'); return h; },
    hold(id, ...kinds) { g.player(id).hand = []; kinds.forEach((k) => g.give(g.player(id), k)); },
    item: (id, kind) => g.player(id).hand.find((x) => x.kind === kind).id,
    call(call) { g.s.plan = call; g.stale = () => false; g.s.ringAt = 0; g.tick(); },
    // îl sună pe p1 și îi cere două chei; ceilalți au ce îi trebuie
    want() {
      for (const p of g.players) h.hold(p.id, 'axe', 'key', 'axe', 'axe');
      h.hold('p1', 'axe', 'axe', 'axe', 'axe');
      h.call({ type: 'want', who: 'p1', kind: 'key' });
    },
    hunt() { h.want(); h.do('p1', 'pickup'); h.do('p1', 'hunt'); },
    swap(from, to) { h.do(from, 'offer', { to, item: h.item(from, 'axe') }); h.do(to, 'answer', { from, item: h.item(to, 'key') }); },
    lose() { h.hunt(); h.wait(HUNT_MS + 1000); },
  };
  return h;
}

test('fiecare primește patru obiecte și o intrare, din câte se potrivesc la numărul lor', () => {
  for (const n of [3, 5, 8]) {
    const { g, s } = table(n).begin();
    assert.equal(s.phase, 'turn');
    assert.equal(s.kinds.length, kindsFor(n));
    assert.equal(new Set(s.kinds).size, s.kinds.length);
    assert.ok(s.kinds.includes('candle'));
    assert.equal(new Set(g.players.map((p) => p.door)).size, n);
    assert.equal(Object.keys(s.need).length, doorsFor(n));
    assert.ok(g.players.every((p) => p.hand.length === HAND && p.hand.every((x) => x.kind === MASK || s.kinds.includes(x.kind))));
  }
  assert.ok(kindsFor(3) < kindsFor(8));
});

test('al nouălea nu mai are loc', () => {
  const { g } = table(8);
  assert.equal(g.refusal({ pid: 'x' }), 'full');
});

test('nimeni nu vede obiectele altora, cererea de la telefon sau trădătorul', () => {
  const h = table(6, { traitor: true }).begin();
  const { g, s } = h;
  for (const { id } of g.players) {
    const v = g.viewFor(id);
    assert.equal(v.traitor, null);
    assert.equal(v.me.spy, id === s.traitor);
    assert.equal(!!v.me.plan, id === s.traitor);
    assert.ok(v.players.every((p) => !('hand' in p) && !('door' in p)));
  }
  h.want();
  h.do('p1', 'pickup');
  assert.deepEqual(g.viewFor('p1').narr.key.slice(1), ['want-key', 'ban-key']);
  const other = g.viewFor('p2');
  assert.equal(other.narr, null);
  assert.equal(other.call.kind, null);
});

test('joacă doar cine e la rând; masca nu poate fi lăsată jos', () => {
  const h = table(4).begin();
  const { g, s } = h;
  const now = g.speaker().id;
  const other = g.players.find((p) => p.id !== now).id;
  h.do(other, 'draw', { item: g.player(other).hand[0].id });
  assert.equal(g.speaker().id, now);
  h.hold(now, MASK, 'axe', 'axe', 'axe');
  h.do(now, 'draw', { item: h.item(now, MASK) });
  assert.equal(g.speaker().id, now);
  h.do(now, 'draw', { item: h.item(now, 'axe') });
  assert.notEqual(g.speaker().id, now);
  assert.equal(g.player(now).hand.length, HAND);
  assert.equal(s.turn, 1);
});

test('schimbul mută câte un obiect; refuzul nu consumă rândul', () => {
  const h = table(4).begin();
  const { g } = h;
  const a = g.speaker().id;
  const b = g.players.find((p) => p.id !== a).id;
  h.hold(a, 'axe', 'axe', 'axe', 'axe');
  h.hold(b, 'key', 'key', 'key', 'key');
  h.do(a, 'offer', { to: b, item: h.item(a, 'axe') });
  assert.deepEqual(g.viewFor(b).me.asked, [a]);
  h.do(b, 'answer', { from: a });
  assert.equal(g.speaker().id, a);
  h.swap(a, b);
  assert.equal(g.count(g.player(a), 'key'), 1);
  assert.equal(g.count(g.player(b), 'axe'), 1);
  assert.notEqual(g.speaker().id, a);
});

test('intrarea se închide cu ce cere ea, iar ultima aduce dimineața', () => {
  const h = table(3).begin();
  const { g, s } = h;
  let closed = 0;
  while (s.phase === 'turn') {
    const p = g.speaker();
    s.ringAt = Infinity;
    if (!p.door) { g.next(); continue; }
    h.hold(p.id, 'horseshoe');
    s.need[p.door] = { key: 2, axe: 1 };
    h.do(p.id, 'shut');
    assert.equal(s.shut.length, closed);
    h.hold(p.id, 'key', 'key', 'axe', 'bell');
    h.do(p.id, 'shut');
    assert.equal(s.shut.length, ++closed);
  }
  assert.equal(closed, doorsFor(3));
  assert.equal(s.over, 'win');
});

test('apelul: face rost la timp și scapă, dacă nu a spus cuvântul', () => {
  for (const spoke of [false, true]) {
    const h = table(4).begin();
    const { g, s } = h;
    h.hunt();
    h.swap('p1', 'p0');
    assert.equal(s.phase, 'hunt');
    h.swap('p1', 'p2');
    assert.equal(s.phase, 'check');
    h.do('p1', 'heard', { yes: false }); // cel sunat nu se judecă singur
    assert.deepEqual(s.votes, {});
    for (const id of ['p0', 'p2', 'p3']) h.do(id, 'heard', { yes: spoke });
    assert.equal(s.news.how, spoke ? 'taken' : 'saved');
    assert.equal(g.player('p1').state, spoke ? 'ghost' : 'alive');
  }
  const free = table(4, { ban: false }).begin();
  free.hunt(); free.swap('p1', 'p0'); free.swap('p1', 'p2');
  assert.equal(free.s.news.how, 'saved');
});

test('dacă nu răspunde, timpul pornește singur și îl ia', () => {
  const h = table(5).begin();
  h.want();
  h.wait(21000);
  assert.equal(h.s.phase, 'demand');
  h.wait(31000);
  assert.equal(h.s.phase, 'hunt');
  h.wait(HUNT_MS + 1);
  assert.equal(h.s.news.how, 'taken');
  assert.equal(h.s.taken, 1);
});

test('strigoiul poate doar să dea obiecte, iar intrarea lui rămâne de închis', () => {
  const h = table(5).begin();
  const { g, s } = h;
  h.lose();
  const all = [...s.shut, ...s.left, ...g.living().map((p) => p.door)].filter(Boolean);
  assert.equal(new Set(all).size, doorsFor(5));
  h.all('ready');
  s.ringAt = Infinity;
  while (g.speaker().id !== 'p1') g.next();
  h.do('p1', 'draw', { item: g.player('p1').hand[0].id });
  assert.equal(g.speaker().id, 'p1');
  const [x] = g.player('p1').hand;
  h.do('p1', 'gift', { to: 'p2', item: x.id });
  assert.ok(g.player('p2').hand.includes(x));

  const out = table(5, { ghosts: false }).begin();
  out.lose();
  assert.equal(out.g.player('p1').state, 'out');
  assert.deepEqual(out.g.player('p1').hand, []);
});

test('când a luat jumătate, a câștigat', () => {
  const h = table(4).begin();
  h.lose();
  h.all('ready');
  assert.equal(h.s.phase, 'turn');
  h.g.player('p1').state = 'alive'; // îl mai ia o dată, ca să nu depindă de noroc
  h.lose();
  h.all('ready');
  assert.equal(h.s.taken, lossesFor(4));
  assert.equal(h.s.over, 'lose');
});

test('lângă intrare te scapă o lumânare; cu trei măști pierzi tot', () => {
  const h = table(4).begin();
  const { g, s } = h;
  h.hold('p1', 'candle', 'axe');
  h.call({ type: 'near', who: 'p1', door: g.player('p1').door });
  h.do('p1', 'pickup');
  assert.equal(s.news.how, 'lit');
  h.all('ready');
  h.hold('p1', 'axe', 'axe', 'axe', 'axe');
  h.call({ type: 'near', who: 'p1', door: g.player('p1').door });
  h.do('p1', 'pickup');
  assert.equal(s.news.how, 'dark');
  assert.equal(g.player('p1').hand.length, 2);
  h.all('ready');
  for (const p of g.players) h.hold(p.id, 'axe', MASK);
  h.hold('p2', ...Array(MASKS).fill(MASK), 'axe');
  h.call({ type: 'masks', who: null });
  h.wait(7000);
  assert.deepEqual(s.news.ids, ['p2']);
});

test('trădătorul apare doar de la cinci jucători și iese dacă e ghicit', () => {
  assert.equal(table(TRAITOR_FROM - 1, { traitor: true }).begin().s.traitor, null);
  for (const right of [true, false]) {
    const h = table(6, { traitor: true }).begin();
    const { g, s } = h;
    s.traitor = 'p3';
    h.lose();
    h.all('ready');
    assert.equal(s.phase, 'accuse');
    for (const p of g.living()) h.do(p.id, 'accuse', { target: p.id === 'p3' ? 'nobody' : right ? 'p3' : p.id === 'p4' ? 'nobody' : 'p4' });
    assert.equal(s.news.how, right ? 'caught' : 'wrong');
    assert.equal(g.player('p3').state, right ? 'out' : 'alive');
    assert.equal(g.viewFor('p0').traitor, right ? 'p3' : null);
  }
});

test('cineva fără semnal nu ține jocul pe loc', () => {
  const h = table(4).begin();
  const { g, s } = h;
  s.ringAt = Infinity;
  const away = g.speaker().id === 'p0' ? (g.next(), g.speaker().id) : g.speaker().id;
  g.heard[away] -= 60000;
  g.tick();
  assert.notEqual(g.speaker().id, away);
  for (let i = 0; i < 30; i++) { g.plan(); assert.notEqual(s.plan.who, away); }
});

test('ce se cere la telefon se poate găsi la masă', () => {
  for (let i = 0; i < 200; i++) {
    const { g, s } = table(3 + (i % 6)).begin();
    if (s.plan.type !== 'want') continue;
    const who = g.player(s.plan.who);
    assert.ok(g.count(who, s.plan.kind) < 2);
    assert.ok(g.players.reduce((n, p) => n + g.count(p, s.plan.kind), 0) >= 2);
  }
});

test('codul duce la Apelul, iar obiectele au desen și replici înregistrate', () => {
  assert.equal(gameOf(codeFor('apel')), 'apel');
  for (const k of [...Object.keys(THINGS), MASK, 'phone']) assert.ok(FIGURES[k], k);
  assert.ok(Object.keys(DOORS).length >= doorsFor(8));
  const dir = new URL('../apel/audio/', import.meta.url);
  const manifest = JSON.parse(readFileSync(new URL('manifest.json', dir)));
  assert.deepEqual([...manifest].sort(), Object.keys(LINES).sort());
  assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort(), [...manifest].sort());
});
