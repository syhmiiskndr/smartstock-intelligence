/* Scene "watch" – Live Watch. The laptop with the webcam is the camera (video first, counts and alerts over it);
   a phone or any other screen is the viewer (shelf counts and status first, then the video).
   The camera, the detector and the link between screens are handled by the engine (startWatch, viewWatch, toggleDetect). */
import { logHtml, countsHtml, tilesHtml, lastHtml } from '../shelf';

export default function watchScene(api) {
  const { S, L, sh, esc, ic } = api;
  const btn = (icon, text) => `${ic(icon, 17)}<span>${text}</span>`;

  function watch() {
    const W = S.watch, cam = W.role === 'cam', on = cam ? !!W.stream : !!W.link, live = cam ? !!W.stream : !!W.remote, D = W.det;
    const over = cam && live && D.on
      ? `<span class="lw-stat" id="lw-stat"></span><div class="lw-banner" id="lw-banner"></div><div class="lw-counts" id="lw-counts">${countsHtml(D.shelf.steady, L)}</div>` : '';
    const view = live
      ? `<video id="lw-cam" autoplay playsinline muted></video>${cam && D.on ? '<canvas id="lw-det"></canvas>' : ''}`
      : `<div class="lw-off"><b>${cam ? L('Camera is off', 'Kamera ditutup') : on ? L('Waiting for the camera…', 'Menunggu kamera…') : L('Not connected', 'Tidak bersambung')}</b>
         <span>${cam ? L('Plug in the webcam and press Start camera.', 'Pasang webcam dan tekan Mula kamera.') : on ? L('Start the camera on the other device.', 'Hidupkan kamera pada peranti lain.') : L('Press Watch to see the camera of another device.', 'Tekan Tonton untuk lihat kamera peranti lain.')}</span></div>`;
    const box = `<div class="lw-view ${live ? 'on' : ''}">${view}${live ? `<span class="sc-chip"><i class="lw-dot"></i>${L('Live', 'Langsung')}</span>` : ''}${over}</div>`;
    const roles = `<div class="lw-seg" role="group" aria-label="${L('This device is', 'Peranti ini ialah')}">
      <button type="button" class="chip" aria-pressed="${cam}" data-lw-role="cam">${L('Camera', 'Kamera')}</button>
      <button type="button" class="chip" aria-pressed="${!cam}" data-lw-role="view">${L('Viewer', 'Penonton')}</button></div>`;
    const err = W.err || D.err ? `<p class="sc-warn" style="margin-top:10px">${esc(W.err || D.err)}</p>` : '';
    const title = sh(L('Live Watch', 'Pantau Langsung'), L('shelf camera', 'kamera rak'));

    if (!cam) { // phone: shelf first
      return `${title}<div class="lw lw-viewer">${roles}
        <div id="lw-tiles">${tilesHtml(W.rs, L)}</div>${box}
        <div id="lw-last">${lastHtml(W.rs, L)}</div>
        <div class="row" style="margin-top:12px"><button class="btn primary big" data-lw-${on ? 'off' : 'view'}="1">${on ? btn('x', L('Disconnect', 'Putus')) : btn('eye', L('Watch', 'Tonton'))}</button></div>${err}</div>`;
    }
    const devs = on && W.devs.length > 1
      ? `<div class="row cam-links">${W.devs.map((d) => `<button type="button" class="chip" aria-pressed="${d.id === W.id}" data-lw-dev="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div>` : '';
    const ctl = on
      ? `<button class="btn ${D.on ? '' : 'primary '}big" data-lw-det="1" aria-pressed="${D.on}" ${D.loading ? 'disabled' : ''}>${D.loading ? btn('clock', L('Loading model…', 'Memuat model…')) : D.on ? btn('stop', L('Stop detecting', 'Henti pengesanan')) : btn('eye', L('Detect fruit', 'Kesan buah'))}</button><button class="btn big" data-lw-off="1">${btn('x', L('Stop camera', 'Henti kamera'))}</button>`
      : `<button class="btn primary big" data-lw-on="1">${btn('play', L('Start camera', 'Mula kamera'))}</button>`;
    return `${title}<div class="lw lw-cam">${roles}${box}
      <div class="row" style="margin-top:12px">${ctl}</div>${devs}
      ${on ? `<details class="lw-act"><summary>${L('Activity', 'Aktiviti')}</summary><div id="lw-log">${logHtml(D, L)}</div></details>` : ''}
      ${err}
      <p class="demo-note">${L('Counts apples and oranges only, over the whole camera picture. Alerts show here and on the viewer while detection is running; no push notification yet.', 'Hanya epal dan oren dikira, pada seluruh gambar kamera. Amaran dipaparkan di sini dan pada penonton semasa pengesanan berjalan; belum ada push notification.')}</p></div>`;
  }

  return { watch };
}
