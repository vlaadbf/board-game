import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { count, draw, mood, points, Tilt, upOf } from '../frunte/engine.js';
import { LINES } from '../frunte/lines.js';
import { CATEGORIES } from '../frunte/words.js';
import { FIGURES } from '../shared/stitch-data.js';

test('șase categorii, fiecare cu cel puțin 100 de cuvinte diferite', () => {
  assert.equal(CATEGORIES.length, 6);
  for (const c of CATEGORIES) {
    const lower = c.words.map((w) => w.toLowerCase());
    assert.deepEqual(lower.filter((w, i) => lower.indexOf(w) !== i), [], c.name);
    assert.ok(c.words.length >= 100, `${c.name}: ${c.words.length}`);
    if (c.id === 'vedete') assert.ok(c.words.length >= 200);
    assert.ok(FIGURES[c.figure], c.figure);
    // sedilele (ş, ţ) nu sunt în font
    assert.doesNotMatch(c.words.join(), /[şţŞŢ]/);
  }
});

test('cuvintele nu se repetă până nu se termină categoria', () => {
  const all = ['a', 'b', 'c', 'd'];
  const seen = [];
  const first = all.map(() => draw(all, seen));
  assert.deepEqual([...first].sort(), all);
  // o ia de la capăt, dar nu cu ce a fost deja în runda asta
  assert.equal(draw(all, seen, ['a', 'b', 'c']), 'd');
  assert.ok(all.includes(draw(all, seen, all)));
});

const near = (a, b) => assert.ok(Math.abs(a - b) < 0.01, `${a} ~ ${b}`);
test('direcția în sus, din unghiurile telefonului', () => {
  near(upOf(0, 0).z, 1);        // pe masă, cu ecranul în sus
  near(upOf(180, 0).z, -1);     // cu fața în jos
  near(upOf(90, 0).y, 1);       // în picioare
  near(upOf(0, -90).x, 1);      // pe lat, pe o parte
  near(upOf(0, 90).x, -1);      // pe lat, pe cealaltă
});

// ține telefonul într-o poziție un timp și întoarce răspunsurile
function hand() {
  const tilt = new Tilt();
  let now = 0;
  return (beta, gamma, ms = 300) => {
    const got = [];
    let last;
    for (let t = 0; t < ms; t += 16) { last = tilt.push(upOf(beta, gamma), now += 16); if (last.answer) got.push(last.answer); }
    return { got, last };
  };
}

test('înclinarea dă un singur răspuns, pe ambele laturi', () => {
  for (const s of [1, -1]) {
    const hold = hand();
    assert.equal(hold(0, 88 * s, 900).last.onForehead, true);
    // 50 de grade spre podea: unghiurile sar peste 90
    assert.deepEqual(hold(180, -40 * s, 1500).got, ['ok']);
    assert.deepEqual(hold(0, 88 * s).got, []);
    assert.deepEqual(hold(0, 40 * s, 1500).got, ['pass']);
  }
});

test('nu răspunde la o tresărire sau înainte să fie ridicat', () => {
  const hold = hand();
  assert.deepEqual(hold(0, 0, 1000).got, []);
  hold(0, 88);
  assert.deepEqual(hold(0, 30, 60).got, []);
  assert.deepEqual(hold(0, 62, 500).got, []); // 28 de grade, prea puțin
  assert.equal(hold(85, 0, 1500).last.onForehead, false); // citit în picioare, nu la frunte
});

test('puncte și numărători', () => {
  assert.equal(points([{ ok: true }, { ok: false }, { ok: true }]), 2);
  assert.deepEqual([0, 1, 5, 6].map(mood), ['none', 'few', 'few', 'lots']);
  const say = (n) => count(n, 'cuvânt', 'cuvinte');
  assert.deepEqual([1, 2, 19, 20, 100, 110, 120].map(say),
    ['1 cuvânt', '2 cuvinte', '19 cuvinte', '20 de cuvinte', '100 de cuvinte', '110 cuvinte', '120 de cuvinte']);
});

test('fiecare replică are înregistrare', () => {
  const clips = JSON.parse(readFileSync(new URL('../frunte/audio/manifest.json', import.meta.url)));
  assert.deepEqual(clips, Object.keys(LINES).sort());
  for (const c of clips) assert.ok(existsSync(new URL(`../frunte/audio/${c}.mp3`, import.meta.url)), c);
});
