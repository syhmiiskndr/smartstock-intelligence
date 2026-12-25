import assert from 'node:assert/strict';
import { detail } from '../auditDetail.js';

const ctx = { L: (en) => en, product: () => ({ name: 'Guava', unit: 'kg' }), vendor: () => '', qty: String, money: null, date: String };
const row = (qty, note) => detail({ src: 'stock', type: 'receive', qty, unit: 'kg', batch: 'B1', vendor: 'Ladang', note }, [], ctx);

const short = row(8, 'PO #12, ordered 10');
assert.equal(short.sum, 'Ladang · 2 kg short');
assert.deepEqual(short.list.find(([k]) => k === 'Note'), ['Note', 'PO #12']);
assert.equal(row(11.5, 'PO #12, ordered 10').sum, 'Ladang · 1.5 kg extra');
assert.equal(row(10, 'PO #12').sum, 'Ladang');
console.log('receiveShort ok');
