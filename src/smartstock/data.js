/* Supabase data layer for the voice UI.
 * Turns database rows into the shapes the UI already uses (products, moves, waste, ...),
 * and wraps the safe database functions (record_usage, receive_stock, record_waste, ...).
 * The demo account never touches this file's network calls. */
import { supabase, supabaseConfigured, writes } from '../lib/supabaseClient';
import { liveSync } from './liveSync.js';
import { scanRow } from './visionFlow.js';
import { realtimeChannel } from './watchLink.js';
import { aiConfigured, forecastDemand } from './aiClient.js';

export const dataReady = supabaseConfigured;

// "owner" -> owner@smartstock.test, a real email is used as it is
const emailOf = (u) => (u.includes('@') ? u : u + '@smartstock.test');

export async function signIn(username, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email: emailOf(username), password });
  if (error) throw error;
  return data.user;
}
/* Which sign-in providers the Supabase project has switched on (public endpoint). The Google button only shows when it is on. */
export async function providers() {
  const base = import.meta.env.VITE_SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
  const r = await fetch(`${base}/auth/v1/settings`, { headers: { apikey: key } });
  return r.ok ? (await r.json()).external || {} : {};
}
/* Sends the browser to Google, which sends it back here signed in. A new Google user then lands on company setup. */
export async function signInWithGoogle() {
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin, queryParams: { prompt: 'select_account' } } });
  if (error) throw error;
}
export async function signOut() {
  syncStop();
  try { await supabase.auth.signOut(); } catch (e) { /* offline: the local session is cleared anyway */ }
}
/* The signed-in user's access token, for calls to our own Worker (null when signed out / demo). */
export async function accessToken() {
  try { const { data } = await supabase.auth.getSession(); return data.session ? data.session.access_token : null; } catch { return null; }
}
export async function currentUser() {
  const { data } = await supabase.auth.getSession();
  return data.session ? data.session.user : null;
}

import { usualSuppliers } from './stockRules.js';
// Malay name -> English name for the UI's two-language labels
const FRUIT_EN = {
  'epal fuji': 'Fuji apple', 'oren sunkist': 'Sunkist orange', 'pisang berangan': 'Banana', tembikai: 'Watermelon',
  betik: 'Papaya', 'mangga harumanis': 'Harumanis mango', 'anggur merah': 'Red grapes', strawberi: 'Strawberry',
  nanas: 'Pineapple', 'jambu batu': 'Guava',
};
const UNIT = { kg: 'kg', g: 'g', pcs: 'biji' };
const day0 = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const dayDiff = (a, b) => Math.round((day0(a) - day0(b)) / 864e5);
export const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };
const num = (v) => (v == null ? 0 : Number(v));
const hhmm = (d) => new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
let CID = null; // company id of the signed-in user, set by loadAll
const orThrow = (r) => { if (r.error) throw r.error; return r.data || []; };

/* Machine-learning forecast, once a day per user and device, in the background so the app never waits for it:
 * Supabase forecast_history() -> AI service POST /forecast (CatBoost) -> save_demand_predictions() -> generate_forecasts().
 * Any failure (no AI service, model missing, offline) just leaves the built-in forecast in place.
 * When new predictions are saved it fires the window event 'ss-ml-forecast' so the screen reloads its numbers. */
