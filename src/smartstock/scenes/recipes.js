/* Scene "recipes" – one file per page. Receives the shared engine API and returns its render functions.
   Each company sees only its own recipes (database rule). Everyone can check and cook a recipe; owner/admin add, edit and remove.
   Buttons use data-pp (handled in engine.js ppAct): addrecipe, editrecipe:<id>, delrecipe:<id>, cookrecipe:<id>, recipetarget:<id>. */
import { recipeLines } from '../recipes.js';

export default function recipesScene(api) {
  const { S, L, P, sh, esc, pn, fq, isMgr } = api;

  const amt = (l) => (l.grams && l.grams < 1000 ? `${Math.round(l.grams)} g` : `${fq(l.need)} ${l.uom === 'pcs' ? L('pcs', 'biji') : l.uom}`);

  function card(r, mgr) {
    const lines = recipeLines(r, 1, P);
    const short = lines.filter((l) => l.short).length;
    const pills = lines.map((l) => `<span class="pill ${l.short ? 'bad' : ''}" title="${l.short ? L('Not enough in stock', 'Stok tidak cukup') : ''}">${esc(l.p ? pn(l.p) : L('(removed item)', '(item dibuang)'))} · ${amt(l)}</span>`).join('');
    const weighable = lines.some((l) => l.grams > 0);
    return `<div class="sup"><div class="sup-h"><b>${esc(r.name)}</b>${mgr ? `<span><button class="mng-x" data-pp="editrecipe:${r.id}" aria-label="${L('Edit', 'Edit')} ${esc(r.name)}">✎</button> <button class="mng-x" data-pp="delrecipe:${r.id}" aria-label="${L('Remove', 'Buang')} ${esc(r.name)}">✕</button></span>` : ''}</div>
     <span class="meta" style="margin:0">${L(`Makes ${fq(r.servings)}`, `Untuk ${fq(r.servings)}`)}${short ? ` · <b style="color:var(--bad)">${L(`${short} item${short === 1 ? '' : 's'} short`, `${short} item tak cukup`)}</b>` : ''}${r.notes ? ' · ' + esc(r.notes) : ''}</span>
     <div class="row" style="margin:0">${pills || `<span class="pill">${L('no ingredients', 'tiada bahan')}</span>`}</div>
     <div class="p-chips" style="margin-top:6px">${weighable ? `<button class="chip" data-pp="recipetarget:${r.id}">${L('Check with camera', 'Semak dengan kamera')}</button>` : ''}<button class="chip" data-pp="cookrecipe:${r.id}" ${short ? 'disabled' : ''}>${L('Use stock', 'Guna stok')}</button></div></div>`;
  }

  function recipesPage() {
    const mgr = isMgr(), list = S.recipes || [];
    const first = list[0] ? list[0].name.toLowerCase() : L('banana cake', 'kek pisang');
    return `${sh(L('Recipes', 'Resipi'), L(`${list.length} recipe${list.length === 1 ? '' : 's'} · your company's own`, `${list.length} resipi · milik syarikat anda`))}
   <div class="h2-row"><h2 class="h2">${L('Your recipes', 'Resipi anda')}</h2>${mgr && S.live ? `<button class="btn add-btn" data-pp="addrecipe">+ ${L('Add recipe', 'Tambah resipi')}</button>` : ''}</div>
   <div class="cluster">${list.length ? list.map((r) => card(r, mgr)).join('') : `<p class="p-body">${mgr ? L('No recipes yet. Add the ones your kitchen makes, with how much of each item they use.', 'Belum ada resipi. Tambah resipi dapur anda, dengan berapa banyak setiap item digunakan.') : L('No recipes yet. Ask an owner or admin to add them.', 'Belum ada resipi. Minta pemilik atau admin tambah.')}</p>`}</div>
   <p class="demo-note">${L(`Say "make ${first}" to set the photo target, or "use stock for ${first}" to take the ingredients out.`, `Sebut "buat ${first}" untuk sasaran gambar, atau "guna stok untuk ${first}" untuk keluarkan bahan.`)}</p>`;
  }

  return { recipes: recipesPage };
}
