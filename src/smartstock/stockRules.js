/* small stock rules with no browser or database in them, so they can be tested with plain node */

/* the usual supplier of each product is the one that delivered it most often (newest wins a tie), so one wrong entry
   cannot change it. A product nobody delivered has none: we never guess one. */
export function usualSuppliers(deliveries, vendors) {
  const name = Object.fromEntries(vendors.map((v) => [v.vendor_id, v.vendor_name])), cnt = {}, out = {};
  for (const d of deliveries) {
    if (!(d.vendor_id in name)) continue; // removed supplier
    const c = ((cnt[d.product_id] ||= {})[d.vendor_id] ||= { id: Number(d.vendor_id), name: name[d.vendor_id], n: 0, last: '' });
    c.n += 1; if ((d.received_date || '') > c.last) c.last = d.received_date || '';
  }
  for (const p in cnt) out[p] = Object.values(cnt[p]).sort((x, y) => y.n - x.n || (y.last > x.last ? 1 : -1))[0];
  return out;
}

/* a spoken or weighed amount in the item's own unit (voice and the scales give kg); null = the units do not match */
export function toItemUnit(q, said, unit) {
  if (q == null || !said || said === unit) return q;
  if (said === 'kg' && unit === 'g') return Math.round(q * 1000);
  return null;
}

/** What arrived for one order line. null when the quantity or price is not usable. */
export function receiveLine(productId, { qty, cost, expiry }) {
  const q = Number(qty), c = cost === '' || cost == null ? null : Number(cost);
  if (!(q > 0) || (c != null && !(c >= 0))) return null;
  return { product_id: productId, quantity: q, ...(c != null && { unit_cost: c }), ...(expiry && { expiry_date: expiry }) };
}