let mlRunning = false;
let mlFailAt = 0; // a failed try is not repeated for 2 minutes (Render asleep, no network)
let mlDone = ''; // user + day this page already has predictions for (memory only: a stored flag outlived a demo reset)
// the last result is kept for Analytics, which explains why the AI forecast is off instead of staying silent
const mlResult = (why) => { mlFailAt = why ? Date.now() : 0; try { globalThis.__ssMl = { why: why || '' }; } catch { /* ignore */ } return !why; };
export async function refreshMlForecast(userId, { force = false } = {}) {
  if (!aiConfigured()) return mlResult('no AI service address saved (Fresh page, AI service address)');
  if (mlRunning || (!force && Date.now() - mlFailAt < 12e4)) return false;
  const day = new Date().toLocaleDateString('en-CA'), stamp = `${userId}:${day}`;
  if (!force && mlDone === stamp) return false;
  mlRunning = true;
  try {
    // trust the database, not a flag in the browser: skip only when today's predictions are really stored
    if (!force) {
      const c = await supabase.from('demand_predictions').select('product_id', { count: 'exact', head: true }).eq('origin', day);
      if (!c.error && c.count > 0) { mlDone = stamp; return false; }
    }
    const h = await supabase.rpc('forecast_history');
    if (h.error) return mlResult('forecast_history: ' + h.error.message);
    if (!h.data || !(h.data.products || []).length) return mlResult('no usage history yet');
    const fc = await forecastDemand(h.data);
    if (!(fc.predictions || []).length) return mlResult('the model returned no predictions (under 7 days of use?)');
    const s = await supabase.rpc('save_demand_predictions', { p: { model_version: fc.model_version, predictions: fc.predictions } });
    if (s.error) return mlResult('save_demand_predictions: ' + s.error.message);
    await supabase.rpc('generate_forecasts', { p_force: true });
    mlDone = stamp;
    try { window.dispatchEvent(new Event('ss-ml-forecast')); } catch { /* not in a browser */ }
    return mlResult('');
  } catch (e) {
    return mlResult('AI service: ' + (e && e.status ? 'HTTP ' + e.status : e && e.name === 'AbortError' ? 'no answer in 20 s (is Render asleep?)' : 'cannot reach it'));
  } finally {
    mlRunning = false;
  }
}

