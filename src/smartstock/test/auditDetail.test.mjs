import { detail } from '../auditDetail.js';
const ctx = { L: (en) => en, product: () => ({ name: 'Guava', unit: 'kg' }), vendor: () => 'Pasar Borong', qty: String, money: (n) => 'RM ' + n.toFixed(2), date: (s) => s };
const ok = (name, c) => { if (!c) { console.log('FAIL', name); process.exitCode = 1; } };
const get = (r, k) => (r.list.find((x) => x[0] === k) || [])[1];

const ask = { src: 'audit', table: 'approvals', action: 'INSERT', id: 7, data: { status: 'pending', payload: { vendor_id: 1, items: [{ product_id: 3, quantity: 10, unit_cost: 3 }] } } };
const done = { ...ask, action: 'UPDATE', data: { ...ask.data, status: 'approved' } };
let r = detail(ask, [done, ask], ctx);
ok('order sentence', r.sum === '10 kg Guava');
ok('estimate', get(r, 'Estimate') === 'RM 30.00' && get(r, 'Supplier') === 'Pasar Borong');
ok('latest status', get(r, 'Status') === 'Approved');
ok('costs hidden', get(detail(ask, [ask], { ...ctx, money: null }), 'Estimate') === undefined);

const open = { src: 'stock', type: 'receive', pid: 3, qty: 5, unit: 'kg', note: 'opening stock', batch: 'B1', vendor: null, cost: 4, expiry: '2026-12-27' };
const added = { src: 'audit', table: 'products', action: 'INSERT', id: 3 };
r = detail(added, [added, open], ctx);
ok('opening stock', r.sum === '5 kg' && get(r, 'Supplier') === 'Not chosen' && get(r, 'Unit cost') === 'RM 4.00/kg');
ok('no opening stock', get(detail({ ...added, id: 9 }, [open], ctx), 'Opening stock') === 'None');
// before migration 0017 nothing is claimed
ok('old feed', detail(added, [added, { src: 'stock', type: 'receive', pid: 3, qty: 5 }], ctx).list.length === 0);
