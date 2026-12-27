/* Sends Web Push messages that the database hands over (supabase/migrations/0021). Only the database knows
   PUSH_SECRET, and it decides who gets what; this file only encrypts and delivers. */
import { buildPushPayload } from '@block65/webcrypto-web-push';

const HOSTS = /^https:\/\/([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//;
const str = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

export function cleanMessages(body) {
  const list = body && Array.isArray(body.messages) ? body.messages.slice(0, 100) : [];
  return list.filter((m) => m && str(m.endpoint, 1000) && HOSTS.test(m.endpoint) && str(m.p256dh, 200) && str(m.auth, 100) && str(m.title, 120))
    .map((m) => ({ endpoint: m.endpoint, p256dh: m.p256dh, auth: m.auth, title: m.title, body: String(m.body || '').slice(0, 240),
      url: /^\/[a-z-]*$/.test(m.url) ? m.url : '/' }));
}

async function sha(s) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))); }
export async function sameSecret(given, secret) {
  if (!secret || !given) return false;
  const [a, b] = await Promise.all([sha(given), sha(secret)]);
  return a.reduce((diff, x, i) => diff | (x ^ b[i]), 0) === 0;
}

export async function sendAll(messages, env, send = fetch) {
  const vapid = { subject: env.VAPID_SUBJECT || 'https://smartstock-intelligence.k44.workers.dev', publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY };
  const done = await Promise.allSettled(messages.map(async (m) => {
    const req = await buildPushPayload({ data: { title: m.title, body: m.body, url: m.url }, options: { ttl: 3600, urgency: 'high' } },
      { endpoint: m.endpoint, expirationTime: null, keys: { p256dh: m.p256dh, auth: m.auth } }, vapid);
    const r = await send(m.endpoint, req);
    if (!r.ok) throw new Error(`${new URL(m.endpoint).host} ${r.status}`);
  }));
  done.forEach((d) => d.status === 'rejected' && console.error('push failed:', String((d.reason && d.reason.message) || d.reason).slice(0, 200)));
  return done.filter((d) => d.status === 'fulfilled').length;
}