export async function loadAll() {
  const user = await currentUser();
  if (!user) throw new Error('not signed in');
  refreshMlForecast(user.id); // not awaited on purpose
  const since14 = new Date(Date.now() - 14 * 864e5).toISOString();
  const since7 = new Date(Date.now() - 7 * 864e5).toISOString();

  // refresh alerts first so the list below is current (ignore failures: alerts are a convenience)
  try { await supabase.rpc('refresh_alerts'); } catch (e) { /* ignore */ }
  // forecasts (stock-out days, reorder suggestions, draft purchase orders); throttled in SQL, failures are not fatal
  try { await supabase.rpc('generate_forecasts'); } catch (e) { /* ignore */ }
  // today's task list (from the stock itself); tasks that no longer apply close themselves
  try { await supabase.rpc('generate_tasks'); } catch (e) { /* ignore */ }
  const todayISO = new Date().toISOString().slice(0, 10);
  const startOfToday = new Date(); startOfToday.setHours(0, 0, 0, 0);
  const [profiles, companies, overview, batches, txs, wastes, settings, vendors, alertsQ, approvalsQ, stockInQ, posQ, expiredQ, forecastsQ, dailyQ, tasksQ, mlQ, gramsQ, deliveredQ] = await Promise.all([
    supabase.from('profiles').select('user_id, full_name, role, company_id, is_active, email'),
    supabase.from('companies').select('*'),
    supabase.from('product_overview').select('*').order('product_name'),
    supabase.from('batches').select('product_id, vendor_id, unit_cost, current_quantity, received_date, expiry_date, batch_number, vendors(vendor_name)')
      .eq('status', 'active').is('deleted_at', null).order('received_date', { ascending: false }),
    supabase.from('stock_transactions')
      .select('batch_id, user_id, transaction_type, quantity_change, created_at, notes, batches(product_id, unit_cost)')
      .gte('created_at', since14).order('created_at', { ascending: false }).limit(1000),
    supabase.from('waste_records').select('waste_cost, recorded_at, batches(product_id)').gte('recorded_at', since7),
    supabase.from('company_settings').select('*').maybeSingle(),
    supabase.from('vendors').select('vendor_id, vendor_name, contact_person_name, phone_number, lead_time_days').is('deleted_at', null).order('vendor_name'),
    supabase.from('alerts').select('alert_id, alert_type, product_id, created_at').eq('alert_status', 'open').order('created_at', { ascending: false }).limit(30),
    supabase.from('approvals').select('approval_id, kind, payload, requested_by, created_at').eq('status', 'pending').order('created_at', { ascending: false }),
    supabase.from('stock_in_requests').select('request_id, submitted_by, product_id, vendor_id, quantity, unit_cost, created_at').eq('status', 'pending').order('created_at', { ascending: false }),
    supabase.from('purchase_orders').select('po_id, status, created_at, expected_date, vendors(vendor_name), purchase_order_items(product_id, quantity, unit_cost)')
      .in('status', ['ordered', 'received']).order('created_at', { ascending: false }).limit(20),
    supabase.from('batches').select('product_id, current_quantity, unit_cost').in('status', ['active', 'expired']).is('deleted_at', null)
      .gt('current_quantity', 0).lt('expiry_date', todayISO),
    supabase.from('forecasts').select('*').not('forecast_date', 'is', null).order('generated_at', { ascending: false }).limit(300),
    supabase.rpc('daily_metrics', { p_days: 120 }),
    supabase.from('tasks').select('*').or(`status.eq.open,and(status.eq.done,done_at.gte.${startOfToday.toISOString()})`).order('created_at', { ascending: false }).limit(120),
    // CatBoost daily predictions; an error here (table not migrated yet) just means Analytics keeps its own maths
    supabase.from('demand_predictions').select('product_id, origin, day, qty').gte('day', todayISO),
    // what one piece weighs (products.unit_grams, 0014); Live Watch needs it to turn "took 1 apple" into kg
    supabase.from('products').select('product_id, unit_grams').not('unit_grams', 'is', null),
    // who delivered each item before, used-up batches included, so an empty shelf keeps its supplier
    supabase.from('batches').select('product_id, vendor_id, received_date').not('vendor_id', 'is', null).is('deleted_at', null)
      .order('received_date', { ascending: false }).limit(1000),
  ]);
  const prof = orThrow(profiles), comp = orThrow(companies), ov = orThrow(overview), bat = orThrow(batches),
    tx = orThrow(txs), ws = orThrow(wastes), vend = orThrow(vendors);
  const alertRows = alertsQ.data || [], apprRows = approvalsQ.data || [], inRows = stockInQ.data || [], poRows = posQ.data || [], expRows = expiredQ.data || [];
  const st = settings.data || {};
  const meRow = prof.find((p) => p.user_id === user.id);
  if (!meRow) { const e = new Error('This account has no company yet.'); e.code = 'NO_COMPANY'; throw e; }
  CID = meRow.company_id;
  const names = Object.fromEntries(prof.map((p) => [p.user_id, p.full_name || '']));

  // per product: weighted average cost and the batches still usable
  const agg = {};
  const todayKey = new Date().toLocaleDateString('en-CA');
  for (const b of bat) {
    const a = (agg[b.product_id] ||= { q: 0, v: 0, batches: [] });
    a.q += num(b.current_quantity); a.v += num(b.current_quantity) * num(b.unit_cost);
    if (num(b.current_quantity) > 0 && (!b.expiry_date || b.expiry_date >= todayKey)) a.batches.push({
      id: b.batch_number, rec: b.received_date, exp: b.expiry_date, qty: num(b.current_quantity),
      cost: b.unit_cost == null ? null : num(b.unit_cost), sup: (b.vendors && b.vendors.vendor_name) || '' });
  }
  const supBy = usualSuppliers(deliveredQ.data || [], vend);
  // newest forecast per product
  const fcBy = {};
  for (const f of (forecastsQ.data || [])) if (!fcBy[f.product_id]) fcBy[f.product_id] = f;
  const gramsBy = Object.fromEntries((gramsQ.data || []).map((r) => [r.product_id, num(r.unit_grams)]));
  const mlBy = {};
  for (const r of (mlQ.data || [])) { const m = mlBy[r.product_id] || (mlBy[r.product_id] = { origin: r.origin, byDay: {} }); m.byDay[r.day] = num(r.qty); if (r.origin > m.origin) m.origin = r.origin; }
  const products = ov.map((p) => {
    const a = agg[p.product_id] || {};
    const sup = supBy[p.product_id];
    const f = fcBy[p.product_id];
    const fa = f && f.method !== 'rules' ? num(f.avg_daily_demand) : 0;
    const fc = f ? {
      method: f.method, dataDays: f.data_days || 0, conf: num(f.confidence), level: num(f.avg_daily_demand),
      days: f.days_to_stockout == null ? null : num(f.days_to_stockout), stockoutDate: f.stockout_date,
      lead: f.lead_time_days, rp: num(f.reorder_point), safety: num(f.safety_stock), need: !!f.reorder_needed, qty: num(f.suggested_order_qty),
      urgency: f.urgency, at: f.generated_at, trend: f.trend_pct == null ? null : num(f.trend_pct), atRisk: num(f.at_risk_qty), incoming: num(f.incoming_qty),
    } : null;
    const reorder = num(p.min_stock_threshold);
    const name = p.product_name;
    return {
      id: String(p.product_id), dbId: p.product_id, img: p.image_url || '', imgUrl: pictureUrl(p.image_url),
      name, en: FRUIT_EN[name.toLowerCase()] || name,
      unit: UNIT[p.unit_of_measure] || 'kg',
      shelf: p.shelf_life_days || null,
      qty: num(p.on_hand), cap: Math.max(num(p.capacity) || reorder * 4, num(p.on_hand), 1), reorder, // cap only scales the bars
      price: num(p.selling_price), batches: (a.batches || []).sort((x, y) => String(x.exp || '9').localeCompare(String(y.exp || '9'))),
      cost: a.q > 0 ? a.v / a.q : 0,
      exp: p.next_expiry ? Math.max(0, dayDiff(p.next_expiry, new Date())) : 999,
      avg: Math.max(fa || num(p.avg_daily_use), 0.05), fc, ml: mlBy[p.product_id] || null, unitGrams: gramsBy[p.product_id] || 0,
      sup: sup ? sup.name : '', supId: sup ? sup.id : null,
    };
  });
  const pid = Object.fromEntries(products.map((p) => [p.dbId, p]));

  // tasks: staff only see tasks meant for everyone or for them
  const mgr = meRow.role === 'owner' || meRow.role === 'admin';
  const tasks = (tasksQ.data || [])
    .filter((t) => mgr || (t.audience !== 'manager' && (!t.assigned_to || t.assigned_to === user.id)))
    .map((t) => ({ id: String(t.task_id), kind: t.kind, done: t.status === 'done', high: t.priority === 'high', title: t.title, data: t.data || {},
      p: t.product_id && pid[t.product_id] ? pid[t.product_id].id : null, assignedTo: t.assigned_to, due: t.due_date, by: names[t.done_by] || '' }))
    .sort((a, b) => (a.done - b.done) || (b.high - a.high));

  // recent moves (activity feed)
  const moves = [];
  const today = new Date();
  for (const t of tx) {
    const pr = t.batches && pid[t.batches.product_id];
    if (!pr) continue;
    const q = Math.abs(num(t.quantity_change));
    if (moves.length < 12 && ['usage', 'receive', 'waste'].includes(t.transaction_type)) {
      moves.push({ p: pr.id, type: t.transaction_type, q, t: dayDiff(today, t.created_at) === 0 ? hhmm(t.created_at) : 'Yesterday', who: names[t.user_id] || 'Staff' });
    }
  }

  // who recorded what in the last 14 days (Profile page). shortcut: the same 1000-row limit as tx, raise it for a busy shop
  const records = tx.filter((t) => t.batches && pid[t.batches.product_id] && ['usage', 'receive', 'waste'].includes(t.transaction_type))
    .map((t) => ({ uid: t.user_id, p: pid[t.batches.product_id].id, type: t.transaction_type, q: Math.abs(num(t.quantity_change)), at: t.created_at, note: t.notes || '' }));

  // daily numbers for every chart: from daily_metrics (0007). Before 0007 is run, fall back to the 14 days already loaded.
  let daily;
  const dr = dailyQ && !dailyQ.error ? dailyQ.data : null;
  if (dr && dr.today) {
    daily = { today: dr.today, rows: (dr.rows || []).map((r) => ({ d: r.d, p: String(r.p), uq: num(r.uq), uc: num(r.uc), wc: num(r.wc), nc: num(r.nc) })),
      heat: (dr.heat || []).map((h) => ({ dow: h.dow, slot: h.slot, qty: num(h.qty) })) };
  } else {
    const m = {};
    for (const t of tx) {
      const pr = t.batches && pid[t.batches.product_id]; if (!pr) continue;
      const d = new Date(t.created_at).toLocaleDateString('en-CA');
      const r = (m[d + '|' + pr.id] ||= { d, p: pr.id, uq: 0, uc: 0, wc: 0, nc: 0 });
      const qc = num(t.quantity_change), cst = num(t.batches.unit_cost);
      if (t.transaction_type === 'usage') { r.uq += -qc; r.uc += -qc * cst; }
      if (t.transaction_type === 'waste') r.wc += -qc * cst;
      r.nc += qc * cst;
    }
    daily = { today: new Date().toLocaleDateString('en-CA'), rows: Object.values(m), heat: [] };
  }
  // today's usage per product, and the usage cost of the 6 days before today
  const use = Object.fromEntries(products.map((p) => [p.id, 0]));
  const series = [0, 0, 0, 0, 0, 0];
  for (const r of daily.rows) {
    if (r.d === daily.today && r.p in use) use[r.p] += r.uq;
    const ago = Math.round((Date.parse(daily.today) - Date.parse(r.d)) / 864e5);
    if (ago >= 1 && ago <= 6) series[6 - ago] += r.uc;
  }
  // waste cost per product over 7 days (UI needs at least one row)
  const wmap = {};
  for (const w of ws) { const pr = w.batches && pid[w.batches.product_id]; if (pr) wmap[pr.name] = (wmap[pr.name] || 0) + num(w.waste_cost); }
  const wimg = {}; for (const w of ws) { const pr = w.batches && pid[w.batches.product_id]; if (pr) wimg[pr.name] = pr.imgUrl; }
  let waste = Object.entries(wmap).map(([n, amt]) => ({ n, amt, img: wimg[n] || '' })).sort((a, b) => b.amt - a.amt);
  if (!waste.length) waste = [{ n: '-', amt: 0.01 }];

  const vname = Object.fromEntries(vend.map((v) => [v.vendor_id, v.vendor_name]));
  const requests = [];
  for (const a of apprRows) {
    const pl = a.payload || {};
    if (a.kind === 'purchase_order') {
      const it = (pl.items && pl.items[0]) || {}; const pr = pid[it.product_id]; if (!pr) continue;
      requests.push({ id: 'a' + a.approval_id, db: { t: 'approval', id: a.approval_id }, kind: 'order', item: pr.id, qty: num(it.quantity),
        amount: num(it.quantity) * (num(it.unit_cost) || pr.cost), supplier: vname[pl.vendor_id] || pr.sup, by: pl.auto ? 'SmartStock AI' : names[a.requested_by] || 'Staff', rkey: pl.auto ? 'ai' : 'low', urgent: !!(pl.why && pl.why.urgency === 'late'), status: 'pending' });
    } else if (a.kind === 'waste') {
      const pr = pid[pl.product_id]; if (!pr) continue;
      requests.push({ id: 'a' + a.approval_id, db: { t: 'approval', id: a.approval_id }, kind: 'writeoff', item: pr.id, qty: num(pl.qty),
        amount: num(pl.qty) * pr.cost, by: names[a.requested_by] || 'Staff', rkey: pl.reason === 'expired' ? 'exp' : 'rep', status: 'pending' });
    }
  }
  for (const r of inRows) {
    const pr = pid[r.product_id]; if (!pr) continue;
    requests.push({ id: 's' + r.request_id, db: { t: 'stockin', id: r.request_id }, kind: 'stockin', item: pr.id, qty: num(r.quantity),
      amount: num(r.quantity) * (num(r.unit_cost) || pr.cost), supplier: vname[r.vendor_id] || pr.sup, by: names[r.submitted_by] || 'Staff', rkey: 'in', status: 'pending' });
  }
  const orders = [];
  for (const o of poRows) {
    const it = (o.purchase_order_items || [])[0]; const pr = it && pid[it.product_id]; if (!pr) continue;
    orders.push({ no: o.po_id, poId: o.po_id, item: pr.id, qty: (o.purchase_order_items || []).reduce((s, i) => s + num(i.quantity), 0),
      sup: (o.vendors && o.vendors.vendor_name) || pr.sup, step: o.status === 'received' ? 3 : 1, due: o.expected_date, cost: it.unit_cost == null ? null : num(it.unit_cost), done: o.status === 'received', more: (o.purchase_order_items || []).length - 1 });
  }
  const alerts = alertRows.map((a) => ({ id: a.alert_id, type: a.alert_type, pid: String(a.product_id), t: a.created_at })).filter((a) => pid[a.pid] || products.find((p) => p.id === a.pid));
  const expired = { n: expRows.length, value: expRows.reduce((s, b) => s + num(b.current_quantity) * num(b.unit_cost), 0) };

  // products each supplier delivers (from their active batches)
  const items = {};
  for (const b of bat) { const pr = pid[b.product_id]; if (pr && b.vendor_id) (items[b.vendor_id] ||= new Set()).add(pr.id); }
  const vendorsOut = vend.map((v) => ({ id: v.vendor_id, name: v.vendor_name, contact: v.contact_person_name || '', phone: v.phone_number || '',
    lead: v.lead_time_days == null ? 2 : v.lead_time_days, items: [...(items[v.vendor_id] || [])] }));

  const ph = await supabase.from('profiles').select('user_id, avatar_url, cover_url, username');
  const photoBy = Object.fromEntries((ph.data || []).map((r) => [r.user_id, r]));
  const mePh = photoBy[user.id] || {};
  const photos = ph.error ? null : { avatar: photoUrl(mePh.avatar_url), cover: photoUrl(mePh.cover_url), avatarPath: mePh.avatar_url || '', coverPath: mePh.cover_url || '', username: mePh.username || '' };

  return {
    photos, records,
    vendors: vendorsOut, requests, orders, alerts, expired,
    me: { id: user.id, companyId: meRow.company_id, name: meRow.full_name || 'You', role: meRow.role, company: (comp[0] && comp[0].company_name) || '', isDemo: !!(comp[0] && comp[0].is_demo) },
    products, use, series, moves, waste, daily, tasks,
    rules: {
      adminFinance: !!st.admin_can_see_finance, limit: num(st.waste_approval_limit) || 50,
      autonomy: st.autonomy || 'draft', autoLimit: st.auto_order_limit == null ? 100 : num(st.auto_order_limit),
      autoCap: st.auto_order_daily_cap == null ? 500 : num(st.auto_order_daily_cap), expDays: num(st.expiring_soon_days) || 3,
      pushTaken: st.push_taken, pushLow: st.push_low, pushApproval: st.push_approval,
      lowAlert: st.low_alert !== false, expAlert: st.expiry_alert !== false, anomaly: st.flag_anomaly !== false, confirm: st.confirm_voice !== false,
    },
    team: prof.map((p) => ({ photo: photoUrl((photoBy[p.user_id] || {}).avatar_url), cover: photoUrl((photoBy[p.user_id] || {}).cover_url), username: (photoBy[p.user_id] || {}).username || '', id: p.user_id, name: p.full_name || p.email || 'Member', role: p.role, active: p.is_active !== false, email: p.email || '' })),
  };
}

