// Obiectele și intrările. `two` e cum le cere la telefon, `ban` cuvântul pe care
// cel sunat nu are voie să îl spună.
export const THINGS = {
  key: { name: 'Cheie', two: 'două chei', ban: 'cheie' },
  candle: { name: 'Lumânare', two: 'două lumânări', ban: 'lumânare' },
  axe: { name: 'Topor', two: 'două topoare', ban: 'topor' },
  garlic: { name: 'Usturoi', two: 'două căpățâni de usturoi', ban: 'usturoi' },
  hammer: { name: 'Ciocan', two: 'două ciocane', ban: 'ciocan' },
  plank: { name: 'Scândură', two: 'două scânduri', ban: 'scândură' },
  rope: { name: 'Frânghie', two: 'două frânghii', ban: 'frânghie' },
  padlock: { name: 'Lacăt', two: 'două lacăte', ban: 'lacăt' },
  matches: { name: 'Chibrit', two: 'două chibrituri', ban: 'chibrit' },
  lantern: { name: 'Felinar', two: 'două felinare', ban: 'felinar' },
  bell: { name: 'Clopot', two: 'două clopote', ban: 'clopot' },
  horseshoe: { name: 'Potcoavă', two: 'două potcoave', ban: 'potcoavă' },
};
export const MASK = 'mask'; // nu ajută la nimic și nu poate fi lăsată jos, doar dată altcuiva
export const nameOf = (kind) => (kind === MASK ? 'Masca' : THINGS[kind].name);

// `at` intră în „Sunt lângă ...”.
export const DOORS = {
  front: { name: 'Ușa din față', at: 'ușa din față' },
  back: { name: 'Ușa din spate', at: 'ușa din spate' },
  chimney: { name: 'Hornul', at: 'horn' },
  attic: { name: 'Podul', at: 'pod' },
  cellar: { name: 'Pivnița', at: 'pivniță' },
  bath: { name: 'Geamul de la baie', at: 'geamul de la baie' },
  kitchen: { name: 'Geamul de la bucătărie', at: 'geamul de la bucătărie' },
  balcony: { name: 'Balconul', at: 'balcon' },
  shed: { name: 'Magazia', at: 'magazie' },
  hatch: { name: 'Trapa din podea', at: 'trapa din podea' },
};
