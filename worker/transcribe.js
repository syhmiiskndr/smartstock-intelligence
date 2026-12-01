/* Speech to text for phones whose browser cannot do it (iPhone). Pure helpers, tested without Cloudflare. */

export const MAX_AUDIO_CHARS = 1_400_000; // base64 text, about 1 MB of audio: enough for a 10 second command

/** Checks the request: base64 audio, an optional language (ms or en) and a short hint of words to expect. */
export function cleanAudioRequest(body) {
  if (!body || typeof body !== 'object') return null;
  const audio = typeof body.audio === 'string' ? body.audio.replace(/\s+/g, '') : '';
  if (audio.length < 400 || audio.length > MAX_AUDIO_CHARS || !/^[A-Za-z0-9+/]+={0,2}$/.test(audio)) return null;
  const language = body.lang === 'ms' ? 'ms' : body.lang === 'en' ? 'en' : '';
  const prompt = String(body.hint || '').replace(/[\r\n]+/g, ' ').slice(0, 300).trim();
  return { audio, language, prompt };
}

/** Whisper invents a sign-off when it hears silence or noise. Treat those as "nothing heard". */
const PHANTOM = /^(thank you( so much)?( for watching)?|thanks( for watching)?|terima kasih( kerana menonton)?|subtitles? by.*|you|bye)[.! ]*$/i;
export function cleanTranscript(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
  return PHANTOM.test(t) ? '' : t;
}
