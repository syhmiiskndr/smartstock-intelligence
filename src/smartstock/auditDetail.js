/* What an Activity row is about: `sum` is added to the row's sentence, `list` is the [label, value] pairs shown on tap.
   `rows` is every loaded event, newest first. `ctx` = { L, product(dbId) → {name, unit}, vendor(id), qty(n), money(n) | null, date(s) }.
   Batch fields on stock rows need migration 0017; without it they are simply left out. */
export function detail(e, rows, ctx) {
  const { L, product, vendor, qty, money, date } = ctx;
  const list = [];
  const add = (label, v) => { if (v !== null && v !== undefined && v !== '') list.push([label, v]); };
  const amount = (q, pid, unit) => `${qty(Number(q) || 0)} ${unit || product(pid).unit}`.trim();
  const price = (n, pid, unit) => (money && n != null ? `${money(n)}/${unit || product(pid).unit}` : null);
  const supplier = (name) => add(L('Supplier', 'Pembekal'), name || L('Not chosen', 'Tidak dipilih'));
  const batch = (s) => {
    add(L('Unit cost', 'Harga seunit'), price(s.cost, s.pid, s.unit));
    add('Batch', s.batch);
    add(L('Expires', 'Luput'), s.expiry && date(s.expiry));
  };
  let sum = '';

  if (e.src === 'stock') {
    if (!('batch' in e)) return { sum, list };
    if (e.type === 'receive') {
      supplier(e.vendor); if (e.vendor) sum = e.vendor;
      const po = /^PO #\d+, ordered ([\d.]+)$/.exec(e.note || '');
      const diff = po ? +(Number(e.qty) - Number(po[1])).toFixed(3) : 0;
      if (diff) {
        const by = amount(Math.abs(diff), e.pid, e.unit);
        const said = diff < 0 ? L(`${by} short`, `kurang ${by}`) : L(`${by} extra`, `lebih ${by}`);
        add(L('Ordered', 'Diorder'), amount(po[1], e.pid, e.unit));
        add(L('Difference', 'Beza'), said);
        sum = sum ? `${sum} · ${said}` : said;
      }
    }
    batch(e);
    add(L('Note', 'Nota'), e.note === 'opening stock' ? L('Opening stock of a new item', 'Stok awal item baru') : e.note && e.note.replace(/^(PO #\d+), ordered [\d.]+$/, '$1'));
  } else if (e.table === 'products' && e.action === 'INSERT') {
    const o = rows.find((r) => r.src === 'stock' && r.note === 'opening stock' && String(r.pid) === String(e.id));
    if (o) { sum = amount(o.qty, o.pid, o.unit); supplier(o.vendor); add(L('Opening stock', 'Stok awal'), sum); batch(o); }
    else if (rows.some((r) => 'batch' in r)) add(L('Opening stock', 'Stok awal'), L('None', 'Tiada'));
  } else if (['approvals', 'stock_in_requests', 'purchase_orders'].includes(e.table)) {
    const d = e.data || {}, pl = d.payload || d, items = pl.items || (pl.product_id ? [pl] : []);
    const names = items.map((i) => `${amount(i.quantity ?? i.qty, i.product_id)} ${product(i.product_id).name}`.trim());
    if (names.length) { sum = names[0] + (names.length > 1 ? ` +${names.length - 1}` : ''); add(L('Item', 'Item'), names.join(', ')); }
    if (pl.vendor_id) supplier(vendor(pl.vendor_id));
    const costs = items.map((i) => (i.unit_cost == null ? null : Number(i.unit_cost) * Number(i.quantity ?? i.qty)));
    if (money && costs.length && costs.every((c) => c != null)) add(L('Estimate', 'Anggaran'), money(costs.reduce((a, c) => a + c, 0)));
    add(L('Expected', 'Dijangka'), d.expected_date && date(d.expected_date));
    add(L('Expires', 'Luput'), d.expiry_date && date(d.expiry_date));
    add(L('Reason', 'Sebab'), d.reason || pl.reason);
    // where the request or order stands now, not where it stood when this row was written
    const now = rows.find((r) => r.table === e.table && r.id === e.id && r.data && r.data.status);
    const status = (now ? now.data : d).status;
    add('Status', status && ({ pending: L('Waiting for approval', 'Menunggu kelulusan'), approved: L('Approved', 'Diluluskan'), rejected: L('Rejected', 'Ditolak'),
      ordered: L('Ordered', 'Sudah order'), received: L('Received', 'Diterima'), cancelled: L('Cancelled', 'Dibatalkan') }[status] || status));
  }
  return { sum, list };
}
