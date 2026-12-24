// Replicile celui care sună. Un apel se leagă din bucăți: salutul, ce vrea și
// cuvântul interzis.
import { DOORS, THINGS } from './things.js';

export const LINES = {
  intro: 'Stingeți lumina. Ce frumos stați toți, la masă. Eu sunt afară, în zăpadă. O să vă sun, pe rând. Să răspundeți.',
  again: 'Credeați că am plecat? Numărați ușile. Numărați-vă și pe voi.',
  hello1: 'Bună seara. Văd lumina de la fereastra ta.',
  hello2: 'Tu ești. Te-am recunoscut după respirație.',
  hello3: 'Nu închide. Ceilalți se uită la tine, dar numai eu te văd.',
  hello4: 'Iar eu. Știi ce frig e afară?',
  saved1: 'Bine. În noaptea asta, mai trăiești. Te sun eu.',
  saved2: 'Ai avut noroc. Norocul se termină, ca lumânările.',
  taken1: 'Timpul a trecut. Nu te întoarce.',
  taken2: 'Prea târziu. Sunt deja în spatele tău.',
  spoke: 'Ai spus cuvântul. L-am auzit.',
  masks: 'Unii dintre voi îmi poartă chipul. Vi-l iau înapoi, cu tot cu mâini.',
  nobody: 'Nimeni? Atunci mai aștept.',
  shut: 'E închis. Ai învățat ceva.',
  lit: 'Ai stins lumânarea. Acum nu te mai văd, dar te aud.',
  dark: 'Era deschis. Am intrat, am luat tot, și am ieșit.',
  accuse: 'Unul dintre voi îmi deschide. Ghiciți care.',
  caught: 'L-ați găsit. Păcat, îmi era drag.',
  wrong: 'Greșit. Dar mulțumesc.',
  unsure: 'Vă certați. Îmi place când vă certați.',
  win: 'S-a luminat. Ați închis tot. Bine, atunci. Vin la anul.',
  lose: 'Nu mai sunteți destui ca să țineți ușa. Intru.',
  betray: 'Mulțumesc că mi-ai deschis. Restul, nu vă ridicați.',
  ...Object.fromEntries(Object.entries(THINGS).flatMap(([k, t]) => [
    [`want-${k}`, `Vreau ${t.two}. Ai treizeci de secunde.`],
    [`ban-${k}`, `Și să nu rostești cuvântul „${t.ban}”. Te aud.`],
  ])),
  ...Object.fromEntries(Object.entries(DOORS).map(([k, d]) => [`near-${k}`, `Sunt aproape. Sunt lângă ${d.at}. E cineva acolo?`])),
};
