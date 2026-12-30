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
    take(name, n, now, g = 0) { if (n > 0) q.push({ name, n, g, due: now + hold }); },
    back(name, n) {
      for (const t of q) { if (t.name !== name || n <= 0) continue; const m = Math.min(t.n, n); if (t.g && t.n) t.g = Math.round(t.g * (t.n - m) / t.n); t.n -= m; n -= m; }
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

// Sweetness shown next to each fruit: a fixed rule from the freshness verdict, chosen by the team. Not a measurement.
const SWEET = { apple: { fresh: 80, check: 50, spoiled: 20 }, orange: { fresh: 52, check: 40, spoiled: 15 } };
const STATE = { fresh: ['Fresh', 'Segar'], check: ['Check', 'Semak'], spoiled: ['Spoiled', 'Rosak'] };
export const sweetness = (name, state) => (SWEET[name] && SWEET[name][state]) || 0;

// fruits = [{ name: 'apple', state: 'fresh' }], one card per fruit in the picture
export function sweetHtml(fruits, L) {
  const cards = fruits.filter((f) => sweetness(f.name, f.state)).map((f) => {
    const p = f.sweet ?? sweetness(f.name, f.state), name = L(...ONE[f.name]);
    return `<div class="lw-sw is-${f.state}"><strong>${name[0].toUpperCase()}${name.slice(1)}</strong><div class="lw-ring" style="--p:${p}" role="img" aria-label="${L('Estimated sweetness', 'Anggaran kemanisan')} ${p}%"><span><b>${p}%</b><i>${L('Sweet', 'Manis')}</i></span></div>
      ${f.g ? `<span class="lw-g">≈${f.g} g</span>` : ''}<em>${L(...STATE[f.state])}</em></div>`;
  }).join('');
  return cards ? `<div class="lw-side"><div class="lw-sweet">${cards}</div><p class="lw-sw-note">${L('Estimates: sweetness from freshness and colour, weight from size. Not measured.', 'Anggaran: kemanisan daripada kesegaran dan warna, berat daripada saiz. Bukan diukur.')}</p></div>` : '';
}

// one entry per fruit from the steady counts; empty until the freshness counts have settled (or if the freshness model did not load)
export function sweetFruits(steady, rot, chk) {
  if (!steady || !rot || !chk) return [];
  return Object.entries(steady).flatMap(([name, total]) => {
    const spoiled = Math.min(rot[name] || 0, total), check = Math.min(chk[name] || 0, total - spoiled);
    return [['fresh', total - spoiled - check], ['check', check], ['spoiled', spoiled]].flatMap(([state, n]) => Array.from({ length: n }, () => ({ name, state })));
  });
}

// phone screen: the same cards from what the camera last sent; hidden when the camera has gone quiet
export const viewSweetHtml = (rs, L, now = Date.now()) => (rs && now - rs.got < 15000 ? sweetHtml(rs.cards || [], L) : '');

// Weight from apparent size. SLOPE is the regression learned on ECUSTFD's weighed fruit (top view): weight ~ area ^ SLOPE, see ai/training/weight/fit_weight.py.
// GRAMS = [lightest, average, heaviest] around the team's scale readings (4 apples = 550 g, one orange = 210 g).
// shortcut: the first steady reading of a fruit counts as average size (no camera calibration), so start with a medium one; add a calibration step if this must be accurate.
const GRAMS = { apple: [120, 137.5, 160], orange: [180, 210, 240] };
const SLOPE = { apple: 1.08, orange: 0.69 };
const area = (b) => (b.x2 - b.x1) * (b.y2 - b.y1);
export const midArea = (boxes) => { const a = boxes.map(area).sort((x, y) => x - y); return a.length ? (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2 : 0; };
export function grams(name, box, ref) {
  const [lo, avg, hi] = GRAMS[name];
  const g = box && ref ? avg * (area(box) / ref) ** SLOPE[name] : avg;
  return Math.round(Math.min(hi, Math.max(lo, g)) / 5) * 5;
}
// A fresh fruit's sweetness moves inside this range with its colour (ripeness() in watchFresh.js). A rule of thumb, not a sugar reading.
const FRESH_RANGE = { apple: [74, 82], orange: [45, 60] };
export function colourSweet(name, col) {
  const [lo, hi] = FRESH_RANGE[name];
  return Math.round(lo + (hi - lo) * col);
}
// gives each card the weight and sweetness of a box with the same fruit and state, left to right so two apples do not swap;
// a change of 2 points or less against the previous card is camera noise and is ignored.
export function weigh(fruits, boxes, refs, prev = []) {
  const left = [...boxes].sort((a, b) => a.x1 - b.x1);
  return fruits.map((f, n) => {
    let i = left.findIndex((b) => b.name === f.name && b.state === f.state);
    if (i < 0) i = left.findIndex((b) => b.name === f.name);
    const box = i < 0 ? null : left.splice(i, 1)[0];
    const card = { ...f, g: grams(f.name, box, refs[f.name]) };
    if (f.state === 'fresh' && box && box.col != null) {
      const p = prev[n], v = colourSweet(f.name, box.col);
      card.sweet = p && p.name === f.name && p.sweet != null && Math.abs(p.sweet - v) <= 2 ? p.sweet : v;
    }
    return card;
  });
}

// grams that left the shelf: each fruit still there claims the nearest one from the last clear picture; the rest were taken.
export function takenGrams(before, after) {
  const left = [...before];
  for (const a of after) {
    if (!left.length) break;
    let k = 0;
    for (let i = 1; i < left.length; i++) if (Math.hypot(left[i].x - a.x, left[i].y - a.y) < Math.hypot(left[k].x - a.x, left[k].y - a.y)) k = i;
    left.splice(k, 1);
  }
  return left.reduce((s, b) => s + (b.g || 0), 0);
}
export const centres = (boxes, name) => boxes.filter((b) => b.name === name).map((b) => ({ x: (b.x1 + b.x2) / 2, y: (b.y1 + b.y2) / 2, g: b.g }));
