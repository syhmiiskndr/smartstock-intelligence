/* Scene "stock" – one file per page. Receives the shared engine API and returns its render functions.
   "All" puts what needs action on top (empty, low, expiring today) and the rest below; Low / Expiring list only the matches. */
export default function stockScene(api) {
  const { S, P, L, clamp, esc, pn, fq, U, rm0, stockValue, sh, eta } = api;
  const isLow = (p) => p.qty <= p.reorder, isExp = (p) => p.exp <= 3, needs = (p) => isLow(p) || p.exp <= 0;

  function card(p) {
    const tone = isLow(p) ? 'bad' : isExp(p) ? 'warn' : 'ok';
    const badge = p.qty <= 0 ? L('Empty', 'Habis') : isLow(p) ? L('Low', 'Rendah') : p.exp <= 0 ? L('Today', 'Hari ini') : isExp(p) ? p.exp + L('d', 'h') : '';
    const say = p.qty <= 0 ? L('Out of stock', 'Stok habis') : isLow(p) ? L(`Low, ${eta(p)} left`, `Rendah, ${eta(p)}`) : isExp(p) ? L(`Expires in ${p.exp} days`, `Luput ${p.exp} hari`) : L('Healthy', 'Baik');
    const lv = clamp(p.qty / p.cap * 100, 0, 100).toFixed(1);
    let act = '';
    if (needs(p)) {
      const ordered = S.orders.some((o) => o.item === p.id && !o.done);
      act = !isLow(p) ? `<button class="sk-act" data-jar="${p.id}">${L('Sell first', 'Jual dulu')}</button>`
        : !api.isMgr() ? '' : ordered ? `<span class="sk-act done">${L('Ordered', 'Sudah order')}</span>`
        : `<button class="sk-act go" data-reorder="${p.id}">${L('Reorder', 'Order')}</button>`;
    }
    return `<div class="sk ${tone} ${S.pulse === p.id ? 'pulse' : ''}" style="--lv:${lv}%">
      <button class="sk-hit" data-jar="${p.id}" aria-label="${esc(pn(p))}, ${fq(p.qty)} ${U(p.unit)}, ${say}"></button>
      ${badge ? `<span class="sk-bd">${badge}</span>` : ''}
      <span class="sk-ring"><span>${p.imgUrl ? `<img src="${esc(p.imgUrl)}" alt="" loading="lazy">` : `<em>${esc(pn(p)[0] || '?')}</em>`}</span></span>
      <span class="sk-ft"><b>${fq(p.qty)}<small>${U(p.unit)}</small></b><span>${esc(pn(p))}</span></span>${act}</div>`;
  }
  const grid = (list, cls = '') => `<div class="sk-grid ${cls}">${list.map(card).join('')}</div>`;

  function stock() {
    const f = S.filter, mgr = api.isMgr();
    // most urgent first: empty, then low, then expiring today
    const rank = (p) => p.qty <= 0 ? 0 : isLow(p) ? 1 : 2;
    const top = P.filter(needs).sort((a, b) => rank(a) - rank(b)), rest = P.filter((p) => !needs(p));
    const body = f === 'low' || f === 'exp' ? (grid(P.filter(f === 'low' ? isLow : isExp)) || '')
      : (top.length ? `<h2 class="sk-h">${L('Needs you now', 'Perlu tindakan')}</h2>${grid(top, 'need')}` : '') + (rest.length ? `${top.length ? `<h2 class="sk-h">${L('Everything else', 'Yang lain')}</h2>` : ''}${grid(rest)}` : '');
    S.pulse = null;
    const acts = S.live ? `<div class="sk-acts">${mgr && S.expired && S.expired.n ? `<button class="btn sk-exp" data-pp="wexp">⚠ ${L('Write off', 'Tulis-off')} ${S.expired.n}</button>` : ''}<button class="btn primary" data-pp="recv">${L('Receive', 'Terima')}</button>${mgr ? `<button class="btn sk-ico" data-pp="addprod" aria-label="${L('Add item', 'Tambah item')}">+</button><details class="sk-more"><summary class="btn sk-ico" aria-label="${L('More', 'Lagi')}">⋯</summary><div><button class="btn" data-pp="count">${L('Stock count', 'Kiraan stok')}</button><button class="btn" data-pp="manage">${L('Manage items', 'Urus item')}</button></div></details>` : ''}</div>` : '';
    const meta = api.canFin() ? rm0(stockValue()) : `${P.length} ${L('items', 'item')}`;
    const tab = (k, text, n, dot) => `<button data-filter="${k}" aria-pressed="${f === k}">${dot ? `<i class="sk-dot ${dot}"></i>` : ''}${text} ${n}</button>`;
    return `${sh(L('Stock', 'Stok'), meta)}
    <div class="sk-bar"><div class="seg" role="group" aria-label="${L('Filter', 'Tapis')}">${tab('all', L('All', 'Semua'), P.length)}${tab('low', L('Low', 'Rendah'), P.filter(isLow).length, 'bad')}${tab('exp', L('Expiring', 'Luput'), P.filter(isExp).length, 'warn')}</div>${acts}</div>
    ${body}`;
  }

  return { stock };
}
