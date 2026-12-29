import { connect, topics, openState, store, rid, hash, rp, esc, STEPS, board, history, nameOf } from './core.js';
const $ = i => document.getElementById(i), room = new URLSearchParams(location.search).get('r') || '';
let me = store.get('lelang-me') || {}, st = null, seen = 0, link = 0, pend = null, joinT = 0;
if (!me.secret) { me.secret = rid(); store.set('lelang-me', me); }
const id = await hash(me.secret, 10), T = topics(room);
const mine = () => st?.players.find(p => p.id === id);
const say = t => { $('msg').textContent = t; };
const net = connect(T.state, async raw => {
  const s = await openState(room, raw);
  if (!s) return;
  // Detak ulang punya v yang sama tapi waktu baru; pesan titipan lama tidak dihitung sebagai tanda hidup.
  if (st && (s.v < st.v || (s.v === st.v && s.at <= st.at))) return;
  if (st) seen = Date.now();
  else if (Math.abs(Date.now() - s.at) < 12000) seen = Date.now();
  const old = st; st = s;
  if (pend) {
    if (s.r !== pend.r || s.price !== pend.base) { say(s.leader === id && s.price === pend.amt ? 'Bid kamu masuk!' : 'Keduluan! Coba lagi.'); pend = null; }
  } else if (old && old.leader === id && s.leader && s.leader !== id && s.r === old.r) say('Bid kamu disalip!');
  if (old && old.phase !== s.phase) { if (s.phase === 'sold' || s.r !== old.r) say(''); if (['once', 'twice', 'sold'].includes(s.phase)) navigator.vibrate?.(s.phase === 'sold' ? 300 : 100); }
  draw();
}, n => { link = n; draw(); });
const live = () => link > 0 && Date.now() - seen < 12000;

function draw() {
  $('net').textContent = !room ? 'Link tidak lengkap. Minta link lagi ke Harry.' : !link ? 'Menyambung...' : !live() ? 'Menunggu layar juru lelang...' : '';
  const p = mine();
  $('join').hidden = !!me.name || !room; $('game').hidden = !me.name;
  if (!me.name) return;
  const ph = p && st ? st.phase : 'wait', lead = st && st.leader === id;
  $('stage').className = 'stage ' + ph;
  $('call').textContent = { wait: 'Sebentar ya, ' + me.name, idle: st?.r ? 'Tunggu barang berikutnya' : 'Siap-siap!', open: 'Barang ' + st?.r, once: 'Going once...', twice: 'Going twice...', sold: 'SOLD!' }[ph];
  $('price').textContent = ['open', 'once', 'twice', 'sold'].includes(ph) ? rp(st.price) : p ? rp(p.bal) : '';
  $('who').textContent = ph === 'wait' ? 'Sedang didaftarkan' : ph === 'idle' ? 'Saldo kamu' : lead ? (ph === 'sold' ? 'Kamu yang menang!' : 'Kamu memimpin') : st.leader ? nameOf(st, st.leader) : 'Belum ada bid';
  const can = p && live() && !lead && !pend && ['open', 'once', 'twice'].includes(ph);
  $('bids').innerHTML = STEPS.map(n => { const a = (st?.price || 0) + n; return `<button class="gold" data-n="${n}" ${can && a <= p.bal ? '' : 'disabled'}>+${n / 1000}k<small>${['open', 'once', 'twice'].includes(ph) ? 'jadi ' + rp(a) : '&nbsp;'}</small></button>`; }).join('');
  if (st && p) { $('bal').innerHTML = board(st, id); $('log').innerHTML = history(st); $('logbox').hidden = !st.log.length; }
}
$('bids').onclick = e => {
  const n = +e.target.closest('button')?.dataset.n;
  if (!n || pend || !live()) return;
  const b = pend = { r: st.r, base: st.price, amt: st.price + n };
  if (!net.send(T.inbox, JSON.stringify({ t: 'bid', k: me.secret, m: rid(), r: b.r, base: b.base, step: n }))) { pend = null; say('Belum terkirim, coba lagi.'); return; }
  say('Mengirim bid...'); draw();
  setTimeout(() => { if (pend === b) { pend = null; say('Belum terkirim, coba lagi.'); draw(); } }, 5000);
};
$('jf').onsubmit = e => { e.preventDefault(); const n = $('name').value.trim(); if (!n) return; me.name = n; store.set('lelang-me', me); draw(); hello(); };
function hello() {
  if (!me.name || !room) return;
  const now = Date.now();
  if (now - joinT < (mine() ? 9000 : 1900)) return;
  if (net.send(T.inbox, JSON.stringify({ t: 'hi', k: me.secret, n: me.name }))) joinT = now;
}
setInterval(() => { hello(); draw(); }, 2000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { joinT = 0; hello(); } });
draw();
