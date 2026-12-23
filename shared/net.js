// Legătura dintre telefoane, fără server propriu.
//
// GitHub Pages servește doar fișiere, așa că mesajele trec prin brokeri MQTT
// publici. Totul e criptat: codul camerei dă cheia camerei, iar ce e secret
// (rolul fiecăruia) se criptează separat pentru fiecare telefon, cu ECDH.
// Fiecare mesaj pleacă prin toți brokerii deodată; primul care ajunge contează.
import mqtt from './vendor/mqtt.esm.js';

const BROKERS = globalThis.__BROKERS__ || [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];
const BEAT_MS = 5000;
const RESEND_MS = 2500;
const ALPHABET = 'ABCDEFGHJKLMNPRSTUVXYZ23456789';

const enc = new TextEncoder();
const dec = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n) => crypto.getRandomValues(new Uint8Array(n));
export const randomId = () => [...rand(8)].map((b) => b.toString(16).padStart(2, '0')).join('');

export function newCode() {
  let out = '';
  while (out.length < 5) {
    const [b] = rand(1);
    if (b < 240) out += ALPHABET[b % ALPHABET.length];
  }
  return out;
}
export const cleanCode = (s) => s.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

async function roomSecrets(code) {
  const base = await crypto.subtle.importKey('raw', enc.encode(code), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('seara-de-jocuri/1'), iterations: 150000 }, base, 384));
  const key = await crypto.subtle.importKey('raw', bits.slice(0, 32), 'AES-GCM', false, ['encrypt', 'decrypt']);
  const topic = [...bits.slice(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return { key, topic: `sdj1/${topic}` };
}

async function seal(key, data) {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(data)));
  return { v: b64(iv), c: b64(ct) };
}
async function open(key, box) {
  const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(box.v) }, key, unb64(box.c));
  return JSON.parse(dec.decode(pt));
}

