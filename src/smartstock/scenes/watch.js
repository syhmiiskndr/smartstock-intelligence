/* Scene "watch" – Live Watch. The laptop with the webcam is the camera; a phone or any other screen can watch it.
   Nothing is detected yet: the detector, shelf zone and the two alerts are the next steps.
   The camera and the link between screens are handled by the engine (startWatch, viewWatch). */
import { logHtml } from '../shelf';

export default function watchScene(api) {
  const { S, L, sh, esc } = api;

  function watch() {
    const W = S.watch, cam = W.role === 'cam', on = cam ? !!W.stream : !!W.link, live = cam ? !!W.stream : !!W.remote;
    const view = live
      ? `<video id="lw-cam" autoplay playsinline muted></video>${cam && W.det.on ? '<canvas id="lw-det"></canvas>' : ''}`
      : `<div class="lw-off"><b>${cam ? L('Camera is off', 'Kamera ditutup') : on ? L('Waiting for the camera…', 'Menunggu kamera…') : L('Not connected', 'Tidak bersambung')}</b>
         <span>${cam ? L('Plug in the webcam and press Start.', 'Pasang webcam dan tekan Mula.') : on ? L('Start the camera on the other device.', 'Hidupkan kamera pada peranti lain.') : L('Press Watch to see the camera of another device.', 'Tekan Tonton untuk lihat kamera peranti lain.')}</span></div>`;
    const roles = `<div class="row cam-links" style="margin-top:0;margin-bottom:12px">
      <button type="button" class="chip" aria-pressed="${cam}" data-lw-role="cam">${L('This device is the camera', 'Peranti ini ialah kamera')}</button>
      <button type="button" class="chip" aria-pressed="${!cam}" data-lw-role="view">${L('Watch another camera', 'Tonton kamera lain')}</button></div>`;
    const devs = cam && on && W.devs.length > 1
      ? `<div class="row cam-links">${W.devs.map((d) => `<button type="button" class="chip" aria-pressed="${d.id === W.id}" data-lw-dev="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div>` : '';
    const btn = cam ? `data-lw-${on ? 'off' : 'on'}="1"` : on ? 'data-lw-off="1"' : 'data-lw-view="1"';
    const label = cam ? (on ? L('Stop', 'Henti') : L('Start', 'Mula')) : (on ? L('Disconnect', 'Putus') : L('Watch', 'Tonton'));
    const det = cam && on ? `<button class="btn big" data-lw-det="1" ${W.det.loading ? 'disabled' : ''}>${W.det.loading ? L('Loading model…', 'Memuat model…') : W.det.on ? L('Stop detecting', 'Henti pengesanan') : L('Detect objects', 'Kesan objek')}</button>` : '';
    const pick = cam && on ? `<div class="row cam-links" style="margin-top:12px"><span class="demo-note" style="margin:0">${L('Model', 'Model')}</span>${[['coco', L('General', 'Umum')], ['fruit', L('Fruit', 'Buah')]].map(([k, t]) => `<button type="button" class="chip" aria-pressed="${W.det.model === k}" data-lw-model="${k}" ${W.det.loading ? 'disabled' : ''}>${t}</button>`).join('')}</div>` : '';
    const card = (t, d) => `<div class="sc-tile"><span class="sc-k">${t}</span><span class="sc-sub">${d}</span></div>`;
    return `${sh(L('Live Watch', 'Pantau Langsung'), L('shelf camera', 'kamera rak'))}
    <div class="lw"><div>
      ${roles}
      <div class="lw-view ${live ? 'on' : ''}">${view}${live ? `<span class="sc-chip"><i class="lw-dot"></i>${L('Live', 'Langsung')}</span>` : ''}</div>
      ${pick}
      <div class="row" style="margin-top:12px"><button class="btn primary big" ${btn}>${label}</button>${det}</div>
      ${cam && W.det.on ? '<p class="demo-note" id="lw-stat" style="margin:10px 2px 0"></p><div class="row cam-links" id="lw-counts"></div><div id="lw-log">' + logHtml(W.det, L, esc) + '</div>' : ''}
      ${devs}${W.err || W.det.err ? `<p class="sc-warn" style="margin-top:10px">${esc(W.err || W.det.err)}</p>` : ''}
    </div><div>
      <h2 class="h2" style="margin-top:0">${L('Alerts', 'Amaran')}</h2>
      <div class="sc-tiles" style="grid-template-columns:1fr">
        ${card(L('Out of stock', 'Stok habis'), L('Tells you when the shelf is empty.', 'Beritahu bila rak kosong.'))}
        ${card(L('Someone took stock', 'Ada orang ambil stok'), L('Tells you when 1 or 2 items leave the shelf.', 'Beritahu bila 1 atau 2 item keluar dari rak.'))}
      </div>
      <p class="demo-note">${L('Alerts show here while detection is running (no push to the phone yet). Only apples and oranges are counted, over the whole camera picture. Detect objects shows what the camera sees. General knows 80 everyday objects; Fruit is our own model for apple, banana, grape, orange, pineapple and watermelon, not measured on our webcam yet.', 'Amaran dipaparkan di sini semasa pengesanan berjalan (belum ada push ke telefon). Hanya epal dan oren dikira, pada seluruh gambar kamera. Kesan objek menunjukkan apa yang kamera nampak. Umum kenal 80 objek biasa; Buah ialah model kita sendiri untuk epal, pisang, anggur, oren, nanas dan tembikai, belum diukur pada webcam kita.')}</p>
    </div></div>`;
  }

  return { watch };
}
