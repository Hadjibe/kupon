import { connect, topics, openState, sealState, newKey, loadKey, store, rid, hash, rp, esc, STEPS, history, nameOf } from './core.js';
const $ = i => document.getElementById(i), FULL = 200000;
let ks = location.hash.slice(1);
if (ks.split('.').length !== 3) { ks = store.get('lelang-key') || await newKey(); window.history.replaceState(null, '', '#' + ks); }
store.set('lelang-key', ks);
const key = await loadKey(ks), T = topics(key.room), SK = 'lelang-st-' + key.room, inst = rid();
const fresh = () => ({ v: 0, r: 0, phase: 'idle', price: 0, leader: null, players: [], log: [], undo: null });
let st = store.get(SK) || fresh(), ready = false, moved = false, link = 0, busy = Promise.resolve();
const online = {}, done = new Set();
const plink = new URL('index.html', location.href); plink.hash = ''; plink.search = '?r=' + key.room;
if (['localhost', '127.0.0.1'].includes(location.hostname)) { const b = new URLSearchParams(location.search).get('b'); if (b) plink.searchParams.set('b', b); }
plink.pathname = plink.pathname.replace(/index\.html$/, '');
$('plink').textContent = plink.href;

const net = connect(T.state, async raw => {
  const s = await openState(key.room, raw);
  if (!s || s.inst === inst) return;
  if (!ready) { if (s.v > st.v) st = { ...s, undo: null }; }
  else if (s.v > st.v) { moved = true; draw(); }       // halaman ini dibuka di perangkat lain
}, n => { link = n; if (n && ready) push(); draw(); });
const inbox = connect(T.inbox, raw => { if (ready && !moved) busy = busy.then(() => take(raw)).catch(() => { }); }, () => { });

function push() {                                       // kirim status tanpa mengubahnya
  if (moved || !ready) return;
  st.at = Date.now(); st.inst = inst;
  const { undo, ...pub } = st;
  sealState(key, pub).then(m => net.send(T.state, m, true));
}
function change(f) { f(); st.v++; store.set(SK, st); push(); draw(); }
const act = f => { if (ready && !moved) change(f); };
const P = id => st.players.find(p => p.id === id);
const LIVE = ['open', 'once', 'twice'];

