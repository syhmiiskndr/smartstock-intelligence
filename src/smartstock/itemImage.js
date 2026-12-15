/* Item pictures. The owner asks our Worker (/api/item-image) for a few AI pictures, picks one, and it is turned into a small
   sticker here in the browser (white background removed, white outline added). Uploaded photos get the same treatment.
   The chosen sticker travels to the database layer (data.js) as a data URL in the form's hidden #fm-img field. */
import { accessToken } from './data.js';

const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';

/** Resolves { images: [data URL, ...] } or { error: 'forbidden' | 'unavailable' | 'signin' | 'limit' | 'busy' | 'failed' }. Never throws. */
export async function generateOptions(name) {
  const token = await accessToken();
  if (!token) return { error: 'unavailable' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch('/api/item-image', { method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, apikey: KEY }, body: JSON.stringify({ name }) });
    if (r.status === 403) return { error: 'forbidden' };
    if (r.status === 401) return { error: 'signin' };
    if (r.status === 429) return { error: 'limit' };
    if (r.status === 502) return { error: 'busy' };
    if (r.status === 404 || r.status === 503) return { error: 'unavailable' };
    if (!r.ok) return { error: 'failed' };
    const j = await r.json();
    return j && Array.isArray(j.images) && j.images.length ? { images: j.images.map((b) => 'data:image/jpeg;base64,' + b) } : { error: 'failed' };
  } catch { return { error: 'failed' }; } finally { clearTimeout(timer); }
}

/** Picture -> { png, cover }: background (near-white pixels touching the edge) removed, cropped, shrunk, white outline added.
    cover = how much of the frame the item fills; a picture that fills it all (leaves, several items) is a poor sticker. */
