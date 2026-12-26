import { createClient } from '@supabase/supabase-js';
import { changesData } from '../smartstock/liveSync.js';

// The URL and the public key come from the .env file (see .env.example).
// Only the publishable / anon key belongs here. Never use the service_role or secret key in the web app.
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export const supabaseConfigured = Boolean(url && key);

// If .env is missing we export null instead of crashing the whole app,
// so the sample-data pages keep working while Supabase is being wired in.
// Every successful save passes through here, so data.js can tell the company's other screens to reload.
export const writes = { after: null };
const spy = async (input, init) => {
  const res = await fetch(input, init);
  if (res.ok && changesData(init?.method || input?.method, String(input?.url || input))) writes.after?.();
  return res;
};

export const supabase = supabaseConfigured ? createClient(url, key, { global: { fetch: spy } }) : null;
