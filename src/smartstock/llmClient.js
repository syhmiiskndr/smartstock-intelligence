/* Asks our Worker (/api/understand) what a command means, using this company's own product list.
 * Used only when the built-in word rules did not understand. Never throws: no answer = null. */
import { accessToken } from './data.js';
import { blobToBase64 } from './recorder.js';

const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
let off = false; // the Worker route is missing or AI is not set up (local dev, old deploy): stop trying this session

export async function understand(text, products, lang) {
  if (off) return null;
  const token = await accessToken();
  if (!token) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 9000);
  try {
    const r = await fetch('/api/understand', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, apikey: KEY },
      body: JSON.stringify({ text, lang, products: products.map((p) => ({ id: p.id, name: p.name, en: p.en, unit: p.unit })) }),
    });
    if (r.status === 404 || r.status === 503) { off = true; return null; }
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.intent ? j.intent : null;
  } catch { return null; } finally { clearTimeout(timer); }
}

/** Sends a short recording to /api/transcribe. Returns { text } (maybe empty) or { error } ('unavailable' | 'limit' | 'failed'). */
export async function transcribe(blob, lang, hint) {
  const token = await accessToken();
  if (!token) return { error: 'unavailable' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    const audio = await blobToBase64(blob);
    const r = await fetch('/api/transcribe', {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, apikey: KEY },
      body: JSON.stringify({ audio, lang, hint }),
    });
    if (r.status === 404 || r.status === 503 || r.status === 401) return { error: 'unavailable' };
    if (r.status === 429) return { error: 'limit' }; // the free daily AI allowance is used up
    if (!r.ok) return { error: 'failed' };
    const j = await r.json();
    return { text: String((j && j.text) || '') };
  } catch { return { error: 'failed' }; } finally { clearTimeout(timer); }
}
