/* Photo check with a fallback chain, plus the recipe target check.
 *
 *   1. our own model (ai/service, /inspect)
 *   2. if it says "check needed", finds no fruit, or cannot be reached: Claude, through our Worker (/api/vision)
 *   3. if that also fails: manual entry (the app keeps working with no AI at all)
 *
 * Nothing here writes to the database. Every stock change still goes through the app's normal confirm step. */
import { aiConfigured, inspectPhoto, toScanResult, shrinkPhoto } from './aiClient.js';

const KEY = import.meta.env?.VITE_SUPABASE_ANON_KEY || import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const BACKUP_BELOW = 0.7; // a Claude answer less sure than this still asks the worker

/** Asks Claude through the Worker. Resolves the parsed result or null (not signed in, no key, API down...). Never throws. */
export async function askBackup(file, { expectedFruit = '', lang = 'en', timeoutMs = 30000, deps = {} } = {}) {
  const getToken = deps.accessToken || (await import('./data.js')).accessToken;   // loaded only when needed
  const toB64 = deps.blobToBase64 || (await import('./recorder.js')).blobToBase64;
  const shrink = deps.shrinkPhoto || shrinkPhoto;
  let token = '';
  try { token = await getToken(); } catch { /* not signed in */ }
  if (!token) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const small = await shrink(file, 1024); // Claude does not need more; keeps the upload small
    const r = await fetch('/api/vision', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, apikey: KEY },
      body: JSON.stringify({ image: await toB64(small), media_type: small.type || 'image/jpeg', expected_fruit: expectedFruit, lang }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.result ? j.result : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Claude's answer in the same shape as toScanResult(), so the Fresh page shows it the same way. */
export function fromBackup(b, expectedFruit = '') {
  const count = b.count || 0, each = b.grams_each || 0;
  const mismatch = expectedFruit && b.fruit && b.fruit !== expectedFruit.toLowerCase();
  const needs = b.confidence < BACKUP_BELOW || b.stage === 'semi' || Boolean(mismatch);
  return {
    source: 'claude', fruit: b.fruit, stage: b.stage, bad: b.stage === 'rotten',
    conf: Math.round(b.confidence * 100), count, needs,
    reason: [mismatch ? `you said ${expectedFruit}, the backup check sees ${b.fruit}` : '', b.reason].filter(Boolean).join('; '),
    weight: count && each ? { count, grams: count * each, low_g: Math.round(count * each * 0.8), high_g: Math.round(count * each * 1.2), method: 'backup_count_x_unit_weight' } : null,
    row: null, // the inspections table is for our own model's answers; the worker's confirmation is what gets saved
  };
}

/** More than one box, and not all the same fruit in the same state. */
export const isMixed = (fruits = []) => fruits.length > 1 && new Set(fruits.map((f) => f.fruit + f.state)).size > 1;

/** The part of the photo to show so it fills the 4:3 camera frame without cutting any box [x, y, w, h].
 * cover false = the boxes are too far apart for that, so the whole photo has to be shown. */
export function fitFrame(iw, ih, boxes) {
  const w = Math.min(iw, ih * 4 / 3), h = Math.min(ih, iw * 3 / 4);
  const x0 = Math.min(...boxes.map((b) => b[0])), x1 = Math.max(...boxes.map((b) => b[0] + b[2]));
  const y0 = Math.min(...boxes.map((b) => b[1])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  if (x1 - x0 > w || y1 - y0 > h) return { cover: false, x: 0, y: 0, w: iw, h: ih };
  const at = (lo, hi, size, max) => Math.min(Math.max((lo + hi - size) / 2, 0), max - size);
  return { cover: true, x: at(x0, x1, w, iw), y: at(y0, y1, h, ih), w, h };
}

const PIECE_G = { banana: 120, apple: 180, orange: 150 };
/** Weighs with the shop's own piece weight (products.unit_grams) where it is set. unitOf(fruit) -> grams or 0. */
export function shopWeights(r, unitOf) {
  (r.fruits || []).forEach((f) => { f.g = f.n * (unitOf(f.fruit) || PIECE_G[f.fruit] || 150); });
  const u = r.weight && !isMixed(r.fruits) && unitOf(r.fruit);
  if (u) r.weight = scaleWeight({ ...r.weight, each: { g: u, lo: u * 0.8, hi: u * 1.2 } }, r.weight.count);
  return r;
}

/** Runs the whole chain. Always resolves: { source: 'model' | 'claude' | 'manual', ... }. */
export async function smartScan(file, { expectedFruit = '', unitGrams = 0, lang = 'en', deps = {} } = {}) {
  const inspect = deps.inspectPhoto || inspectPhoto;
  const backup = deps.askBackup || askBackup;
  const configured = deps.aiConfigured || aiConfigured;
  let own = null, ownError = '';
  if (configured()) {
    try { own = { ...toScanResult(await inspect(file, { expectedFruit, unitGrams })), source: 'model' }; }
    catch (e) { ownError = e.kind || 'failed'; }
  } else ownError = 'not_configured';

  // sure: done. Mixed photo: keep our per-fruit answer, because the backup only gives one verdict for the whole photo
  if (own && !own.none && (!own.needs || isMixed(own.fruits))) return own;

  const b = await backup(file, { expectedFruit, lang });
  if (b && b.found && b.stage) {
    const res = fromBackup(b, expectedFruit);
    if (own && !own.none) res.model = { fruit: own.fruit, stage: own.stage, conf: own.conf }; // show both when they disagree
    return res;
  }
  if (own && !own.none) return own;                        // backup unavailable: keep our model's guess, still "check needed"
  if (b && !b.found) return { source: 'claude', none: true, count: 0 };   // backup looked and saw no fruit
  return { source: 'manual', manual: true, why: own ? 'no_fruit' : ownError || 'failed' };
}

/** The worker corrected the piece count: scale the weight and its range from the per-piece values of the first estimate. */
export function scaleWeight(w, n) {
  const e = w.each || { g: w.grams / w.count, lo: w.low_g / w.count, hi: w.high_g / w.count }; // kept so repeated +/- never drifts
  const c = Math.max(1, Math.round(n));
  return { ...w, each: e, count: c, grams: Math.round(e.g * c), low_g: Math.round(e.lo * c), high_g: Math.round(e.hi * c) };
}

/* ---------- recipe target ----------
 * Agreed band (relative to the recipe amount):
 *   below 90%  -> add more      (80-90% = a little short, below 80% = well short)
 *   90% - 110% -> OK
 *   above 110% -> take some out (110-120% = a little over, above 120% = well over) */
export const BAND = { low: 0.9, high: 1.1, farLow: 0.8, farHigh: 1.2 };

/** grams: estimated weight; targetGrams: what the recipe needs; pieceGrams: one piece (for "add 2 more"). */
export function targetCheck(grams, targetGrams, pieceGrams = 0) {
  if (!(grams >= 0) || !(targetGrams > 0)) return null;
  const ratio = grams / targetGrams;
  const diff = Math.round(Math.abs(targetGrams - grams));
  const pieces = pieceGrams > 0 ? Math.max(1, Math.round(diff / pieceGrams)) : 0;
  let status = 'ok';
  if (ratio < BAND.low) status = ratio < BAND.farLow ? 'add_far' : 'add';
  else if (ratio > BAND.high) status = ratio > BAND.farHigh ? 'remove_far' : 'remove';
  return { status, ratio: Math.round(ratio * 100) / 100, diffGrams: status === 'ok' ? 0 : diff, pieces: status === 'ok' ? 0 : pieces };
}

/** One line for the worker. L(en, ms) is the app's language helper. */
export function targetMessage(chk, fruit, L) {
  if (!chk) return '';
  const pcs = chk.pieces ? L(` (about ${chk.pieces} ${fruit})`, ` (lebih kurang ${chk.pieces} biji ${fruit})`) : '';
  if (chk.status === 'ok') return L('Enough for the recipe.', 'Cukup untuk resipi.');
  if (chk.status.startsWith('add')) return L(`Add about ${chk.diffGrams} g more${pcs}.`, `Tambah lebih kurang ${chk.diffGrams} g lagi${pcs}.`);
  return L(`Too much: take out about ${chk.diffGrams} g${pcs}.`, `Terlebih: keluarkan lebih kurang ${chk.diffGrams} g${pcs}.`);
}

/** The inspections row for a scan the worker acts on, using the values after any +/- correction.
 *  The table only knows 'fresh' and 'spoiled' (our model says 'rotten'), so it is mapped here. */
export function scanRow(r, { companyId, userId, productId }) {
  return {
    company_id: companyId, user_id: userId, product_id: productId,
    predicted_label: r.fruit || null,
    freshness_label: r.bad ? 'spoiled' : 'fresh',
    confidence_score: Math.round((r.conf || 0)) / 100,
    model_version: (r.row && r.row.model_version) || (r.source === 'claude' ? 'claude-backup' : null),
    confirmation_status: r.needs ? 'needs_review' : 'auto_accepted',
    weight_g: r.weight ? Math.round(r.weight.grams) : null,
    piece_count: r.weight ? r.weight.count : null,
    source: ['model', 'claude', 'manual'].includes(r.source) ? r.source : null,
  };
}