async function take(raw) {
  let m; try { m = JSON.parse(raw); } catch { return; }
  if (typeof m.k !== 'string' || m.k.length > 40) return;
  const id = await hash(m.k, 10);
  if (m.t === 'hi') {
    const was = online[id]; online[id] = Date.now();
    if (!P(id)) {
      if (st.players.length >= 60) return;
      let n = String(m.n || '').trim().slice(0, 20) || 'Tanpa nama', i = 2; const base = n;
      while (st.players.some(p => p.name.toLowerCase() === n.toLowerCase())) n = base + ' ' + i++;
      change(() => st.players.push({ id, name: n, bal: FULL, magang: false }));
    } else if (!was) draw();
  } else if (m.t === 'bid') {
    if (typeof m.m !== 'string' || done.has(m.m)) return;
    done.add(m.m); online[id] = Date.now();
    if (!bid(id, m.r, m.base, m.step)) push();
  }
}
function bid(id, r, base, step) {
  const p = P(id);
  if (!p || !LIVE.includes(st.phase) || r !== st.r || base !== st.price || !STEPS.includes(step) || st.leader === id || st.price + step > p.bal) return false;
  change(() => { st.price += step; st.leader = id; st.phase = 'open'; });
  return true;
}
const snap = () => { st.undo = JSON.stringify({ phase: 'twice', price: st.price, leader: st.leader, r: st.r }); };
const acts = {
  start: () => act(() => { st.r++; st.phase = 'open'; st.price = 0; st.leader = null; st.undo = null; }),
  once: () => act(() => { st.phase = 'once'; }),
  twice: () => act(() => { st.phase = 'twice'; }),
  sold: () => act(() => { const p = P(st.leader); if (!p || st.phase !== 'twice') return; snap(); p.bal -= st.price; st.log.push({ r: st.r, id: p.id, name: p.name, price: st.price }); st.phase = 'sold'; }),
  skip: () => act(() => { st.log.push({ r: st.r, name: null, price: 0 }); st.phase = 'idle'; st.leader = null; st.price = 0; }),
  undo: () => act(() => { if (!st.undo) return; const u = JSON.parse(st.undo), p = P(u.leader); if (p) p.bal += u.price; st.log.pop(); Object.assign(st, u, { phase: 'open', undo: null }); })
};
const btn = (a, t, g, off) => `<button data-a="${a}" class="${g ? 'gold' : ''}" ${off ? 'disabled' : ''}>${t}</button>`;
let sig = '';
function draw() {
  $('net').textContent = moved ? 'Lelang sedang dijalankan di perangkat lain. Muat ulang halaman ini untuk mengambil alih.' : !link || !ready ? 'Menyambung...' : '';
  const ph = st.phase, on = LIVE.includes(ph), off = !ready || moved || !link;
  $('stage').className = 'stage ' + ph;
  $('call').textContent = { idle: st.r ? 'Siap barang berikutnya' : 'Belum mulai', open: 'Barang ' + st.r, once: 'Going once...', twice: 'Going twice...', sold: 'SOLD!' }[ph];
  $('price').textContent = ph === 'idle' ? '' : rp(st.price);
  $('who').textContent = ph === 'idle' ? '' : nameOf(st, st.leader) || 'Belum ada bid';
  const now = Date.now(), my = P('host');
  const html = on
    ? `<div class="row">${btn('once', 'Going once', ph === 'open', off || !st.leader || ph !== 'open')}${btn('twice', 'Going twice', ph === 'once', off || ph !== 'once')}${btn('sold', 'SOLD', ph === 'twice', off || ph !== 'twice')}</div>` + (st.leader ? '' : `<div class="row">${btn('skip', 'Lewati, tidak ada yang bid', 0, off)}</div>`)
    : `<div class="row">${btn('start', 'Mulai barang ' + (st.r + 1), 1, off || !st.players.length)}</div>` + (ph === 'sold' && st.undo ? `<div class="row">${btn('undo', 'Batalkan sold', 0, off)}</div>` : '');
  const mine = my ? `<h2>Bid kamu (saldo ${rp(my.bal)})</h2><div class="row bids">${STEPS.map(n => `<button class="gold" data-bid="${n}" ${!off && on && st.leader !== 'host' && st.price + n <= my.bal ? '' : 'disabled'}>+${n / 1000}k</button>`).join('')}</div>` : '';
  const pls = st.players.map(p => `<div class="pl" data-id="${esc(p.id)}"><span class="on ${p.id === 'host' || now - (online[p.id] || 0) < 25000 ? 'y' : ''}">${esc(p.name)}${p.magang ? ' <small>magang</small>' : ''}</span><b>${rp(p.bal)}</b><span class="b"><button data-p="magang">${p.magang ? 'Jadikan 200k' : 'Magang 100k'}</button><button data-p="min" aria-label="Kurangi saldo 5k">-5k</button><button data-p="plus" aria-label="Tambah saldo 5k">+5k</button><button data-p="del" ${on && st.leader === p.id ? 'disabled' : ''}>Hapus</button></span></div>`).join('') || '<p>Belum ada yang masuk.</p>';
  const next = html + mine + pls + st.log.length + st.v;
  if (next === sig) return; sig = next;                 // jangan ganti tombol yang sedang ditekan
  $('ctl').innerHTML = html; $('mine').innerHTML = mine; $('pls').innerHTML = pls;
  $('cnt').textContent = st.players.length ? `(${st.players.length})` : '';
  $('log').innerHTML = history(st); $('logbox').hidden = !st.log.length;
  $('play').textContent = my ? 'Saya tidak ikut main' : 'Saya ikut main juga';
}
$('ctl').onclick = e => { const a = e.target.closest('button')?.dataset.a; if (a) acts[a](); wake(); };
$('mine').onclick = e => { const n = +e.target.closest('button')?.dataset.bid; if (n && ready && !moved) bid('host', st.r, st.price, n); };
const armed = {};
function sure(b, k, f) {                                // tekan dua kali untuk yang menghapus data
  if (armed[k] > Date.now()) { armed[k] = 0; $('msg').textContent = ''; return f(); }
  armed[k] = Date.now() + 4000; b.textContent = 'Tekan lagi untuk yakin'; setTimeout(() => { sig = ''; draw(); $('reset').textContent = 'Mulai ulang dari awal'; }, 4000);
}
$('pls').onclick = e => {
  const b = e.target.closest('button'); if (!b) return;
  const id = b.closest('.pl').dataset.id, p = P(id), a = b.dataset.p; if (!p) return;
  // Magang mengubah modal awal, jadi selisih 100k; yang sudah terpakai tetap terpakai.
  if (a === 'magang') act(() => { p.bal = Math.max(0, p.bal + (p.magang ? 1 : -1) * FULL / 2); p.magang = !p.magang; });
  if (a === 'min') act(() => { p.bal = Math.max(0, p.bal - 5000); });
  if (a === 'plus') act(() => { p.bal += 5000; });
  if (a === 'del') sure(b, id, () => act(() => { if (st.leader === id && LIVE.includes(st.phase)) return; st.players = st.players.filter(q => q !== p); delete online[id]; }));
};
$('play').onclick = () => act(() => {
  if (P('host')) { if (st.leader !== 'host' || !LIVE.includes(st.phase)) st.players = st.players.filter(p => p.id !== 'host'); }
  else st.players.push({ id: 'host', name: 'Harry', bal: FULL, magang: false });
});
$('reset').onclick = e => sure(e.target, 'reset', () => act(() => { Object.assign(st, { r: 0, phase: 'idle', price: 0, leader: null, log: [], undo: null }); st.players.forEach(p => { p.bal = p.magang ? FULL / 2 : FULL; }); }));
$('copy').onclick = () => navigator.clipboard.writeText(plink.href).then(() => { $('copy').textContent = 'Tersalin'; }, () => { $('msg').textContent = 'Tidak bisa menyalin. Tekan lama link-nya.'; });
$('share').onclick = () => navigator.share ? navigator.share({ title: 'Lelang Bakmi Ahok', url: plink.href }).catch(() => { }) : $('copy').click();
let lock; async function wake() { try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); push(); } });
wake(); draw();
// Tunggu status titipan dari broker dulu, supaya pindah perangkat tidak menimpa data lama.
const t0 = Date.now(), boot = setInterval(() => {
  if (!link || (Date.now() - t0 < 3000)) return;
  clearInterval(boot); ready = true; change(() => { });
}, 300);
setInterval(() => { push(); draw(); }, 4000);