// Identitatea telefonului rămâne salvată, ca un refresh să nu te scoată din joc.
export async function loadIdentity(store = localStorage) {
  const saved = JSON.parse(store.getItem('sdj.id') || 'null');
  if (saved) return saved;
  const pair = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
  const id = {
    pid: randomId(),
    priv: await crypto.subtle.exportKey('jwk', pair.privateKey),
    pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)),
  };
  store.setItem('sdj.id', JSON.stringify(id));
  return id;
}
async function pairKey(identity, otherPub) {
  const curve = { name: 'ECDH', namedCurve: 'P-256' };
  const priv = await crypto.subtle.importKey('jwk', identity.priv, curve, false, ['deriveKey']);
  const pub = await crypto.subtle.importKey('raw', unb64(otherPub), curve, false, []);
  return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, priv, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

class Bus {
  constructor(topics, onMessage, onStatus) {
    this.seen = new Set();
    this.clients = BROKERS.map((url) => {
      const c = mqtt.connect(url, { reconnectPeriod: 3000, connectTimeout: 10000, keepalive: 30, clientId: `sdj_${randomId()}` });
      c.on('connect', () => { c.subscribe(topics); onStatus(this.online()); });
      c.on('close', () => onStatus(this.online()));
      c.on('error', () => {});
      c.on('message', (topic, payload) => {
        let msg;
        try { msg = JSON.parse(dec.decode(payload)); } catch { return; }
        if (!msg || typeof msg.i !== 'string' || this.seen.has(msg.i)) return;
        this.seen.add(msg.i);
        if (this.seen.size > 2000) this.seen.delete(this.seen.values().next().value);
        Promise.resolve(onMessage(topic, msg)).catch(() => {}); // mesaj stricat sau străin
      });
      return c;
    });
    this.wake = () => {
      if (document.visibilityState !== 'visible') return;
      for (const c of this.clients) if (!c.connected) c.reconnect();
    };
    document.addEventListener('visibilitychange', this.wake);
  }
  online() { return this.clients.some((c) => c.connected); }
  send(topic, msg) {
    const text = JSON.stringify({ i: randomId(), ...msg });
    for (const c of this.clients) if (c.connected) c.publish(topic, text);
  }
  close() {
    document.removeEventListener('visibilitychange', this.wake);
    for (const c of this.clients) c.end(true);
  }
}

// Telefonul gazdă ține jocul. `game` oferă join, act, seen și viewFor.
export async function hostRoom({ code, identity, game, onStatus = () => {} }) {
  const { key, topic } = await roomSecrets(code);
  const keys = new Map();
  const keyFor = (pub) => {
    if (!keys.has(pub)) keys.set(pub, pairKey(identity, pub));
    return keys.get(pub);
  };
  const beat = async () => bus.send(`${topic}/c`, await seal(key, { t: 'beat', pub: identity.pub, rev: game.rev }));
  const push = async (player) => {
    if (player.id === identity.pid) return;
    bus.send(`${topic}/c/${player.id}`, await seal(await keyFor(player.pub), game.viewFor(player.id)));
  };
  const bus = new Bus([`${topic}/h`], async (_, msg) => {
    if (!msg.from) {
      const m = await open(key, msg);
      if (m.t === 'hello') return beat();
      if (m.t === 'join') {
        const player = game.join(m);
        if (player) await push(player);
        else bus.send(`${topic}/c`, await seal(key, { t: 'refuse', pid: m.pid, why: game.refusal(m) }));
      }
      return;
    }
    const player = game.player(msg.from);
    if (!player) return;
    const m = await open(await keyFor(player.pub), msg);
    game.seen(player.id);
    if (m.t === 'acts') { game.act(player.id, m.acts); await push(player); }
    if (m.t === 'sync') await push(player);
  }, onStatus);
  const timer = setInterval(beat, BEAT_MS);
  return {
    broadcast() { for (const p of game.players) push(p); },
    async kick(pid) { bus.send(`${topic}/c`, await seal(key, { t: 'refuse', pid, why: 'kicked' })); },
    async close() {
      clearInterval(timer);
      bus.send(`${topic}/c`, await seal(key, { t: 'closed' }));
      setTimeout(() => bus.close(), 500);
    },
  };
}

export async function joinRoom({ code, identity, name, onView, onRefuse, onClosed, onStatus = () => {} }) {
  const { key, topic } = await roomSecrets(code);
  let hostPub = null;
  let pair = null;
  let rev = -1;
  let seq = Date.now();
  let pending = [];
  let lastHeard = 0;
  const toHost = async (m) => bus.send(`${topic}/h`, { from: identity.pid, ...(await seal(await pair, m)) });
  const openly = async (m) => bus.send(`${topic}/h`, await seal(key, m));
  const flush = () => pair && pending.length && toHost({ t: 'acts', acts: pending });

  const bus = new Bus([`${topic}/c`, `${topic}/c/${identity.pid}`], async (from, msg) => {
    if (from === `${topic}/c`) {
      const m = await open(key, msg);
      if (m.t === 'refuse' && m.pid === identity.pid) onRefuse(m.why);
      if (m.t === 'closed') onClosed();
      if (m.t !== 'beat') return;
      lastHeard = Date.now();
      if (m.pub !== hostPub) { hostPub = m.pub; pair = pairKey(identity, hostPub); rev = -1; }
      if (rev < 0) await openly({ t: 'join', pid: identity.pid, pub: identity.pub, name });
      else if (m.rev !== rev) await toHost({ t: 'sync' });
      return;
    }
    if (!pair) return;
    const view = await open(await pair, msg);
    if (view.rev < rev) return; // a ajuns târziu, avem deja una mai nouă
    lastHeard = Date.now();
    rev = view.rev;
    pending = pending.filter((a) => a.seq > view.ack);
    onView(view);
  }, onStatus);

  let ticks = 0;
  const timer = setInterval(() => {
    if (rev < 0) openly({ t: 'hello' });
    else if (pending.length) flush();
    else if (++ticks % 4 === 0) toHost({ t: 'sync' });
  }, RESEND_MS);
  return {
    act(type, data = {}) { pending.push({ seq: ++seq, type, ...data }); flush(); },
    hostSilentFor: () => (lastHeard ? Date.now() - lastHeard : 0),
    close() { clearInterval(timer); bus.close(); },
  };
}
