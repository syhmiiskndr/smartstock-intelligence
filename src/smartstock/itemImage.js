/* Item pictures. The owner asks our Worker (/api/item-image) for a few AI pictures, picks one, and it is turned into a small
   sticker here in the browser (white background removed, white outline added). Uploaded photos get the same treatment.
   Stickers are kept on this device (localStorage) until the database has a place for them. */
import { accessToken } from './data.js';

const KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const LS = 'ss-img-';
export const getSticker = (id) => { try { return localStorage.getItem(LS + id) || ''; } catch { return ''; } };
export const saveSticker = (id, png) => { try { localStorage.setItem(LS + id, png); } catch { /* storage full or private mode: the default fruit is used */ } };

/** Resolves { images: [data URL, ...] } or { error: 'forbidden' | 'unavailable' | 'failed' }. Never throws. */
export async function generateOptions(name) {
  const token = await accessToken();
  if (!token) return { error: 'unavailable' };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 60000);
  try {
    const r = await fetch('/api/item-image', { method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token, apikey: KEY }, body: JSON.stringify({ name }) });
    if (r.status === 403) return { error: 'forbidden' };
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

/* The picture part of the Add-an-item form. box = the .fm-img element; the chosen sticker goes into its hidden #fm-img field. */
export function wireImagePicker(box, getName, L) {
  const $ = (s) => box.querySelector(s), grid = $('.fi-grid'), note = $('.fi-note'), field = $('#fm-img'), gen = $('[data-img="gen"]');
  let opts = [], sel = -1, busy = false;
  const say = (t) => { note.textContent = t || ''; };
  const draw = () => {
    grid.innerHTML = opts.map((o, i) => `<button type="button" class="fi-opt${i === sel ? ' on' : ''}" data-i="${i}" aria-pressed="${i === sel}" aria-label="${L('Picture', 'Gambar')} ${i + 1}"><img src="${o}" alt=""></button>`).join('');
    field.value = sel >= 0 ? opts[sel] : '';
    gen.textContent = opts.length ? L('Try again', 'Cuba lagi') : L('Generate with AI', 'Jana dengan AI');
  };
  const show = (list) => { opts = list; sel = list.length ? 0 : -1; draw(); };
  draw(); // sets the button label
  grid.addEventListener('click', (e) => { const b = e.target.closest('.fi-opt'); if (!b) return; const i = +b.dataset.i; sel = sel === i ? -1 : i; draw(); });
  gen.addEventListener('click', async () => {
    if (busy) return;
    const name = getName().trim();
    if (!name) { say(L('Type the item name first.', 'Taip nama item dahulu.')); return; }
    busy = true; gen.disabled = true; say(L('Making pictures, about 10 seconds...', 'Menjana gambar, lebih kurang 10 saat...'));
    const r = await generateOptions(name);
    if (r.error) {
      say(r.error === 'forbidden' ? L('Only owners and admins can make pictures.', 'Hanya pemilik dan admin boleh jana gambar.')
        : r.error === 'unavailable' ? L('Picture maker is not available here. You can upload one.', 'Penjana gambar tiada di sini. Anda boleh muat naik.')
        : L('Could not make pictures now (the free daily limit may be used up). Try later or upload one.', 'Tidak dapat jana gambar sekarang (had percuma harian mungkin habis). Cuba lagi nanti atau muat naik.'));
    } else {
      const made = (await Promise.all(r.images.map((s) => toSticker(s).catch(() => null)))).filter(Boolean);
      const good = made.filter((m) => m.cover <= .6); // a picture filling the whole frame (branches, several items) makes a poor sticker
      show((good.length ? good : made).map((m) => m.png));
      say(made.length ? L('Tap the one you like. Tap again to use the default fruit.', 'Tekan yang anda suka. Tekan lagi untuk guna buah asal.') : L('The pictures could not be used. Try again.', 'Gambar tidak dapat digunakan. Cuba lagi.'));
    }
    busy = false; gen.disabled = false;
  });
  $('input[type=file]').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0]; e.target.value = '';
    if (!f || !/^image\//.test(f.type)) return;
    const rd = new FileReader();
    rd.onload = () => toSticker(rd.result).then((m) => { show([m.png]); say(''); }).catch(() => say(L('That picture could not be used.', 'Gambar itu tidak dapat digunakan.')));
    rd.readAsDataURL(f);
  });
}