export function toSticker(src, S = 96) {
  return new Promise((resolve, reject) => {
    const im = new Image();
    im.onerror = () => reject(new Error('image'));
    im.onload = () => {
      const N = 192, c = document.createElement('canvas'); c.width = c.height = N;
      const g = c.getContext('2d', { willReadFrequently: true });
      g.fillStyle = '#fff'; g.fillRect(0, 0, N, N); g.drawImage(im, 0, 0, N, N);
      const d = g.getImageData(0, 0, N, N), px = d.data, bg = new Uint8Array(N * N), stack = [];
      const push = (i) => { if (!bg[i] && Math.min(px[i * 4], px[i * 4 + 1], px[i * 4 + 2]) >= 205) { bg[i] = 1; stack.push(i); } };
      for (let k = 0; k < N; k++) { push(k); push((N - 1) * N + k); push(k * N); push(k * N + N - 1); }
      while (stack.length) { const i = stack.pop(), x = i % N; if (x > 0) push(i - 1); if (x < N - 1) push(i + 1); if (i >= N) push(i - N); if (i < N * (N - 1)) push(i + N); }
      let x0 = N, x1 = -1, y0 = N, y1 = -1, n = 0;
      for (let i = 0; i < N * N; i++) {
        if (bg[i]) { px[i * 4 + 3] = 0; continue; }
        n++; const x = i % N, y = (i / N) | 0;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
      if (n < N * N * .01) return reject(new Error('empty'));
      g.putImageData(d, 0, 0);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, pad = 6, sc = S / Math.max(w, h), T = S + 2 * pad;
      const item = document.createElement('canvas'); item.width = item.height = T;
      const ig = item.getContext('2d'); ig.imageSmoothingQuality = 'high';
      ig.drawImage(c, x0, y0, w, h, (T - w * sc) / 2, (T - h * sc) / 2, w * sc, h * sc);
      const white = document.createElement('canvas'); white.width = white.height = T;
      const wg = white.getContext('2d'); wg.drawImage(item, 0, 0); wg.globalCompositeOperation = 'source-in'; wg.fillStyle = '#fff'; wg.fillRect(0, 0, T, T);
      const out = document.createElement('canvas'); out.width = out.height = T;
      const og = out.getContext('2d');
      for (let a = 0; a < 16; a++) og.drawImage(white, Math.cos(a * Math.PI / 8) * 2.5, Math.sin(a * Math.PI / 8) * 2.5);
      og.drawImage(item, 0, 0);
      resolve({ png: out.toDataURL('image/png'), cover: (w * h) / (N * N) });
    };
    im.src = src;
  });
}

const SPARK = '<svg class="fi-sp" viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="currentColor" d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9z"/></svg>';

/* Markup of the picture block: a box that shows the picture (click or drop a photo on it), the AI button, and the options. */
export const imagePickerHtml = (L) => `<div class="fm-img"><span class="fm-lab">${L('Picture (optional)', 'Gambar (pilihan)')}</span>
<div class="fi-box" role="button" tabindex="0" aria-label="${L('Add a photo', 'Tambah foto')}"><input type="file" accept="image/*" hidden>
<span class="fi-empty">${SPARK}<b>${L('Drop a photo here', 'Letak foto di sini')}</b><small>${L('or let AI draw the item from its name', 'atau biar AI lukis item daripada namanya')}</small></span>
<img class="fi-pic" alt="" hidden><span class="fi-busy" hidden>${SPARK}<b></b></span></div>
<div class="fi-row"><button type="button" class="btn primary fi-gen" data-img="gen"></button><button type="button" class="btn" data-img="up">${L('Upload photo', 'Muat naik foto')}</button></div>
<div class="fi-grid"></div><p class="fi-note" role="status"></p><input type="hidden" id="fm-img"></div>`;

/* Wires the block above; the chosen sticker goes into its hidden #fm-img field. */
export function wireImagePicker(box, getName, L, current = '') {
  const $ = (s) => box.querySelector(s), grid = $('.fi-grid'), note = $('.fi-note'), field = $('#fm-img'), gen = $('[data-img="gen"]'),
    drop = $('.fi-box'), file = $('input[type=file]'), pic = $('.fi-pic'), empty = $('.fi-empty'), busyEl = $('.fi-busy');
  let opts = [], sel = -1, busy = false, tick = 0;
  const say = (t) => { note.textContent = t || ''; };
  const draw = () => {
    grid.innerHTML = opts.length > 1 ? opts.map((o, i) => `<button type="button" class="fi-opt${i === sel ? ' on' : ''}" data-i="${i}" style="animation-delay:${i * 90}ms" aria-pressed="${i === sel}" aria-label="${L('Picture', 'Gambar')} ${i + 1}"><img src="${o}" alt=""></button>`).join('') : '';
    field.value = sel >= 0 ? opts[sel] : '';
    const src = sel >= 0 ? opts[sel] : current; // nothing picked: the item's current picture, if it has one
    pic.hidden = !src || busy; if (src) { pic.src = src; pic.style.animation = 'none'; void pic.offsetWidth; pic.style.animation = ''; }
    empty.hidden = !!src || busy; busyEl.hidden = !busy;
    drop.classList.toggle('has', !!src && !busy); drop.classList.toggle('busy', busy);
    gen.innerHTML = SPARK + (opts.length ? L('Try again', 'Cuba lagi') : L('Generate with AI', 'Jana dengan AI'));
  };
  const show = (list) => { opts = list; sel = list.length ? 0 : -1; draw(); };
  const steps = [L('Reading the item name...', 'Membaca nama item...'), L('Sketching 3 stickers...', 'Melakar 3 pelekat...'), L('Cutting out the backgrounds...', 'Memotong latar belakang...')];
  const working = (on) => {
    busy = on; gen.disabled = on; clearInterval(tick);
    if (on) { let k = 0; busyEl.querySelector('b').textContent = steps[0]; tick = setInterval(() => { k = Math.min(k + 1, steps.length - 1); busyEl.querySelector('b').textContent = steps[k]; }, 3500); }
    draw();
  };
  grid.addEventListener('click', (e) => { const b = e.target.closest('.fi-opt'); if (!b) return; const i = +b.dataset.i; sel = sel === i ? -1 : i; draw(); });
  gen.addEventListener('click', async () => {
    if (busy) return;
    const name = getName().trim();
    if (!name) { say(L('Type the item name first.', 'Taip nama item dahulu.')); return; }
    say(''); working(true);
    const r = await generateOptions(name);
    let good = [];
    if (!r.error) {
      const made = (await Promise.all(r.images.map((s) => toSticker(s).catch(() => null)))).filter(Boolean);
      good = made.filter((m) => m.cover <= .6); // a picture filling the whole frame (branches, several items) makes a poor sticker
      if (!good.length) good = made;
    }
    working(false);
    if (r.error) say(r.error === 'forbidden' ? L('Only owners and admins can make pictures.', 'Hanya pemilik dan admin boleh jana gambar.')
      : r.error === 'unavailable' ? L('Picture maker is not available here. You can upload one.', 'Penjana gambar tiada di sini. Anda boleh muat naik.')
      : r.error === 'signin' ? L('Your session has expired. Sign in again, then try once more.', 'Sesi tamat. Log masuk semula, kemudian cuba lagi.')
      : r.error === 'limit' ? L('The free daily limit for pictures is used up. It resets at 8am. You can upload one meanwhile.', 'Had percuma harian untuk gambar dah habis. Ia set semula pukul 8 pagi. Anda boleh muat naik gambar.')
      : r.error === 'busy' ? L('The picture maker is busy. Try again in a moment, or upload one.', 'Penjana gambar sibuk. Cuba sekejap lagi, atau muat naik.')
      : L('Could not reach the picture maker. Check your connection and try again, or upload one.', 'Tidak dapat hubungi penjana gambar. Semak sambungan dan cuba lagi, atau muat naik.'));
    else if (!good.length) say(L('The pictures could not be used. Try again.', 'Gambar tidak dapat digunakan. Cuba lagi.'));
    else { show(good.map((m) => m.png)); say(good.length > 1 ? L('Tap the one you like. Tap it again to undo.', 'Tekan yang anda suka. Tekan lagi untuk batal.') : ''); }
  });
  const useFile = (f) => {
    if (!f || !/^image\//.test(f.type)) return;
    const rd = new FileReader();
    rd.onload = () => toSticker(rd.result).then((m) => { show([m.png]); say(''); }).catch(() => say(L('That picture could not be used.', 'Gambar itu tidak dapat digunakan.')));
    rd.readAsDataURL(f);
  };
  file.addEventListener('change', (e) => { useFile(e.target.files && e.target.files[0]); e.target.value = ''; });
  $('[data-img="up"]').addEventListener('click', () => file.click());
  drop.addEventListener('click', () => { if (!busy) file.click(); });
  drop.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && !busy) { e.preventDefault(); file.click(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); useFile(e.dataTransfer.files && e.dataTransfer.files[0]); });
  draw();
}
