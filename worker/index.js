/* Cloudflare Worker: serves the app's files (via the ASSETS binding, handled by Cloudflare) and one API route.
 *
 *   POST /api/understand   { text, lang, products:[{id,name,en,unit}] }  ->  { intent } | { intent: null }
 *
 *   POST /api/transcribe   { audio, lang, hint }  ->  { text }
 *   POST /api/vision       { image (base64), media_type, expected_fruit, lang }  ->  { result }   (Claude backup)
 *
 * Only signed-in users of this Supabase project can call it (their own access token is checked with Supabase),
 * so strangers cannot use up the free AI allowance. */
import { cleanRequest, buildMessages, parseReply, replyText } from './understand.js';
import { cleanAudioRequest, cleanTranscript } from './transcribe.js';
import { cleanVisionRequest, askClaude } from './vision.js';

const DEFAULT_MODEL = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
const STT_MODEL = '@cf/openai/whisper-large-v3-turbo';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function signedIn(request, env) {
  const auth = request.headers.get('authorization') || '', apikey = request.headers.get('apikey') || '';
  if (!/^Bearer\s+\S+/.test(auth) || !apikey || !env.SUPABASE_URL) return false;
  try {
    const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { authorization: auth, apikey } });
    return r.ok;
  } catch { return false; }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!['/api/understand', '/api/transcribe', '/api/vision'].includes(url.pathname)) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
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
        return json({ error: 'ai_failed' }, 502);
      }
    }

    const req = cleanRequest(body);
    if (!req) return json({ error: 'bad_request' }, 400);

    try {
      const out = await env.AI.run(env.AI_MODEL || DEFAULT_MODEL, { messages: buildMessages(req), max_tokens: 160, temperature: 0 });
      return json({ intent: parseReply(replyText(out), req.products) });
    } catch (e) {
      return json({ error: 'ai_failed' }, 502); // out of free allowance, model down: the app falls back to its normal "not sure" message
    }
  },
};
