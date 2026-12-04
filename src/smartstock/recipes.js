/* Company recipes (table recipes + recipe_ingredients, migration 0010). Each company has its own list.
 * Pure helpers, no database calls: the voice flow uses them to find "make banana cake" / "buat kek pisang"
 * and to turn a recipe into amounts and a Fresh page photo target. */

/* Malay <-> English words people use for recipe names, so "kek pisang" finds "Banana cake" and the other way round */
const WORDS = [['banana', 'pisang'], ['apple', 'epal'], ['orange', 'oren'], ['watermelon', 'tembikai'], ['papaya', 'betik'], ['mango', 'mangga'],
  ['grape', 'anggur'], ['strawberry', 'strawberi'], ['pineapple', 'nanas'], ['guava', 'jambu'], ['cake', 'kek'], ['bread', 'roti'],
  ['juice', 'jus'], ['salad', 'salad'], ['pie', 'pai'], ['fried', 'goreng'], ['jam', 'jem'], ['milk', 'susu'], ['smoothie', 'smoothie']];
const TWIN = {};
for (const [en, ms] of WORDS) { TWIN[en] = ms; TWIN[ms] = en; }

const norm = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
const sing = (w) => (w.length > 3 && w.endsWith('ies') ? w.slice(0, -3) + 'y' : w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w);
const SKIP = new Set(['a', 'an', 'the', 'of', 'and', 'with', 'dan', 'untuk', 'for']);

/** Words of a sentence, singular, plus their Malay/English twin. */
function wordSet(t) {
  const s = new Set();
  for (const w of norm(t).split(' ')) { if (!w) continue; const x = sing(w); s.add(x); if (TWIN[x]) s.add(TWIN[x]); }
  return s;
}

/** Recipes whose every name word appears in the sentence (either language). Best match first; [] when none.
 *  recipes: [{ id, name, servings, items: [{ p, qty, uom }] }] */
export function matchRecipes(text, recipes) {
  const said = wordSet(text);
  const hits = [];
  for (const r of recipes || []) {
    const ws = norm(r.name).split(' ').filter((w) => w && !SKIP.has(w)).map(sing);
    if (ws.length && ws.every((w) => said.has(w) || (TWIN[w] && said.has(TWIN[w])))) hits.push({ r, n: ws.length });
  }
  return hits.sort((a, b) => b.n - a.n).map((h) => h.r);
}

/** Picks one recipe for a sentence, or null. When two match equally ("cake" vs "banana cake" said as "banana cake"), the longer name wins;
 *  a true tie returns { ambiguous: [..] }. */
export function pickRecipe(text, recipes) {
  const m = matchRecipes(text, recipes);
  if (!m.length) return null;
  const words = (r) => norm(r.name).split(' ').filter((w) => w && !SKIP.has(w)).length;
  if (m.length > 1 && words(m[0]) === words(m[1])) return { ambiguous: m.filter((r) => words(r) === words(m[0])) };
  return { recipe: m[0] };
}

/** How many times to make it: "make 2 banana cakes", "banana cake x3", "double". Default 1. */
export function recipeTimes(text) {
  const t = norm(text);
  if (/\b(double|dua kali|twice)\b/.test(t)) return 2;
  if (/\b(triple|tiga kali)\b/.test(t)) return 3;
  const m = t.match(/\bx\s?(\d{1,2})\b|\b(\d{1,2})\s?x\b|\b(\d{1,2})\b(?!\s*(kg|kilo|g|gram|grams|ml|l|liter|litre|pcs|biji)\b)/);
  const n = m ? Number(m[1] || m[2] || m[3]) : 1;
  return n >= 1 && n <= 50 ? n : 1;
}

/** Grams of one ingredient line (products kept in kg or g); 0 when the unit is not a weight (pcs, L...). */
export const lineGrams = (qty, uom) => (uom === 'kg' ? qty * 1000 : uom === 'g' ? qty : 0);

/** Amounts for `times` batches, with what is short. products: the app's product list ({ id, qty, ... }). */
export function recipeLines(recipe, times, products) {
  const by = Object.fromEntries((products || []).map((p) => [p.id, p]));
  return (recipe.items || []).map((it) => {
    const p = by[it.p] || null;
    const need = Math.round(it.qty * times * 1000) / 1000;
    const have = p ? p.qty : 0;
    return { p, item: it.p, uom: it.uom, need, have, short: have < need, grams: lineGrams(need, it.uom) };
  });
}