/* ---- writes: all go through database functions that check role and stock ---- */
const rpc = async (fn, args) => { const { error, data } = await supabase.rpc(fn, args); if (error) throw error; return data; };

/* live numbers: reload when another device of this company saves something. Safe to call again and again. */
let sync = null; // { cid, link }
export function syncStart(onChange) {
  if (sync && sync.cid === CID) return;
  syncStop();
  if (!CID) return;
  sync = { cid: CID, link: liveSync(realtimeChannel(supabase, `data-${CID}`), onChange) };
  writes.after = () => sync && sync.link.ping();
}
export function syncStop() { if (sync) sync.link.close(); sync = null; writes.after = null; }

/* sample data: load the fruit-shop sample into an empty company, or wipe and reload it on a demo company */
// Live Watch: the channel the camera laptop and the viewing phones of this company talk through.
export const watchChannel = () => { if (!CID) throw new Error('Sign in first.'); return realtimeChannel(supabase, `watch-${CID}`); };
export const seedSample = () => rpc('seed_demo_fruit_shop');
export const resetDemo = () => rpc('reset_demo');
export const usage = (p, q, auto = false) => rpc('record_usage', { p_product: p.dbId, p_qty: q, ...(auto ? { p_notes: 'Live Watch', p_automated: true } : {}) });

