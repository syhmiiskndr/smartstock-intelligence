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
      if (was > 0 && now === 0) ev.push({ type: 'out' });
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

// D = { shelf, log }; returns the steady counts line and the latest events
export function logHtml(D, L, esc) {
  const s = D.shelf.steady, h = s ? Object.entries(s).map(([n, v]) => `${n} ${v}`).join(' · ') : L('Counting…', 'Mengira…');
  return `<p class="demo-note" style="margin:10px 2px 0">${L('Steady on the shelf: ', 'Stabil di rak: ')}${esc(h)}</p>`
    + D.log.map((e) => `<p class="lw-ev ${e.type}"><time>${e.at.toLocaleTimeString([], { hour12: false })}</time> ${esc(eventText(e, L))}</p>`).join('');
}

export function eventText(e, L) {
  if (e.type === 'out') return L('Out of stock: the shelf is empty', 'Stok habis: rak kosong');
  if (e.type === 'took') return L(`Someone took ${e.n} ${e.name}`, `Ada orang ambil ${e.n} ${MS[e.name] || e.name}`);
  return L(`${e.n} ${e.name} added`, `${e.n} ${MS[e.name] || e.name} ditambah`);
}
