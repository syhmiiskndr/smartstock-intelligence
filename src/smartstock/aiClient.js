/* Talks to the SmartStock AI service (ai/service in this repo): POST /inspect with one photo, POST /forecast with usage history.
 * Set VITE_AI_SERVICE_URL in .env (e.g. http://localhost:8000), or save an address in the app (Fresh page, "AI service address").
 * Empty = the Fresh page keeps its "coming soon" message.
 * Do NOT put the service's AI_SERVICE_KEY in the web app: anything in the browser can be read by anyone. */
const ENV = String(import.meta.env?.VITE_AI_SERVICE_URL || '').replace(/\/+$/, '');
const KEY = 'ss-ai-url'; // an address saved on this device wins over VITE_AI_SERVICE_URL, so it can change without a rebuild
const clean = (v) => String(v || '').trim().replace(/\/+$/, '');

/** The address in use right now: the one saved on this device, else the build-time default. */
export function aiBase() {
  try { const v = clean(localStorage.getItem(KEY)); if (v) return v; } catch { /* private mode */ }
  return ENV;
}
export const aiConfigured = () => Boolean(aiBase());

/** Returns the cleaned address if it is safe to call from the browser (https, or http on this computer), else ''. */
export function validAiUrl(v) {
  try {
    const u = new URL(clean(v));
    const local = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
    if (u.protocol === 'https:' || (u.protocol === 'http:' && local)) return clean(u.origin + u.pathname);
  } catch { /* not a URL */ }
  return '';
}

/** Saves the address on this device. An empty value goes back to the default. Throws 'bad' for an unusable address. */
export function setAiBase(v) {
  const c = clean(v);
  if (!c) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } return ''; }
  const ok = validAiUrl(c);
  if (!ok) throw new Error('bad');
  try { localStorage.setItem(KEY, ok); } catch { /* ignore */ }
  return ok;
}

/** Calls GET /health. Resolves { ok, model, kind } and never throws. */
export async function testAi(url = aiBase()) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 10000);
  try {
    const res = await fetch(`${url}/health`, { signal: ctl.signal });
    if (!res.ok) return { ok: false, kind: 'http', status: res.status };
    const j = await res.json();
    return { ok: j.status === 'ok', kind: j.status === 'ok' ? '' : 'starting', model: j.model_version || '' };
  } catch (e) {
    return { ok: false, kind: e.name === 'AbortError' ? 'timeout' : 'network' };
  } finally {
    clearTimeout(timer);
  }
}

const MAX_SIDE = 1600; // phone photos are huge; this keeps the upload small and fast

/** Shrinks a camera photo to a JPEG (max 1600 px). Falls back to the original file if the browser cannot.
 * createImageBitmap applies the phone's EXIF rotation, so a portrait photo is sent upright. */
export async function shrinkPhoto(file, maxSide = MAX_SIDE) {
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.9));
    return blob || file;
  } catch {
    return file;
  }
}

/** Sends one photo. Resolves with the service's JSON ({ items:[...], model_version, elapsed_ms }). */
export async function inspectPhoto(file, { expectedFruit = '', unitGrams = 0, baseUrl = aiBase(), resize = true, timeoutMs = 30000 } = {}) {
  const body = new FormData();
  const photo = resize ? await shrinkPhoto(file) : file;
  body.append('file', photo, 'photo.jpg');
  if (expectedFruit) body.append('expected_fruit', expectedFruit);
  if (unitGrams > 0) body.append('unit_grams', String(unitGrams));
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(`${baseUrl}/inspect`, { method: 'POST', body, signal: ctl.signal });
  } catch (e) {
    const err = new Error(e.name === 'AbortError' ? 'timeout' : 'network');
    err.kind = err.message;
    throw err;
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).detail || ''; } catch { /* not JSON */ }
    const err = new Error(detail || `HTTP ${res.status}`);
    err.kind = 'http';
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** Turns the service answer into what the Fresh page shows. Shows the biggest fruit, but asks for a check if ANY fruit needs one. */
export function toScanResult(json) {
  // An item without a box means the detector found no fruit; the classifier then only guessed on the whole photo.
  const items = (json.items || []).filter((x) => x.bbox);
  const it = items[0];
  if (!it) return { none: true, count: 0, ms: json.elapsed_ms, needsBackup: true };
  const flagged = items.find((x) => x.needs_confirmation); // any fruit that needs a worker check flags the whole photo
  // one entry per detected box, for the box overlay and the mixed-fruit rows
  const fruits = items.map((x) => ({
    fruit: x.fruit,
    n: Math.max(1, x.boxes_merged || 1),
    state: x.needs_confirmation || x.boxes_merged > 1 ? 'check' : x.freshness === 'rotten' ? 'rotten' : 'fresh',
    conf: Math.round((x.confidence || 0) * 100),
    row: x.inspection_row || null,
    box: [x.bbox.x1, x.bbox.y1, x.bbox.x2 - x.bbox.x1, x.bbox.y2 - x.bbox.y1],
  }));
  return {
    fruits, iw: json.image_width, ih: json.image_height,
    bad: it.freshness === 'rotten',
    conf: Math.round((it.confidence || 0) * 100),
    fruit: it.fruit,
    stage: it.stage || (it.freshness === 'rotten' ? 'rotten' : 'fresh'),
    needs: Boolean(flagged),
    reason: (flagged && flagged.reason) || '',
    count: items.length,
    ms: json.elapsed_ms,
    row: it.inspection_row || null,
    weight: json.weight || null, // { count, grams, low_g, high_g, method, note } - a rough estimate, the worker confirms
  };
}

/** Sends the usage history from Supabase forecast_history() to POST /forecast (CatBoost).
 * Resolves with { model_version, today, predictions:[{product_id, days:[30]}], skipped } or throws (network / http / timeout). */
export async function forecastDemand(history, { baseUrl = aiBase(), timeoutMs = 20000 } = {}) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/forecast`, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(history), signal: ctl.signal,
    });
    if (!res.ok) { const err = new Error(`HTTP ${res.status}`); err.kind = 'http'; err.status = res.status; throw err; }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}