// o = { vendorId, cost, expiry (YYYY-MM-DD), notes }
export const receive = (p, q, o = {}) =>
  rpc('receive_stock', { p_product: p.dbId, p_vendor: o.vendorId || p.supId || null, p_qty: q, p_unit_cost: o.cost != null ? o.cost : (p.cost || null),
    p_expiry: o.expiry || null, p_notes: o.notes || null });

// staff cannot add stock by themselves: they send a request that an owner/admin approves
export async function requestStockIn(p, q, o = {}) {
  const user = await currentUser();
  const { data: prof } = await supabase.from('profiles').select('company_id').eq('user_id', user.id).single();
  const { error } = await supabase.from('stock_in_requests').insert({
    company_id: prof.company_id, submitted_by: user.id, product_id: p.dbId, vendor_id: o.vendorId || p.supId || null, quantity: q,
    unit_cost: o.cost != null ? o.cost : (p.cost || null), expiry_date: o.expiry || null, notes: o.notes || null, status: 'pending' });
  if (error) throw error;
}
export const reviewStockIn = (id, ok, reason) => rpc('review_stock_in', { p_request: id, p_approve: ok, p_reason: reason || null });

// waste is taken from the oldest-expiry batches first (expired batches included); staff over the limit are refused
export const waste = (p, q, reason = 'spoiled') => rpc('record_waste_product', { p_product: p.dbId, p_qty: q, p_reason: reason });
export const writeOffExpired = () => rpc('write_off_expired', {});
/* AI scan: save the scan the worker acted on, write it off inside the database rules (migration 0014), undo it */
export async function saveScan(r, p) {
  const u = await currentUser();
  const row = must(await supabase.from('inspections').insert(scanRow(r, { companyId: CID, userId: u && u.id, productId: p.dbId })).select('inspection_id').single());
  return row.inspection_id;
}
export const scanWaste = (inspectionId, kg) => rpc('ai_scan_waste', { p_inspection: inspectionId, p_qty: kg });
export const undoScanWaste = (inspectionId) => rpc('undo_ai_waste', { p_inspection: inspectionId });

