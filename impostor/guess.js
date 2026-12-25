// Spune dacă ce a scris impostorul e, cât de cât, cuvântul secret: fără
// diacritice, cu o literă greșită, la plural sau articulat.
import { CATEGORIES } from './words.js';

// Alte feluri firești de a spune același lucru.
const ALSO = {
  'Castelul Bran': ['Bran'], 'Delta Dunării': ['Delta'], 'Casa Poporului': ['Palatul Parlamentului'], 'Salina Turda': ['Salina', 'Turda'],
  Hagi: ['Gheorghe Hagi', 'Gică Hagi'], Eminescu: ['Mihai Eminescu'], 'Vlad Țepeș': ['Țepeș'], 'Nadia Comăneci': ['Nadia', 'Comăneci'],
  Ie: ['Ia', 'Ii', 'Iile'], 'Moș Crăciun': ['Moșul'], 'Șaorma': ['Shaorma', 'Shawarma'], Rummy: ['Remi'], 'Barză': ['Berze'],
  'James Bond': ['007'], 'Sherlock Holmes': ['Sherlock'], Dracula: ['Contele Dracula'],
};
const SMALL = new Set(['de', 'din', 'cu', 'la', 'al', 'a', 'ca', 'pe', 'cel', 'cea', 'un', 'o', 'niste']);
const ENDINGS = ['urilor', 'urile', 'ilor', 'elor', 'ului', 'uri', 'lor', 'ele', 'ile', 'ul', 'le', 'ii', 'ei', 'ie', 'ea', 'ia', 'a', 'e', 'i', 'u'];

const plain = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const undouble = (s) => s.replace(/(.)\1/g, '$1');
function stem(token) {
  let t = token;
  for (let cut; (cut = ENDINGS.find((e) => t.endsWith(e) && t.length - e.length >= (e[0] === 'u' && e[1] === 'l' ? 2 : 3)));) t = t.slice(0, -cut.length);
  return t.replace(/oa/g, 'o').replace(/ea/g, 'e').replace(/z$/, 'd'); // școală, școli; brad, brazi
}
function parts(text) {
  const all = plain(text).split(' ');
  const main = all.filter((t) => !SMALL.has(t));
  const tokens = (main.length ? main : all).map(undouble);
  return { whole: tokens.join(''), stems: tokens.map(stem).join(' ') };
}

// Câte litere trebuie schimbate, puse, scoase sau inversate cu vecina lor.
function edits(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}
// La cuvintele scurte o literă schimbată dă alt cuvânt (barză, varză), deci
// acolo trec doar două litere inversate.
function typo(a, b) {
  if (a[0] !== b[0]) return false;
  const swapped = a.length === b.length && [...a].sort().join('') === [...b].sort().join('');
  const allowed = b.length >= 9 ? 2 : b.length >= 6 || (swapped && b.length >= 4) ? 1 : 0;
  return edits(a, b) <= allowed;
}

const known = CATEGORIES.flatMap((c) => c.words).map(plain);
export function sameWord(guess, word) {
  const said = plain(guess);
  if (!said) return false;
  if (said === plain(word)) return true;
  if (known.includes(said)) return false; // e alt cuvânt din joc, nu o greșeală
  const g = parts(guess);
  return [word, ...(ALSO[word] || [])].some((w) => {
    const p = parts(w);
    return g.whole === p.whole || g.stems === p.stems || typo(g.whole, p.whole);
  });
}
