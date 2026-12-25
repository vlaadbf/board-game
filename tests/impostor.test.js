import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { autoImpostors, Game, maxImpostors } from '../impostor/engine.js';
import { sameWord } from '../impostor/guess.js';
import { LINES } from '../impostor/lines.js';
import { CATEGORIES } from '../impostor/words.js';
import { codeFor, gameOf } from '../shared/games.js';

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
    toClues() { g.start(); for (const p of [...g.players]) h.do(p.id, 'ready'); },
    toVote() { h.toClues(); while (g.s.phase === 'clues') h.do(g.speaker(), 'said'); g.next(); },
    // toți votează `target`, iar el votează pe altcineva
    allVote(target) { for (const p of [...g.players]) h.choose(p.id, p.id === target ? g.players.find((x) => x.id !== target).id : target); },
    fake: () => g.s.impostors[0],
    honest: () => g.players.map((p) => p.id).filter((id) => !g.isImpostor(id)),
  };
  return h;
}

test('impostorul nu primește cuvântul și nimeni nu află cine e', () => {
  for (const hint of [true, false]) {
    const h = table(9, { hint });
    h.toVote();
    assert.equal(h.g.s.impostors.length, 2);
    for (const { id } of h.g.players) {
      const v = h.g.viewFor(id);
      const text = JSON.stringify(v);
      assert.ok(v.players.every((p) => p.impostor === null));
      if (h.g.isImpostor(id)) {
        assert.ok(!text.includes(h.g.s.word));
        assert.equal(v.me.category, hint ? h.g.s.category : null);
      } else assert.equal(v.me.word, h.g.s.word);
    }
  }
});

test('fiecare vorbește o dată pe tură, doar la rândul lui', () => {
  const h = table(4, { laps: 2 });
  h.toClues();
  const said = [];
  while (h.g.s.phase === 'clues') {
    const now = h.g.speaker();
    h.do(h.g.players.find((p) => p.id !== now).id, 'said');
    assert.equal(h.g.speaker(), now);
    said.push(now);
    h.do(now, 'said');
  }
  assert.deepEqual(said, [...h.g.s.order, ...h.g.s.order]);
  assert.equal(h.g.s.phase, 'talk');
});

test('gazda poate trece peste cineva, dar nu peste doi dintr-o apăsare dublă', () => {
  const h = table(4);
  h.toClues();
  h.wait(1000);
  h.g.next(); h.g.next();
  assert.equal(h.g.s.turn, 1);
});

test('prins: ghicește și câștigă, sau greșește și pierde', () => {
  for (const right of [true, false]) {
    const h = table(5);
    h.toVote();
    const fake = h.fake();
    h.allVote(fake);
    assert.equal(h.g.s.phase, 'guess');
    const mine = h.g.viewFor(fake);
    assert.ok(!JSON.stringify(mine).includes(h.g.s.word));
    assert.equal(mine.me.word, null);
    h.do(h.honest()[0], 'pick', h.g.s.word); // altcineva nu poate ghici în locul lui
    h.choose(fake, right ? ` ${h.g.s.word.toLowerCase()} ` : 'habar n-am');
    assert.equal(h.g.s.last.how, right ? 'stolen' : 'found');
    assert.equal(h.g.player(fake).score, right ? 2 : 0);
    assert.ok(h.honest().every((id) => h.g.player(id).score === 1));
  }
});

test('scapă dacă iese altcineva sau dacă e egalitate', () => {
  const h = table(5);
  h.toVote();
  const wrong = h.honest()[0];
  h.allVote(wrong);
  assert.equal(h.g.s.last.how, 'escaped');
  assert.equal(h.g.player(h.fake()).score, 2);

  const e = table(4);
  e.toVote();
  const [a, b, c] = e.honest();
  e.choose(a, b); e.choose(b, a); e.choose(c, e.fake()); e.choose(e.fake(), c);
  assert.equal(e.g.s.last.how, 'tie');
  assert.equal(e.g.player(c).score, 1);
});

test('timpul expirat numără alegerile neconfirmate, iar tăcerea pierde', () => {
  const h = table(4);
  h.toVote();
  h.honest().forEach((id) => h.do(id, 'pick', h.fake()));
  h.wait(91000);
  assert.equal(h.g.s.phase, 'guess');
  h.wait(61000);
  assert.equal(h.g.s.last.how, 'found');
  assert.equal(h.g.s.last.guess, null);
});

test('un jucător fără semnal nu blochează cartea și votul', () => {
  const h = table(4);
  h.g.start();
  for (const id of ['p0', 'p1', 'p2']) h.do(id, 'ready');
  assert.equal(h.g.s.phase, 'card');
  h.g.heard.p3 -= 60000;
  h.g.tick();
  assert.equal(h.g.s.phase, 'clues');
});

