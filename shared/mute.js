// Sunetul oprit rămâne oprit în toate jocurile de pe telefonul acesta.
const KEY = 'sdj.muted';
let muted = false;
try { muted = localStorage.getItem(KEY) === '1'; } catch { /* navigare privată */ }

export const isMuted = () => muted;
export function setMuted(on) {
  muted = on;
  try { localStorage.setItem(KEY, on ? '1' : ''); } catch { /* navigare privată */ }
}
export const muteText = () => (muted ? 'Pornește sunetul' : 'Oprește sunetul');
