// Turns the noisy per-frame fruit counts of Live Watch into steady counts and shelf events (out of stock, someone took stock, stock added).
// shortcut: the whole camera picture counts as the shelf (no zone yet), and a count is trusted after `hold` readings in a row (about 5 s at 0.6 fps), so a hand covering fruit for that long looks like someone taking it. Add the shelf zone when the demo table is fixed.
export const SHELF = new Set(['apple', 'orange']);
const MS = { apple: 'epal', orange: 'oren' };

export function makeShelf({ names = [...SHELF], hold = 3 } = {}) {
  let steady = null, recent = [];
  return {
    get steady() { return steady && Object.fromEntries(names.map((n, i) => [n, steady[i]])); },
    reset() { steady = null; recent = []; },
    // counts = { apple: 2, orange: 1 } from one camera frame; returns the events this reading caused
    feed(counts) {
      recent.push(names.map((n) => counts[n] || 0));
      if (recent.length > hold) recent.shift();
      if (recent.length < hold || recent.some((r) => r.join() !== recent[0].join())) return [];
      const cur = recent[0];
      if (!steady) { steady = cur; return []; }
      const was = steady.reduce((a, b) => a + b, 0), now = cur.reduce((a, b) => a + b, 0), ev = [];
      if (was > 0 && now === 0) ev.push({ type: 'out', gone: Object.fromEntries(names.map((n, i) => [n, steady[i]])) });
      names.forEach((name, i) => {
        const d = cur[i] - steady[i];
        if (d < 0 && now > 0) ev.push({ type: 'took', name, n: -d });
        if (d > 0) ev.push({ type: 'added', name, n: d });
      });
      steady = cur;
      return ev;
    },
  };
}

/* Auto-deduct waits `hold` ms after a take; a put-back of the same fruit inside that time cancels the oldest waiting takes. */
export function makePending(hold = 15000) {
  const q = [];
  return {
    take(name, n, now) { if (n > 0) q.push({ name, n, due: now + hold }); },
    back(name, n) {
      for (const t of q) { if (t.name !== name || n <= 0) continue; const m = Math.min(t.n, n); t.n -= m; n -= m; }
      for (let i = q.length - 1; i >= 0; i--) if (q[i].n <= 0) q.splice(i, 1);
    },
    due(now) { const out = []; for (let i = 0; i < q.length;) { if (q[i].due <= now) out.push(...q.splice(i, 1)); else i++; } return out; },
    list() { return q.map((t) => ({ ...t })); },
    clear() { q.length = 0; },
  };
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NAME = { apple: ['Apples', 'Epal'], orange: ['Oranges', 'Oren'] };
const ONE = { apple: ['apple', 'epal'], orange: ['orange', 'oren'] };
const label = (n, L) => (NAME[n] ? L(NAME[n][0], NAME[n][1]) : String(n));
const clock = (t) => new Date(Number(t) || 0).toLocaleTimeString([], { hour12: false });

export function eventText(e, L) {
  const n = Number(e.n) || 0, name = String(e.name);
  if (e.type === 'out') return L('Out of stock: the shelf is empty', 'Stok habis: rak kosong');
  if (e.type === 'spoiled') return L(`${n} ${name} looks spoiled`, `${n} ${MS[name] || name} nampak rosak`);
  if (e.type === 'took') return L(`Someone took ${n} ${name}`, `Ada orang ambil ${n} ${MS[name] || name}`);
  return L(`${n} ${name} added`, `${n} ${MS[name] || name} ditambah`);
}

// the newest alert (out of stock or someone took stock) that is at most ttl ms old; log is newest first, `now` is the camera's clock
export const alertNow = (log, ttl, now) => log.find((e) => e.type !== 'added' && now - Number(e.at) <= ttl) || null;

const row = (e, L) => `<p class="lw-ev ${e.type === 'out' ? 'out' : ''}"><time>${clock(e.at)}</time> ${esc(eventText(e, L))}</p>`;
// D = { shelf, log }: the activity list
export const logHtml = (D, L) => D.log.map((e) => row(e, L)).join('') || `<p class="demo-note" style="margin:6px 2px 0">${L('Nothing yet.', 'Tiada lagi.')}</p>`;

// camera screen: steady counts over the video, and a banner for a fresh alert
const bad = (rot, n, L) => (rot && Number(rot[n]) ? L(`, ${Number(rot[n])} spoiled`, `, ${Number(rot[n])} rosak`) : '');
export const countsHtml = (steady, L, rot) => {
  const pill = (text, cls = '') => `<span class="lw-pill${cls}">${text}</span>`;
  if (!steady) return pill(L('Counting…', 'Mengira…'));
  // only fruit that is in the picture now
  return Object.entries(steady).filter(([, v]) => Number(v) > 0).map(([n, v]) => pill(`${esc(label(n, L))} ${Number(v)}${bad(rot, n, L)}`, bad(rot, n, L) ? ' lw-rot' : '')).join('') || pill(L('No fruit', 'Tiada buah'));
};
export const bannerHtml = (ev, L) => (ev ? `<span class="lw-ban ${ev.type}">${esc(eventText(ev, L))}</span>` : '');

// phone screen: three tiles (apples, oranges, status) from what the camera last sent; rs = { steady, log, now (camera clock), got (this clock) }
export function tilesHtml(rs, L, now = Date.now()) {
  const fresh = rs && now - rs.got < 15000, st = (fresh && rs.steady) || {}, num = (n) => (fresh && rs.steady ? Number(st[n]) || 0 : '–');
  const al = fresh ? alertNow(rs.log || [], 30000, Number(rs.now) + (now - rs.got)) : null;
  const tile = (b, s, cls = '') => `<div class="lw-tile ${cls}"><b>${b}</b><span>${s}</span></div>`;
  const status = !fresh ? tile(L('No data', 'Tiada data'), L('Start detecting on the camera', 'Mulakan pengesanan pada kamera'), 'wait')
    : al ? tile(esc(eventText(al, L)), clock(al.at), 'bad') : tile(L('All good', 'Semua baik'), L('No alerts', 'Tiada amaran'), 'good');
  // before data arrives both fruit show "–"; after that only fruit on the shelf now
  const shown = ['apple', 'orange'].filter((k) => num(k) !== 0);
  const fruit = shown.map((k) => tile(num(k), label(k, L) + (fresh ? bad(rs.rot, k, L) : ''))).join('') || tile(0, L('No fruit', 'Tiada buah'));
  return `<div class="lw-tiles">${fruit}${status}</div>`;
}
export const lastHtml = (rs, L) => (rs && rs.log && rs.log[0] ? row(rs.log[0], L) : '');

// waiting deductions shown on the camera picture: "1 apple · 12 s", with a note when nothing can be deducted
export const pendHtml = (items, now, L) => items.map((t) => `<span class="lw-pill lw-pend-i">${esc(t.n)} ${esc((t.n === 1 && ONE[t.name] ? L(...ONE[t.name]) : label(t.name, L)).toLowerCase())} · ${Math.max(0, Math.ceil((t.due - now) / 1000))} s${t.note ? ' · ' + esc(t.note) : ''}</span>`).join('');
