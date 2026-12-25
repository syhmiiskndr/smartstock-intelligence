import assert from 'node:assert/strict';
import { usualSuppliers, toItemUnit } from '../stockRules.js';

const vendors = [{ vendor_id: 1, vendor_name: 'A' }, { vendor_id: 2, vendor_name: 'B' }];
const d = (product_id, vendor_id, received_date) => ({ product_id, vendor_id, received_date });
const s = usualSuppliers([d(7, 2, '2026-12-01'), d(7, 2, '2026-12-02'), d(7, 1, '2026-12-20'), d(8, 9, '2026-12-01')], vendors);
assert.equal(s[7].name, 'B');
assert.equal(s[8], undefined); // removed supplier
assert.equal(s[9], undefined); // never delivered: no guess

assert.equal(toItemUnit(0.5, 'kg', 'g'), 500);
assert.equal(toItemUnit(2, 'kg', 'kg'), 2);
assert.equal(toItemUnit(30, null, 'g'), 30);
assert.equal(toItemUnit(2, 'kg', 'biji'), null);
console.log('stockRules ok');
