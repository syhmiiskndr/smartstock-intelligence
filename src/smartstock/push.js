/* Notifications on this phone or browser. The database sends them (supabase/migrations/0021). */
import { supabase } from '../lib/supabaseClient.js';

const can = () => typeof window !== 'undefined' && !!supabase && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const rpc = async (fn, args) => { const { error } = await supabase.rpc(fn, args); if (error) throw error; };
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
const save = (sub, lang) => { const j = sub.toJSON(); return rpc('push_subscribe', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_lang: lang }); };
export const keyBytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));

/* 'on' | 'off' | 'blocked' | 'unsupported' (on iPhone: not yet added to the Home Screen) */
export async function state() {
  if (!can()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  try { return Notification.permission === 'granted' && (await current()) ? 'on' : 'off'; } catch { return 'off'; }
}

/* signed in again, or the language changed: tell the database who and how */
export async function refresh(lang) {
  if ((await state()) !== 'on') return;
  try { await save(await current(), lang); } catch { /* tried again next time */ }
}

/* must be called from a tap the first time, or the browser will not ask */
export async function on(lang) {
  if ((await Notification.requestPermission()) !== 'granted') throw new Error('blocked');
  const r = await fetch('/api/push-key');
  const { key } = await r.json();
  if (!key) throw new Error('not_configured');
  await navigator.serviceWorker.register('/sw.js');
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) }));
  await save(sub, lang);
}

export async function off() {
  if (!can()) return;
  const sub = await current().catch(() => null);
  if (!sub) return;
  await rpc('push_unsubscribe', { p_endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

export const test = () => rpc('push_test');
export const setRule = (key, value) => rpc('set_push_rule', { p_key: key, p_on: value });