export const requestWaste = (p, q, reason = 'spoiled') => rpc('request_approval', { p_kind: 'waste', p_payload: { product_id: p.dbId, qty: q, reason } });
export const decideApproval = (id, ok, reason) => rpc('decide_approval', { p_approval: id, p_approve: ok, p_reason: reason || null });

/* ---- purchase orders ---- */
const poItems = (p, q) => [{ product_id: p.dbId, quantity: q, unit_cost: p.cost || null }];
const needVendor = (p) => { if (!p.supId) throw new Error('Add a supplier first (People page).'); return p.supId; };
export const requestPO = (p, q) => rpc('request_approval', { p_kind: 'purchase_order', p_payload: { vendor_id: needVendor(p), items: poItems(p, q), note: null } });
export const createPO = (p, q) => rpc('create_purchase_order', { p_vendor: needVendor(p), p_items: poItems(p, q), p_note: null });
// p_lines is only sent when something differs, so "all arrived" also works before 0019 is run
export const receivePO = (id, lines) => rpc('receive_purchase_order', lines ? { p_po: id, p_lines: lines } : { p_po: id });
export const cancelPO = (id) => rpc('cancel_purchase_order', { p_po: id });

/* ---- stock count and alerts ---- */
export const adjust = (p, counted, reason) => rpc('adjust_stock', { p_product: p.dbId, p_counted: counted, p_reason: reason || 'stock count' });
/* owner only; keys are the database column names, e.g. { autonomy: 'auto', auto_order_limit: 150 } */
export const updateSettings = (patch) => rpc('update_settings', { p_patch: patch });
export const completeTask = (id, done) => rpc('complete_task', { p_task: Number(id), p_done: done });
export const createTask = (v) => rpc('create_task', { p_title: v.title, p_assigned: v.assigned || null, p_due: v.due || null, p_priority: v.priority || 'normal' });
export const cancelTask = (id) => rpc('cancel_task', { p_task: Number(id) });
export const auditFeed = (limit, before) => rpc('audit_feed', { p_limit: limit || 60, p_before: before || null });
export const ackAlerts = (ids) => ids.length ? rpc('acknowledge_alerts', { p_ids: ids }) : Promise.resolve(0);

