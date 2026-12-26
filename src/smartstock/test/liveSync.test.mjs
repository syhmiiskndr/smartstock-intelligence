import assert from 'node:assert/strict';
import { changesData, liveSync, newerBuild } from '../liveSync.js';

const R = 'https://x.supabase.co/rest/v1/';
assert.ok(changesData('POST', R + 'rpc/record_usage'));
assert.ok(changesData('PATCH', R + 'products?product_id=eq.1'));
assert.ok(!changesData('GET', R + 'products'));
assert.ok(!changesData(undefined, R + 'products'));
for (const f of ['refresh_alerts', 'generate_forecasts', 'generate_tasks', 'daily_metrics', 'forecast_history', 'audit_feed'])
  assert.ok(!changesData('POST', R + 'rpc/' + f), f);
assert.ok(!changesData('POST', 'https://x.supabase.co/auth/v1/token'));

/* two devices on one fake channel: one saves, the other reloads once */
const devices = [];
const chan = () => { const fns = {}; const c = { fns, on: (e, f) => { fns[e] = f; }, send: (e, p) => devices.forEach((d) => d !== c && d.fns[e] && d.fns[e](p)), close: () => devices.splice(devices.indexOf(c), 1) }; devices.push(c); return c; };
let laptop = 0, phone = 0;
const a = liveSync(chan(), () => laptop++, 5), b = liveSync(chan(), () => phone++, 5);
a.ping(); a.ping(); a.ping();
await new Promise((r) => setTimeout(r, 30));
assert.deepEqual([laptop, phone], [0, 1]);
a.close(); b.close();

const html = '<script type="module" crossorigin src="/assets/index-NEW.js"></script>';
assert.ok(newerBuild(html, '/assets/index-OLD.js'));
assert.ok(!newerBuild(html, '/assets/index-NEW.js'));
assert.ok(!newerBuild(html, null));
assert.ok(!newerBuild('<html>offline page</html>', '/assets/index-OLD.js'));
console.log('liveSync ok');