test('cuvintele nu se repetă până nu se termină, iar punctele rămân', () => {
  const only = CATEGORIES[0];
  const h = table(3, { off: CATEGORIES.slice(1).map((c) => c.id) });
  const seen = [];
  for (let i = 0; i < only.words.length + 3; i++) {
    h.toVote();
    seen.push(h.g.s.word);
    h.allVote(h.honest()[0]);
    assert.equal(h.g.s.phase, 'result');
  }
  assert.deepEqual(new Set(seen.slice(0, only.words.length)), new Set(only.words));
  assert.notEqual(seen[only.words.length], seen[only.words.length - 1]);
  assert.ok(h.g.players.reduce((n, p) => n + p.score, 0) >= seen.length * 2);
  h.g.toLobby();
  assert.ok(h.g.join({ pid: 'nou', pub: 'x', name: 'Nou' }));
});

test('numărul de impostori lasă mereu o majoritate cinstită', () => {
  for (let n = 3; n <= 16; n++) {
    assert.ok(autoImpostors(n) <= maxImpostors(n));
    assert.ok(maxImpostors(n) * 2 < n);
  }
});

test('codul mesei spune la ce joc duce', () => {
  for (let i = 0; i < 200; i++) for (const id of ['mafia', 'impostor']) assert.equal(gameOf(codeFor(id)), id);
});

test('cuvinte și replici în regulă', () => {
  for (const c of CATEGORIES) {
    assert.equal(new Set(c.words).size, c.words.length);
  }
  assert.doesNotMatch(JSON.stringify([CATEGORIES, LINES]), /[şţŞŢ]/);
  for (const key of ['again', 'clues', 'talk', 'vote', 'found', 'stolen', 'escaped']) assert.ok(LINES[`${key}1`] && LINES[`${key}2`]);
  const clips = JSON.parse(readFileSync(new URL('../impostor/audio/manifest.json', import.meta.url)));
  assert.deepEqual(clips, Object.keys(LINES).sort());
  for (const c of clips) assert.ok(existsSync(new URL(`../impostor/audio/${c}.mp3`, import.meta.url)));
});

test('răspunsul aproape identic trece, alt cuvânt nu', () => {
  const yes = {
    'Zacuscă': ['zacusca', 'ZACUSCĂ', 'zacuscă.', 'zacusta'], Strigoi: ['strigoiul', 'strigoii', 'un strigoi', 'strgoi'], Lup: ['lupul', 'lupi', 'lupii'],
    'Școală': ['școli', 'scoala', 'școlile'], Brad: ['brazi', 'bradul'], Urs: ['urșii', 'ursul'], Vulpe: ['vulpea', 'vlupe'], Cheie: ['chei', 'cheia'],
    Cafea: ['cafele', 'cafeaua'], 'Om de zăpadă': ['omul de zapada', 'om zapada'], Popcorn: ['pop corn'], 'Făt-Frumos': ['fat frumos', 'fatfrumos'],
    Pizza: ['piza'], 'Transfăgărășan': ['transfagarasanul', 'transfagaran'], 'Castelul Bran': ['bran'], Ie: ['ia'], Frankenstein: ['frankenstain'], 'Oglindă': ['oglinzi'],
  };
  const no = {
    'Barză': ['varza', 'rata'], Lup: ['lac', 'l', ''], Bec: ['berbec'], Castel: ['castelul bran'], Cafea: ['cafenea', 'ceai'], Hotel: ['motel'],
    'Castelul Bran': ['castel'], 'Vin fiert': ['vin'], Urs: ['lup urs vulpe'], Strigoi: ['?!', 'vampir'], Corb: ['cort'], 'Scară': ['seara'],
  };
  for (const [word, list] of Object.entries(yes)) for (const g of list) assert.ok(sameWord(g, word), `${g} = ${word}`);
  for (const [word, list] of Object.entries(no)) for (const g of list) assert.ok(!sameWord(g, word), `${g} ≠ ${word}`);
  const bare = (w) => w.normalize('NFD').replace(/\p{M}/gu, '');
  const all = CATEGORIES.flatMap((c) => c.words);
  for (const a of all) for (const b of all) assert.equal(sameWord(a, b), bare(a) === bare(b), `${a} / ${b}`);
});

test('ce era scris când a expirat timpul contează', () => {
  const h = table(4);
  h.toVote();
  h.allVote(h.fake());
  h.do(h.fake(), 'pick', h.g.s.word);
  h.wait(61000);
  assert.equal(h.g.s.last.how, 'stolen');
});