/* ---- item pictures: the sticker is a small png in the public item-images bucket, inside a folder named after the company; the product keeps only the path ---- */
export const pictureUrl = (path) => !path ? '' : path[0] === '/' ? path : supabase.storage.from('item-images').getPublicUrl(path).data.publicUrl;
async function uploadSticker(dataUrl) {
  const path = `${CID}/${crypto.randomUUID()}.png`;
  const { error } = await supabase.storage.from('item-images').upload(path, await (await fetch(dataUrl)).blob(), { contentType: 'image/png', cacheControl: '31536000' });
  if (error) throw new Error('The picture could not be saved: ' + error.message);
  return path;
}
const dropPicture = (path) => path && path[0] !== '/' ? supabase.storage.from('item-images').remove([path]).catch(() => {}) : null; // best effort: a left-over file is harmless

/* ---- edit items and suppliers (owner/admin; RLS enforces it) ---- */
export async function updateProduct(dbId, v, oldPath) {
  const image = v.img ? await uploadSticker(v.img) : null; // no new picture chosen = keep the current one
  must(await supabase.from('products').update({
    product_name: v.name, unit_of_measure: v.unit, min_stock_threshold: Number(v.reorder) || 0, shelf_life_days: Number(v.shelf) || null,
    selling_price: Number(v.price) || null, ...(image ? { image_url: image } : {}) }).eq('product_id', dbId));
  if (image) await dropPicture(oldPath);
}
export const updateVendor = (id, v) => supabase.from('vendors').update({
  vendor_name: v.name, contact_person_name: v.contact || null, phone_number: v.phone || null, lead_time_days: Number(v.lead) || 2 }).eq('vendor_id', id).then(must);
