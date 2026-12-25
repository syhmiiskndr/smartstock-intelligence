import assert from 'node:assert/strict';
import { receiveLine } from '../stockRules.js';

assert.deepEqual(receiveLine(7, { qty: '8', cost: '3', expiry: '2027-01-02' }), { product_id: 7, quantity: 8, unit_cost: 3, expiry_date: '2027-01-02' });
// blank price and date keep the ordered values (left out of the line)
assert.deepEqual(receiveLine(7, { qty: 8, cost: '', expiry: '' }), { product_id: 7, quantity: 8 });
for (const bad of [{ qty: 0 }, { qty: '' }, { qty: 'x' }, { qty: 1, cost: -1 }, { qty: 1, cost: 'x' }]) assert.equal(receiveLine(7, bad), null);
console.log('receiveLine ok');
