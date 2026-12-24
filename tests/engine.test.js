import test from 'node:test';
import assert from 'node:assert/strict';
import { autoKillers, Game } from '../mafia/engine.js';
import { STORIES } from '../mafia/stories.js';

function table(n, settings = {}) {
  let t = 1_000_000;
  let seq = 0;
  const g = new Game({ hostId: 'p0', now: () => t });
  for (let i = 0; i < n; i++) g.join({ pid: `p${i}`, pub: `k${i}`, name: `J${i}` });
  g.configure({ settings });
  const h = {
    g,
    wait(ms) { t += ms; for (const p of g.players) g.heard[p.id] = t; g.tick(); },
    do(id, type, target) { g.act(id, [{ seq: ++seq, type, target }]); },
    choose(id, target) { h.do(id, 'pick', target); h.do(id, 'lock'); },
    role: (r) => g.players.filter((p) => p.role === r),
    toNight() { g.start(); g.next(); for (const p of g.players) h.do(p.id, 'ready'); },
    // toți ceilalți aleg pe cineva la întâmplare, ca noaptea să se poată termina
    restSleep() { for (const p of g.alive) if (!g.s.locked[p.id]) h.choose(p.id, g.alive.find((x) => g.canPick(p, x.id)).id); },
  };
  return h;
}

test('rolurile împărțite corespund setărilor', () => {
  for (let n = 4; n <= 16; n++) {
    const h = table(n);
    h.g.start();
    assert.equal(h.role('killer').length, autoKillers(n));
    assert.equal(h.role('doctor').length, 1);
    assert.equal(h.role('cop').length, 1);
  }
  const h = table(6, { doctor: false, cop: false, killers: 2 });
  h.g.start();
  assert.deepEqual([h.role('killer').length, h.role('citizen').length], [2, 4]);
});

test('victima moare, iar doctorul o poate salva', () => {
  for (const saved of [false, true]) {
    const h = table(6);
    h.toNight();
    assert.equal(h.g.s.phase, 'night');
    const [k] = h.role('killer'); const [d] = h.role('doctor'); const victim = h.role('citizen')[0];
    h.choose(k.id, victim.id);
    h.choose(d.id, saved ? victim.id : d.id);
    h.restSleep();
    h.wait(27000);
    assert.equal(h.g.s.phase, 'dawn');
    assert.equal(victim.alive, saved);
    assert.equal(h.g.s.narr.key, saved ? 'dawnSaved' : 'dawnDeath1');
  }
});

test('doctorul nu poate veghea același om de două ori la rând', () => {
  const h = table(8);
  h.toNight();
  const [d] = h.role('doctor');
  h.choose(d.id, d.id);
  h.restSleep(); h.wait(27000);
  if (h.g.s.winner || !d.alive) return;
  h.g.next(); h.g.next(); h.wait(91000); h.g.next();
  assert.equal(h.g.s.phase, 'night');
  h.do(d.id, 'pick', d.id);
  assert.equal(h.g.s.picks[d.id], undefined);
});

test('nimeni nu vede rolurile altora', () => {
  const h = table(8);
  h.toNight();
  const mates = new Set(h.role('killer').map((p) => p.id));
  for (const p of h.g.players) {
    const v = h.g.viewFor(p.id);
    for (const o of v.players) {
      if (o.role) assert.ok(mates.has(p.id) && mates.has(o.id));
      if (o.matePick) assert.ok(mates.has(p.id));
    }
    if (p.role !== 'cop') assert.deepEqual(v.checks, []);
  }
  const [cop] = h.role('cop'); const k = h.role('killer')[0];
  h.choose(cop.id, k.id);
  assert.equal(h.g.viewFor(cop.id).checks[0].killer, true);
  assert.equal(JSON.stringify(h.g.viewFor(h.role('citizen')[0].id)).includes('checks":[{'), false);
});