/* ---- onboarding: register, create a company or join with an invite code ---- */
export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  return data; // data.session is null when the project requires email confirmation
}
export const createCompany = (name, registration, fullName) =>
  rpc('create_company', { p_name: name, p_registration: registration || null, p_full_name: fullName || null });
export const joinCompany = (code, fullName) => rpc('join_company', { p_code: code, p_full_name: fullName || null });

/* ---- team ---- */
export const createInvite = (role) => rpc('create_invite', { p_role: role });
export const setMember = (id, role, active) => rpc('set_member', { p_user: id, p_role: role, p_active: active });

/* ---- your own profile: name, photo, cover. Photos live in your own folder of the public bucket profile-photos (0020) ---- */
export const photoUrl = (path) => (path ? supabase.storage.from('profile-photos').getPublicUrl(path).data.publicUrl : '');
const ownRow = async (patch) => { const u = await currentUser(); must(await supabase.from('profiles').update(patch).eq('user_id', u.id)); };
/* username is left out before 0020 is run; '' clears it */
export async function setNames(name, username) {
  try { await ownRow({ full_name: name, ...(username === undefined ? {} : { username: username || null }) }); }
  catch (e) { throw /duplicate|unique/i.test(e.message) ? new Error('That username is taken.') : e; }
}
/* kind: 'avatar' | 'cover'; dataUrl null = back to the default. The old file is removed after the new one is saved. */
export async function setPhoto(kind, dataUrl, oldPath) {
  let path = null;
  if (dataUrl) {
    const u = await currentUser();
    path = `${u.id}/${kind}-${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from('profile-photos').upload(path, await (await fetch(dataUrl)).blob(), { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw new Error('The photo could not be saved: ' + error.message);
  }
  await ownRow({ [`${kind}_url`]: path });
  if (oldPath) await supabase.storage.from('profile-photos').remove([oldPath]).catch(() => {}); // a left-over file is harmless
}

/* ---- suppliers and items (owner/admin only; RLS enforces it). Delete = soft delete, history stays ---- */
function must(r) { if (r.error) throw r.error; return r.data; }
export const addVendor = (v) => supabase.from('vendors').insert({
  company_id: CID, vendor_name: v.name, contact_person_name: v.contact || null, phone_number: v.phone || null,
  lead_time_days: Number(v.lead) || 2 }).then(must);
export const removeVendor = (id) => supabase.from('vendors').update({ deleted_at: new Date().toISOString() }).eq('vendor_id', id).then(must);

export async function addProduct(v) {
  const image = v.img ? await uploadSticker(v.img) : null;
  const row = must(await supabase.from('products').insert({
    company_id: CID, sku: 'P' + Date.now().toString(36).toUpperCase(), product_name: v.name, unit_of_measure: v.unit || 'kg',
    min_stock_threshold: Number(v.reorder) || 0, shelf_life_days: Number(v.shelf) || null, selling_price: Number(v.price) || null, image_url: image }).select('product_id').single());
  if (Number(v.stock) > 0) await rpc('receive_stock', { p_product: row.product_id, p_vendor: v.vendor ? Number(v.vendor) : null,
    p_qty: Number(v.stock), p_unit_cost: Number(v.cost) || null, p_expiry: null, p_notes: 'opening stock' });
  return row.product_id;
}
export const removeProduct = (dbId) => supabase.from('products').update({ deleted_at: new Date().toISOString() }).eq('product_id', dbId).then(must);
