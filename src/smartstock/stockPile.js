/* Stock room "fruit drop": small sticker fruits fall from the top of each tile and settle at random spots up to the stock level.
   The stickers are drawn here (no image files, so it works offline). Later, a product with its own AI image can swap the
   <use> for an <img>; the drop and settle logic stays the same. Colours are CSS variables so the white sticker outline is
   the same shape drawn once more in white with a stroke (class "ol"). */

const F = (id, body) => `<g id="f-${id}">${body}</g>`;
const P = (d, v, c, extra = '') => `<path d="${d}" style="fill:var(${v},${c})" ${extra}/>`;
const E = (cx, cy, rx, ry, v, c, extra = '') => `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" style="fill:var(${v},${c})" ${extra}/>`;
const C = (cx, cy, r, v, c) => `<circle cx="${cx}" cy="${cy}" r="${r}" style="fill:var(${v},${c})"/>`;

const STRAW_SEEDS = [[-18, -4], [0, -10], [18, -4], [-24, 14], [-8, 8], [10, 8], [26, 14], [-14, 28], [4, 24], [18, 30], [0, 42]]
  .map(([x, y]) => E(x, y, 2.2, 3.2, '--c', '#FFD9B3')).join('');

export const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>${[
  F('apple', P('M20 10C28 4 38 10 36 22C34 33 26 38 20 36C14 38 6 33 4 22C2 10 12 4 20 10Z', '--a', '#E5484D') + P('M21 9C22 3 28 1 31 3C29 8 25 10 21 9Z', '--b', '#3FA34D') + E(11, 19, 2.4, 5, '--c', '#fff', 'opacity=".45"')),
  F('orange', C(20, 22, 15, '--a', '#FF9F1C') + P('M20 8C21 3 27 2 30 4C28 8 24 10 20 8Z', '--b', '#3FA34D') + C(15, 17, 2, '--c', '#FFC15E')),
  F('banana', P('M6 12C8 30 22 38 36 30C37 28 36 27 34 27C24 31 14 26 12 12C12 9 7 9 6 12Z', '--a', '#FFD43B') + P('M6 12C6 9 12 9 12 12Z', '--b', '#7A5A14')),
  F('watermelon', P('M3 14A17 17 0 0 0 37 14Z', '--b', '#2E9B4A', 'transform="translate(0 4)"') + P('M6 14A14 14 0 0 0 34 14Z', '--a', '#FF4D5E', 'transform="translate(0 4)"') + E(14, 22, 1.3, 2, '--c', '#2B1B1B') + E(20, 25, 1.3, 2, '--c', '#2B1B1B') + E(26, 22, 1.3, 2, '--c', '#2B1B1B')),
  F('papaya', P('M20 5C32 8 36 22 30 32C26 38 14 38 10 32C4 22 8 8 20 5Z', '--a', '#FF9F43') + E(17, 20, 3.5, 9, '--b', '#FFC078', 'opacity=".7"') + P('M18 5C18 1 22 1 22 5Z', '--c', '#4FA84F')),
  F('mango', P('M22 4C32 6 38 18 32 29C27 37 14 38 8 30C2 21 8 8 22 4Z', '--a', '#FFB627') + E(29, 24, 4, 8, '--b', '#FF5A4F', 'opacity=".55"') + P('M22 5C22 1 27 0 30 2C28 6 25 7 22 5Z', '--c', '#3FA34D')),
  F('grape', [[11, 13], [20, 13], [29, 13], [15.5, 22], [24.5, 22], [20, 31]].map(([x, y]) => C(x, y, 5.6, '--a', '#7B3FA0')).join('') + P('M19 2h2v8h-2Z', '--b', '#4B7F2A') + P('M21 4C22 0 28 0 31 2C29 6 24 7 21 4Z', '--c', '#3FA34D')),
  F('strawberry', `<g transform="translate(20 21) scale(.36)">${P('M0 -34C-30 -42 -50 -18 -40 14C-32 38 -12 52 0 54C12 52 32 38 40 14C50 -18 30 -42 0 -34Z', '--a', '#E5484D')}${P('M0 -30L-9 -46L-5 -33L-22 -38L-10 -26L-18 -20L-2 -24L0 -14L2 -24L18 -20L10 -26L22 -38L5 -33L9 -46Z', '--b', '#3FA34D')}${STRAW_SEEDS}</g>`),
  F('pineapple', E(20, 26, 11, 14, '--a', '#FFB000') + '<path d="M12 18L28 34M28 18L12 34M20 12V40" style="stroke:var(--d,#C77A00);stroke-width:1.2;fill:none"/>' + P('M20 13L14 3L18 10L20 1L22 10L26 3Z', '--c', '#3FA34D')),
  F('guava', C(20, 22, 14, '--a', '#BFE066') + E(22, 27, 8, 5, '--b', '#FF8FA3', 'opacity=".5"') + P('M20 8C21 3 26 2 29 4C27 8 23 10 20 8Z', '--c', '#3FA34D')),
  F('generic', C(20, 22, 14, '--a', '#FFB340') + P('M20 8C21 3 26 2 29 4C27 8 23 10 20 8Z', '--c', '#3FA34D'))
].join('')}</defs></svg>`;

const KINDS = [['apple', /apple|epal/], ['orange', /orange|oren/], ['banana', /banana|pisang/], ['watermelon', /melon|tembikai/], ['papaya', /papaya|betik/],
  ['mango', /mango|mangga/], ['grape', /grape|anggur/], ['strawberry', /strawberr|strawberi/], ['pineapple', /pineapple|nanas/], ['guava', /guava|jambu/]];
export const stickerKind = p => { const n = `${p.en || ''} ${p.name || ''}`.toLowerCase(); const k = KINDS.find(([, re]) => re.test(n)); return k ? k[0] : 'generic'; };

const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const hash = s => { let h = 7; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h; };

/* Fill every .pl-pile in root up to its data-fill percent. animate=true: fruits fall in from above the tile (the intro).
   animate=false: same layout drawn at rest. elapsed: ms since the drop began, so a redraw in the middle of it carries on instead of restarting. The layout only depends on the seed, so it stays the same between redraws. */
export function buildPiles(root, { animate = false, seed = 1, elapsed = 0 } = {}) {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.querySelectorAll('.pl-pile').forEach((el, ti) => {
    const fill = +el.dataset.fill, W = el.clientWidth, H = el.clientHeight;
    if (!W || !H) return;
    if (!animate && el._fill !== undefined && Math.abs(el._fill - fill) < 6 && el._img === el.dataset.img && el.childElementCount) return;
    el._fill = fill; el._img = el.dataset.img; el.textContent = '';
    const s = Math.max(18, Math.min(24, Math.round(W / 6))), r = s * .4, top = H * (1 - fill / 100), rand = rng(seed ^ hash(el.dataset.id || '')), pts = [];
    while (pts.length < 70) {
      let best = null;
      for (let c = 0; c < 5; c++) { // five random drops, keep the one that lands lowest so the pile fills evenly
        const x = r + rand() * (W - 2 * r); let y = H - r;
        for (const o of pts) { const dx = Math.abs(x - o.x); if (dx < 2 * r) y = Math.min(y, o.y - Math.sqrt(4 * r * r - dx * dx)); }
        if (!best || y > best.y) best = { x, y };
      }
      if (pts.length && best.y - r < top) break;
      pts.push(best);
    }
    const kind = el.dataset.kind || 'generic', pic = el.dataset.img; // an item with its own picture uses it instead of the drawn fruit
    el.innerHTML = pts.map(o => { o.rot = Math.round(rand() * 50 - 25); if (pic) return `<img class="st" alt="" src="${pic}" style="width:${s}px;height:${s}px;left:${(o.x - s / 2).toFixed(1)}px;top:${(o.y - s / 2).toFixed(1)}px;transform:rotate(${o.rot}deg)">`; return `<svg class="st" viewBox="-3 -3 46 46" style="width:${s}px;height:${s}px;left:${(o.x - s / 2).toFixed(1)}px;top:${(o.y - s / 2).toFixed(1)}px;transform:rotate(${o.rot}deg)"><use href="#f-${kind}" class="ol"/><use href="#f-${kind}"/></svg>`; }).join('');
    if (!animate || calm) return;
    [...el.children].forEach((n, i) => {
      const o = pts[i], rot = o.rot, from = -(o.y + s * 1.6), hop = -s * .28;
      n.animate([
        { transform: `translateY(${from}px) rotate(${rot - 50 + rand() * 100}deg)`, easing: 'cubic-bezier(.55,0,1,.55)' },
        { transform: `translateY(0) rotate(${rot}deg)`, offset: .62, easing: 'cubic-bezier(.2,.7,.4,1)' },
        { transform: `translateY(${hop}px) rotate(${rot}deg)`, offset: .78, easing: 'cubic-bezier(.55,0,1,.55)' },
        { transform: `translateY(0) rotate(${rot}deg)` }
      ], { duration: 780 + rand() * 160, delay: ti * 70 + i * 40 + rand() * 80 - elapsed, fill: 'backwards' });
    });
  });
}
