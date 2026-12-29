// Dipakai index.html (peserta) dan host.html (juru lelang).
// Layar juru lelang adalah sumber data. Broker MQTT publik hanya mengantar pesan;
// tiap status ditandatangani, dan kode ruang = hash kunci publik juru lelang.
const enc = new TextEncoder(), dec = new TextDecoder();
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, SG = { name: 'ECDSA', hash: 'SHA-256' };
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const hash = async (s, n) => b64(await crypto.subtle.digest('SHA-256', enc.encode(s))).slice(0, n);
export const rid = () => b64(crypto.getRandomValues(new Uint8Array(15)));
export const rp = n => (n / 1000).toLocaleString('id-ID') + 'k';
export const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
export const STEPS = [5000, 10000, 20000];
export const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { } }
};

export async function newKey() {
  const j = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey(EC, true, ['sign', 'verify'])).privateKey);
  return [j.x, j.y, j.d].join('.');
}
export async function loadKey(s) {
  const [x, y, d] = s.split('.');
  const priv = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y, d }, EC, false, ['sign']);
  const pub = x + '.' + y;
  return { pub, room: await hash(pub, 16), sign: async t => b64(await crypto.subtle.sign(SG, priv, enc.encode(t))) };
}
export async function sealState(key, st) {
  const t = JSON.stringify(st);
  return JSON.stringify({ p: key.pub, t, s: await key.sign(t) });
}
export async function openState(room, raw) {
  try {
    const m = JSON.parse(raw);
    if (await hash(m.p, 16) !== room) return null;
    const [x, y] = m.p.split('.');
    const k = await crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', x, y }, EC, false, ['verify']);
    return await crypto.subtle.verify(SG, k, unb64(m.s), enc.encode(m.t)) ? JSON.parse(m.t) : null;
  } catch { return null; }
}

// Dua broker sekaligus: kalau satu mati, satunya tetap jalan.
const local = ['localhost', '127.0.0.1'].includes(location.hostname) && new URLSearchParams(location.search).get('b');
const BROKERS = local ? local.split(',') : ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt'];
export function connect(topic, onMsg, onLink) {
  const cs = BROKERS.map(u => {
    const c = mqtt.connect(u, { clientId: 'bma-' + rid(), clean: true, keepalive: 20, reconnectPeriod: 1500, connectTimeout: 8000, queueQoSZero: false });
    c.on('connect', () => c.subscribe(topic, { qos: 1 }));
    c.on('message', (_, p) => onMsg(dec.decode(p)));
    c.on('error', () => { });
    for (const e of ['connect', 'close', 'offline']) c.on(e, () => onLink(cs.filter(x => x.connected).length));
    return c;
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cs.forEach(c => c.connected || c.reconnect()); });
  return {
    up: () => cs.filter(c => c.connected).length,
    send(t, msg, retain) { let n = 0; for (const c of cs) if (c.connected) { c.publish(t, msg, { qos: 1, retain: !!retain }); n++; } return n; }
  };
}
export const topics = room => ({ state: `bakmiahok-lelang/${room}/state`, inbox: `bakmiahok-lelang/${room}/in` });

export function board(st, meId) {
  return st.players.slice().sort((a, b) => b.bal - a.bal || a.name.localeCompare(b.name)).map(p => `
    <li class="${p.id === meId ? 'me' : ''}${p.id === st.leader && st.phase !== 'sold' ? ' lead' : ''}">
      <span class="nm">${esc(p.name)}${p.magang ? ' <small>magang</small>' : ''}${p.id === meId ? ' <small>kamu</small>' : ''}</span>
      <b>${rp(p.bal)}</b><i style="width:${Math.max(0, Math.min(100, p.bal / 2000))}%"></i></li>`).join('');
}
export function history(st) {
  return st.log.slice().reverse().map(l => `<li><span>Barang ${l.r}</span><span class="nm">${l.name ? esc(l.name) : 'Tidak laku'}</span><b>${l.name ? rp(l.price) : ''}</b></li>`).join('');
}
export const nameOf = (st, id) => st.players.find(p => p.id === id)?.name || '';
