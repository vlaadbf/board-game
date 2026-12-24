// Prima literă a codului spune la ce joc e masa, ca un cod scris oriunde în
// aplicație să ducă la jocul potrivit. net.js nu pune niciodată W, Q, I sau O
// într-un cod, deci pentru un joc nou mai e liber Q.
import { newCode } from './net.js';

const LETTERS = { impostor: 'W' };

export const codeFor = (id) => (LETTERS[id] ? LETTERS[id] + newCode().slice(1) : newCode());
export const gameOf = (code) => Object.keys(LETTERS).find((id) => LETTERS[id] === code[0]) || 'mafia';