test('votul: majoritatea scoate, egalitatea nu', () => {
  const h = table(6);
  h.toNight();
  const [k] = h.role('killer'); const [d] = h.role('doctor');
  h.choose(k.id, d.id); h.choose(d.id, d.id); h.restSleep(); h.wait(27000);
  h.g.next(); h.g.next();
  assert.equal(h.g.s.phase, 'vote');
  const town = h.g.alive.filter((p) => p !== k);
  h.choose(k.id, town[0].id);
  town.slice(0, 1).forEach((p) => h.choose(p.id, k.id));
  town.slice(1).forEach((p) => h.choose(p.id, 'nobody'));
  assert.equal(h.g.s.narr.key, 'outNobody');
  h.g.next(); h.restSleep(); h.wait(27000);
  if (h.g.s.winner) return;
  h.g.next(); h.g.next();
  h.g.alive.filter((p) => p !== k).forEach((p) => h.choose(p.id, k.id));
  h.choose(k.id, 'nobody');
  assert.equal(h.g.s.narr.key, 'outKiller');
  h.g.next();
  assert.equal(h.g.s.phase, 'end');
  assert.equal(h.g.viewFor('p0').winner, 'town');
});

test('un jucător fără semnal nu blochează noaptea', () => {
  const h = table(5);
  h.toNight();
  const gone = h.g.players.find((p) => p.id !== 'p0' && p.role !== 'killer');
  for (const p of h.g.alive) if (p !== gone) h.choose(p.id, h.g.alive.find((x) => h.g.canPick(p, x.id)).id);
  h.wait(27000);
  assert.equal(h.g.s.phase, 'night');
  h.g.heard[gone.id] -= 60000;
  h.g.tick();
  assert.equal(h.g.s.phase, 'dawn');
});

test('acțiunile retrimise nu se aplică de două ori; masa pornită nu mai primește oameni', () => {
  const h = table(5);
  h.toNight();
  const p = h.g.alive[0]; const ok = h.g.alive.filter((x) => h.g.canPick(p, x.id));
  h.g.act(p.id, [{ seq: 1e9, type: 'pick', target: ok[0].id }]);
  h.g.act(p.id, [{ seq: 1e9, type: 'pick', target: ok[1].id }]);
  assert.equal(h.g.s.picks[p.id], ok[0].id);
  assert.equal(h.g.join({ pid: 'nou', pub: 'x', name: 'Nou' }), null);
  assert.equal(h.g.join({ pid: 'p1', pub: 'altă cheie', name: 'J1' }), null);
});

test('jocuri întregi la întâmplare se termină mereu cu un câștigător', () => {
  for (let i = 0; i < 300; i++) {
    const h = table(4 + (i % 13));
    h.toNight();
    for (let step = 0; h.g.s.phase !== 'end'; step++) {
      assert.ok(step < 200);
      if (['night', 'vote'].includes(h.g.s.phase)) {
        for (const p of [...h.g.alive]) {
          const can = h.g.alive.filter((x) => h.g.canPick(p, x.id));
          if (can.length && ['night', 'vote'].includes(h.g.s.phase)) h.choose(p.id, can[Math.floor(Math.random() * can.length)].id);
        }
        if (h.g.s.phase === 'night') h.wait(27000);
      } else h.g.next();
    }
    const v = h.g.viewFor('p0');
    const k = v.players.filter((p) => p.alive && p.role === 'killer').length;
    assert.equal(v.winner, k ? 'killers' : 'town');
  }
});

test('fiecare poveste are toate replicile și rolurile', () => {
  const keys = Object.keys(STORIES[0].lines);
  for (const s of STORIES) {
    assert.deepEqual(Object.keys(s.lines), keys);
    assert.deepEqual(Object.keys(s.roles), ['killer', 'doctor', 'cop', 'citizen']);
    assert.doesNotMatch(JSON.stringify(s), /[şţŞŢ]/); // diacritice cu virgulă, nu cu sedilă
  }
});
