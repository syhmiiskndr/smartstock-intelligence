/* Scene "audit" – the activity log for owners and admins: who did what, newest first.
   Data comes from the database function audit_feed(): stock movements, item / supplier / order / approval / rule changes
   and completed tasks. Managers only (enforced in the database, not just hidden here). */
import { dayKey, fromKey, range } from '../auditRange.js';
import { detail } from '../auditDetail.js';

export default function auditScene(api) {
  const { S, L, esc, pn, P, sh, U, fq } = api;

  const GROUPS = () => [['all', L('All', 'Semua')], ['stock', L('Stock', 'Stok')], ['catalog', L('Items and suppliers', 'Item dan pembekal')],
    ['orders', L('Orders and approvals', 'Order dan kelulusan')], ['rules', L('Rules', 'Tetapan')], ['tasks', L('Tasks', 'Tugas')]];

  const FIELD = () => ({ min_stock_threshold: L('reorder level', 'paras susun semula'), capacity: L('capacity', 'kapasiti'), shelf_life_days: L('shelf life', 'hayat simpanan'),
    product_name: L('name', 'nama'), unit_of_measure: L('unit', 'unit'), vendor_name: L('name', 'nama'), lead_time_days: L('delivery days', 'hari penghantaran'),
    contact_person_name: L('contact', 'kenalan'), phone_number: L('phone', 'telefon'), expiring_soon_days: L('expiry warning days', 'hari amaran luput'),
    approval_limit: L('approval limit', 'had kelulusan'), admin_can_see_finance: L('admin sees costs', 'admin nampak kos') });

  const group = (e) => e.src === 'stock' ? 'stock' : e.src === 'task' ? 'tasks'
    : ['products', 'vendors'].includes(e.table) ? 'catalog' : e.table === 'company_settings' ? 'rules' : 'orders';

  const pname = (e) => { const p = e.pid && P.find((x) => String(x.dbId) === String(e.pid)); return p ? pn(p) : (e.product || ''); };
  const val = (v) => v === null || v === undefined || v === '' ? L('empty', 'kosong') : typeof v === 'boolean' ? (v ? L('yes', 'ya') : L('no', 'tidak')) : String(v);
  const diff = (ch) => {
    const f = FIELD(), keys = Object.keys(ch || {}).filter((k) => k !== 'deleted_at');
    return keys.slice(0, 3).map((k) => `${f[k] || k.replace(/_/g, ' ')} ${val(ch[k].old)} → ${val(ch[k].new)}`).join(', ') + (keys.length > 3 ? ` +${keys.length - 3}` : '');
  };

  /* one sentence per event, in the current language */
  function text(e, sum) {
    if (e.src === 'stock') {
      const n = pname(e), q = `${fq(Number(e.qty) || 0)} ${U(e.unit)}`;
      const said = ({ usage: L(`used ${q} ${n}`, `guna ${q} ${n}`), receive: L(`received ${q} ${n}`, `terima ${q} ${n}`), waste: L(`reported waste: ${q} ${n}`, `lapor sisa: ${q} ${n}`),
        adjust: L(`adjusted ${n} by ${q}`, `laras ${n} sebanyak ${q}`) })[e.type] || `${e.type}: ${q} ${n}`;
      return said + (sum ? ` · ${sum}` : '');
    }
    if (e.src === 'task') return L(`completed task: ${e.title}`, `siap tugas: ${e.title}`);
    const ch = e.changes || {}, name = e.name || '', st = ch.status && ch.status.new, d = e.data || {};
    switch (e.table) {
      case 'products':
        if (e.action === 'INSERT') return L(`added item ${name}`, `tambah item ${name}`) + (sum ? ` · ${sum}` : '');
        if (ch.deleted_at && ch.deleted_at.new) return L(`removed item ${name}`, `buang item ${name}`);
        return L(`changed ${name}: ${diff(ch)}`, `ubah ${name}: ${diff(ch)}`);
      case 'vendors':
        if (e.action === 'INSERT') return L(`added supplier ${name}`, `tambah pembekal ${name}`);
        if (e.action === 'DELETE') return L(`removed supplier ${name}`, `buang pembekal ${name}`);
        return L(`changed supplier ${name}: ${diff(ch)}`, `ubah pembekal ${name}: ${diff(ch)}`);
      case 'purchase_orders':
        if (e.action === 'INSERT') return L(`created order PO #${e.id}`, `cipta order PO #${e.id}`);
        return st ? L(`order PO #${e.id} is now ${st}`, `order PO #${e.id} kini ${st}`) : L(`changed order PO #${e.id}`, `ubah order PO #${e.id}`);
      case 'approvals': {
        const kind = d.kind === 'purchase_order' ? L('order', 'order') : d.kind === 'waste' ? L('waste', 'sisa') : (d.kind || '');
        if (e.action === 'INSERT') return L(`requested approval: ${kind} ${sum}`, `minta kelulusan: ${kind} ${sum}`);
        const of = sum ? `: ${sum}` : '';
        return st === 'approved' ? L(`approved ${kind} request${of}`, `lulus permintaan ${kind}${of}`) : st === 'rejected' ? L(`rejected ${kind} request${of}`, `tolak permintaan ${kind}${of}`)
          : L(`updated ${kind} request${of}`, `kemas kini permintaan ${kind}${of}`);
      }
      case 'stock_in_requests':
        if (e.action === 'INSERT') return L(`requested to add ${sum || 'stock'}`, `minta tambah ${sum || 'stok'}`);
        return st === 'approved' ? L('approved a stock-in request', 'lulus permintaan stok masuk') : st === 'rejected' ? L('rejected a stock-in request', 'tolak permintaan stok masuk') : L('updated a stock-in request', 'kemas kini permintaan stok masuk');
      case 'company_settings': return L(`changed rules: ${diff(ch)}`, `ubah tetapan: ${diff(ch)}`);
      default: return `${e.action} ${e.table}`;
    }
  }

  const hhmm = (d) => d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const csvCell = (v) => '"' + String(v).replace(/"/g, '""') + '"';
  const loc = () => (S.lang === 'ms' ? 'ms-MY' : 'en-GB');
  const AREA = () => Object.fromEntries(GROUPS());
  const icon = (e) => e.src === 'task' ? ['✓', 'ok'] : e.src === 'stock' ? ({ receive: ['↓', 'ok'], waste: ['✕', 'bad'], usage: ['↑', ''] })[e.type] || ['±', ''] : [e.action === 'INSERT' ? '+' : '✎', ''];
  const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const ctx = () => ({ L, qty: (n) => fq(n),
    product: (id) => { const p = P.find((x) => String(x.dbId) === String(id)); return p ? { name: pn(p), unit: U(p.unit) } : { name: '', unit: '' }; },
    vendor: (id) => ((S.vendors || []).find((v) => String(v.id) === String(id)) || {}).name,
    money: api.canFin() ? (n) => `RM ${Number(n).toFixed(2)}` : null,
    date: (d) => new Date(d).toLocaleDateString(loc(), { day: 'numeric', month: 'short' }) });

  function audit() {
    const A = S.auditV || { rows: [], more: false, loading: true, filter: 'all', err: '' };
    const today = dayKey(new Date()), sel = fromKey(A.date || today), period = A.period || 'day';
    const [from, to] = range(period, sel);
    const inArea = A.rows.filter((e) => A.filter === 'all' || group(e) === A.filter);
    const rows = inArea.filter((e) => { const t = new Date(e.at); return t >= from && t < to; });

    const count = {};
    inArea.forEach((e) => { const k = dayKey(new Date(e.at)); count[k] = (count[k] || 0) + 1; });
    const y = sel.getFullYear(), m = sel.getMonth(), days = new Date(y, m + 1, 0).getDate();
    const max = Math.max(1, ...Object.values(count));
    const cell = (d) => {
      const k = dayKey(d), n = count[k] || 0, on = d >= from && d < to;
      return { k, n, h: n ? Math.round(20 + 70 * n / max) : 0, attrs: `data-adate="${k}" ${k > today ? 'disabled' : ''} aria-pressed="${on}" aria-label="${esc(d.toLocaleDateString(loc(), { day: 'numeric', month: 'long' }))}, ${n}"` };
    };
    const wd = [...Array(7)].map((_, i) => new Date(2024, 0, 1 + i).toLocaleDateString(loc(), { weekday: 'narrow' }));
    const cal = `<div class="au-cal">${wd.map((w) => `<b>${w}</b>`).join('')}${'<i></i>'.repeat((new Date(y, m, 1).getDay() + 6) % 7)}${[...Array(days)].map((_, i) => { const c = cell(new Date(y, m, i + 1)); return `<button class="${c.n ? 'has' : ''}" style="--h:${c.h}%" ${c.attrs}>${i + 1}</button>`; }).join('')}</div>`;
    const [w0] = range('week', sel);
    const strip = `<div class="au-strip">${[...Array(7)].map((_, i) => { const d = new Date(w0.getFullYear(), w0.getMonth(), w0.getDate() + i), c = cell(d); return `<button ${c.attrs}><span>${d.toLocaleDateString(loc(), { weekday: 'short' })}</span><i><em style="--v:${c.n ? Math.max(15, Math.round(100 * c.n / max)) : 0}%"></em></i><b>${d.getDate()}</b></button>`; }).join('')}</div>`;

    // identical events (same person, day, sentence and detail) are one line with a count
    const merged = [], c0 = ctx();
    for (const e of rows) {
      const at = new Date(e.at), d = detail(e, A.rows, c0), t = cap(text(e, d.sum)), key = `${dayKey(at)}|${e.who}|${t}|${d.list}`, last = merged[merged.length - 1];
      if (last && last.key === key) last.n++; else merged.push({ e, at, t, key, list: d.list, n: 1 });
    }
    const limit = A.limit || 30;
    let lastDay = '';
    const list = merged.slice(0, limit).map(({ e, at, t, n, list }) => {
      const k = dayKey(at), [ch, tone] = icon(e);
      const head = k !== lastDay ? `<h3 class="au-day">${esc(k === today ? L('Today', 'Hari ini') : at.toLocaleDateString(loc(), { weekday: 'short', day: 'numeric', month: 'short' }))}</h3>` : '';
      lastDay = k;
      const row = `<i class="au-ic ${tone}" aria-hidden="true">${ch}</i><span class="au-t"><b>${esc(t)}</b>${n > 1 ? `<em>×${n}</em>` : ''}<small>${AREA()[group(e)]} · ${esc(e.who)}</small></span><time>${hhmm(at)}</time>`;
      if (!list.length) return `${head}<div class="au-row">${row}<i class="au-more"></i></div>`;
      return `${head}<details class="au-item"><summary class="au-row">${row}<i class="au-more" aria-hidden="true">⌄</i></summary><dl>${list.map(([k2, v]) => `<div><dt>${esc(k2)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>`;
    }).join('');

    const csv = 'time,who,area,what,detail\n' + rows.map((e) => { const d = detail(e, A.rows, c0); return [new Date(e.at).toISOString(), e.who, group(e), text(e, d.sum), d.list.map((x) => x.join(': ')).join('; ')].map(csvCell).join(','); }).join('\n');
    const periods = [['day', L('Day', 'Hari')], ['week', L('Week', 'Minggu')], ['month', L('Month', 'Bulan')]];
    return `${sh(L('Activity', 'Aktiviti'), `${rows.length} ${L(rows.length === 1 ? 'action' : 'actions', 'tindakan')}`)}
    <div class="au-bar"><div class="seg" role="group" aria-label="${L('Period', 'Tempoh')}">${periods.map(([k, t]) => `<button data-aperiod="${k}" aria-pressed="${period === k}">${t}</button>`).join('')}</div>
     ${rows.length ? `<a class="btn" download="smartstock-activity.csv" href="data:text/csv;charset=utf-8,${encodeURIComponent(csv)}" aria-label="${L('Download CSV', 'Muat turun CSV')}">⤓ CSV</a>` : ''}</div>
    ${A.err ? `<p class="lg-err" role="alert">${esc(A.err)}</p>` : ''}
    <button class="au-pick" data-acal="1" aria-expanded="${!!A.cal}">${sel.toLocaleDateString(loc(), { month: 'long', year: 'numeric' })}<i aria-hidden="true">${A.cal ? '⌃' : '⌄'}</i></button>
    <div class="au-wrap${A.cal ? ' cal-open' : ''}"><div class="au-side">
      <div class="au-month"><button data-amonth="-1" aria-label="${L('Previous month', 'Bulan sebelum')}">‹</button><b>${sel.toLocaleDateString(loc(), { month: 'long', year: 'numeric' })}</b><button data-amonth="1" aria-label="${L('Next month', 'Bulan depan')}" ${dayKey(new Date(y, m + 1, 1)) > today ? 'disabled' : ''}>›</button></div>${cal}</div>
     <div>${strip}
      <div class="au-chips" role="group" aria-label="${L('Filter', 'Tapis')}">${GROUPS().map(([k, t]) => `<button class="chip" data-afilter="${k}" aria-pressed="${A.filter === k}">${t}</button>`).join('')}</div>
      <div class="au-list">${list || (A.loading ? '' : `<p class="meta">${L('Nothing in this period.', 'Tiada apa-apa dalam tempoh ini.')}</p>`)}</div>
      ${merged.length > limit ? `<div class="row" style="margin-top:14px"><button class="btn" data-alimit="1">${L('Show more', 'Tunjuk lagi')}</button></div>` : ''}
      ${A.loading ? `<p class="meta">${L('Loading…', 'Memuatkan…')}</p>` : ''}</div></div>`;
  }

  return { audit };
}
