/* Cloudflare Worker: serves the app's files (via the ASSETS binding, handled by Cloudflare) and one API route.
 *
 *   POST /api/understand   { text, lang, products:[{id,name,en,unit}] }  ->  { intent } | { intent: null }
 *   POST /api/item-image   { name }  ->  { images: [base64 jpeg, ...] }   (owner or admin only)
 *
 *   POST /api/transcribe   { audio, lang, hint }  ->  { text }
 *   POST /api/push         from the database, with PUSH_SECRET: sends notifications (push.js)
 *   POST /api/vision       { image (base64), media_type, expected_fruit, lang }  ->  { result }   (Claude backup)
 *
 * Only signed-in users of this Supabase project can call it (their own access token is checked with Supabase),
 * so strangers cannot use up the free AI allowance. */
import { cleanRequest, buildMessages, parseReply, replyText } from './understand.js';
import { cleanAudioRequest, cleanTranscript } from './transcribe.js';
import { IMAGE_MODEL, IMAGE_COUNT, cleanImageRequest, imagePrompt } from './itemImage.js';
import { cleanVisionRequest, askClaude } from './vision.js';
import { cleanMessages, sameSecret, sendAll } from './push.js';

const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const STT_MODEL = '@cf/openai/whisper-large-v3-turbo';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

/* Cloudflare error 4006: the free daily allowance (shared by every AI model we use) is used up; it resets at 00:00 UTC */
const usedUp = (e) => /4006|daily free allocation/i.test(String((e && e.message) || e));

async function signedIn(request, env) {
  const auth = request.headers.get('authorization') || '', apikey = request.headers.get('apikey') || '';
  if (!/^Bearer\s+\S+/.test(auth) || !apikey || !env.SUPABASE_URL) return false;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { authorization: auth, apikey } });
    return r.ok;
  } catch { return false; }
}

/* the item-picture route costs more of the free allowance than the others, so only owners and admins may use it */
async function isManager(request, env) {
  const h = { authorization: request.headers.get('authorization') || '', apikey: request.headers.get('apikey') || '' };
  try {
    const u = await (await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: h })).json();
    if (!u || !u.id) return false;
    const rows = await (await fetch(`${env.SUPABASE_URL}/rest/v1/profiles?select=role&user_id=eq.${encodeURIComponent(u.id)}`, { headers: h })).json();
    return Array.isArray(rows) && (rows[0]?.role === 'owner' || rows[0]?.role === 'admin');
  } catch { return false; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/push-key') return json({ key: env.VAPID_PUBLIC_KEY || null }); // public by design
    if (url.pathname === '/api/push') { // called by the database, not by the app
      if (request.method !== 'POST') return json({ error: 'method' }, 405);
      if (!(await sameSecret(request.headers.get('x-push-secret'), env.PUSH_SECRET))) return json({ error: 'auth' }, 401);
      if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) return json({ error: 'push_not_configured' }, 503);
      let data;
      try { data = await request.json(); } catch { return json({ error: 'bad_json' }, 400); }
      return json({ sent: await sendAll(cleanMessages(data), env) });
    }
    if (!['/api/understand', '/api/transcribe', '/api/item-image', '/api/vision'].includes(url.pathname)) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    if (!(await signedIn(request, env))) return json({ error: 'auth' }, 401);

    let body;
    try { body = await request.json(); } catch { return json({ error: 'bad_json' }, 400); }

    if (url.pathname === '/api/vision') { // backup fruit check with Claude (see vision.js)
      if (!env.ANTHROPIC_API_KEY) return json({ error: 'ai_not_configured' }, 503);
      const v = cleanVisionRequest(body);
      if (!v) return json({ error: 'bad_request' }, 400);
      try {
        const result = await askClaude(v, env);
        return result ? json({ result, model: env.CLAUDE_MODEL || 'claude-opus-5-5' }) : json({ error: 'no_answer' }, 502);
      } catch (e) {
        return json({ error: 'ai_failed' }, 502); // key missing/wrong, out of credit, API down: the app goes to manual entry
      }
    }

    if (!env.AI) return json({ error: 'ai_not_configured' }, 503);

    if (url.pathname === '/api/item-image') {
      if (!(await isManager(request, env))) return json({ error: 'forbidden' }, 403);
      const q = cleanImageRequest(body);
      if (!q) return json({ error: 'bad_request' }, 400);
      const done = await Promise.allSettled(Array.from({ length: IMAGE_COUNT }, () => env.AI.run(IMAGE_MODEL, { prompt: imagePrompt(q.name), steps: 4 })));
      const images = done.map((d) => d.status === 'fulfilled' && d.value && d.value.image).filter((x) => typeof x === 'string' && x);
      done.forEach((d) => d.status === 'rejected' && console.error('item-image failed:', String((d.reason && d.reason.message) || d.reason).slice(0, 300)));
      const limit = done.some((d) => d.status === 'rejected' && usedUp(d.reason));
      return images.length ? json({ images }) : limit ? json({ error: 'ai_limit' }, 429) : json({ error: 'ai_failed' }, 502); // 429 = free daily allowance used up; 502 = model busy or down
    }

    if (url.pathname === '/api/transcribe') {
      const a = cleanAudioRequest(body);
      if (!a) return json({ error: 'bad_request' }, 400);
      try {
        const input = { audio: a.audio, task: 'transcribe', vad_filter: true };
        if (a.language) input.language = a.language;
        if (a.prompt) input.initial_prompt = a.prompt;
        const out = await env.AI.run(env.STT_MODEL || STT_MODEL, input);
        return json({ text: cleanTranscript(out && out.text) });
      } catch (e) {
        console.error('transcribe failed:', String((e && e.message) || e).slice(0, 300)); // shows in `wrangler tail`
        return usedUp(e) ? json({ error: 'ai_limit' }, 429) : json({ error: 'ai_failed' }, 502);
      }
    }

    const req = cleanRequest(body);
    if (!req) return json({ error: 'bad_request' }, 400);

    try {
      const out = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, { messages: buildMessages(req), max_tokens: 160, temperature: 0 });
      return json({ intent: parseReply(replyText(out), req.products) });
    } catch (e) {
      console.error('understand failed:', String((e && e.message) || e).slice(0, 300));
      return json({ error: 'ai_failed' }, 502); // out of free allowance, model down: the app falls back to its normal "not sure" message
    }
  },
};
