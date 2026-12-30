/* Scene "watch" – Live Watch. The laptop with the webcam is the camera (video first, counts and alerts over it);
   a phone or any other screen is the viewer (shelf counts and status first, then the video).
   The camera, the detector and the link between screens are handled by the engine (startWatch, viewWatch, toggleDetect). */
import { logHtml, countsHtml, tilesHtml, lastHtml, sweetHtml, viewSweetHtml } from '../shelf';

export default function watchScene(api) {
  const { S, L, sh, esc, ic } = api;
  const btn = (icon, text) => `${ic(icon, 17)}<span>${text}</span>`;

  // standby screen: a CCTV "no signal" card that takes turns with a short preview of what Live Watch does
  const fruit = (id, x, y) => `<image href="/stickers/${id}.png" x="${x}" y="${y}" width="120" height="120"/>`;
  const tag = (x, w, cls, text) => `<g class="lw-pv-t ${cls}"><rect x="${x - w / 2}" y="282" width="${w}" height="38" rx="19"/><text x="${x}" y="308">${text}</text></g>`;
  const box = (x, cls) => `<rect class="lw-pv-b ${cls}" x="${x - 70}" y="146" width="140" height="124" rx="16"/>`;
  function standby(line) {
    return `<div class="lw-off">
      <svg class="lw-pv" viewBox="0 0 640 360" aria-hidden="true">
        <rect x="40" y="268" width="560" height="8" rx="4" fill="#2C3A63"/>
        ${fruit('FR-ORG', 70, 150)}${box(130, '')}${tag(130, 196, '', L('Orange, fresh', 'Oren, segar'))}
        ${fruit('FR-APL', 260, 150)}${box(320, 'd2')}${tag(320, 172, 'd2', L('Apple, fresh', 'Epal, segar'))}
        <g class="lw-pv-take">${fruit('FR-ORG', 450, 150)}${box(510, 'd3 bad')}${tag(510, 216, 'd3 bad', L('Orange, spoiled', 'Oren, rosak'))}</g>
        <g class="lw-pv-pill"><rect x="180" y="78" width="280" height="44" rx="22"/><text x="320" y="108">${L('Someone took 1 orange', 'Ada orang ambil 1 oren')}</text></g>
        <text class="lw-pv-h" x="320" y="42">${L('Preview', 'Pratonton')}</text>
      </svg>
      <div class="lw-ns"><i></i><b>${L('No signal', 'Tiada isyarat')}</b></div>
      <span class="lw-cam-id">CAM 01</span><span class="lw-off-line">${esc(line)}</span></div>`;
  }

  function watch() {
    const W = S.watch, cam = W.role === 'cam', on = cam ? !!W.stream : !!W.link, live = cam ? !!W.stream : !!W.remote, D = W.det;
    const over = cam && live && D.on
      ? `<span class="lw-stat" id="lw-stat"></span><div class="lw-banner" id="lw-banner"></div><div class="lw-counts" id="lw-counts">${countsHtml(D.shelf.steady, L, D.rot.steady)}</div><div class="lw-pend" id="lw-pend"></div>` : '';
    const view = live
      ? `<video id="lw-cam" autoplay playsinline muted></video>${cam && D.on ? '<canvas id="lw-det"></canvas>' : ''}`
      : standby(cam ? L('Camera is off. Press Start camera.', 'Kamera ditutup. Tekan Mula kamera.') : on ? L('Waiting for the camera…', 'Menunggu kamera…') : L('Press Watch to connect.', 'Tekan Tonton untuk sambung.'));
    const box = `<div class="lw-view ${live ? 'on' : ''}">${view}${live ? `<span class="sc-chip"><i class="lw-dot"></i>${L('Live', 'Langsung')}</span>` : ''}${over}</div>`;
    const roles = `<div class="lw-seg" role="group" aria-label="${L('This device is', 'Peranti ini ialah')}">
      <button type="button" class="chip" aria-pressed="${cam}" data-lw-role="cam">${L('Camera', 'Kamera')}</button>
      <button type="button" class="chip" aria-pressed="${!cam}" data-lw-role="view">${L('Viewer', 'Penonton')}</button></div>`;
    const err = W.err || D.err ? `<p class="sc-warn">${esc(W.err || D.err)}</p>` : '';
    const title = sh(L('Live Watch', 'Pantau Langsung'), L('shelf camera', 'kamera rak'));

    if (!cam) { // phone: shelf first
      return `${title}<div class="lw lw-viewer">${roles}
        <div id="lw-tiles">${tilesHtml(W.rs, L)}</div>${box}<div id="lw-sweet">${viewSweetHtml(W.rs, L)}</div>
        <div id="lw-last">${lastHtml(W.rs, L)}</div>
        <div class="row lw-ctl"><button class="btn primary big" data-lw-${on ? 'off' : 'view'}="1">${on ? btn('x', L('Disconnect', 'Putus')) : btn('eye', L('Watch', 'Tonton'))}</button></div>${err}</div>`;
    }
    const devs = on && W.devs.length > 1
      ? `<div class="row cam-links">${W.devs.map((d) => `<button type="button" class="chip" aria-pressed="${d.id === W.id}" data-lw-dev="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div>` : '';
    const ctl = on
      ? `<button class="btn ${D.on ? '' : 'primary '}big" data-lw-det="1" aria-pressed="${D.on}" ${D.loading ? 'disabled' : ''}>${D.loading ? btn('clock', L('Loading model…', 'Memuat model…')) : D.on ? btn('stop', L('Stop detecting', 'Henti pengesanan')) : btn('eye', L('Detect fruit', 'Kesan buah'))}</button><button class="btn big" data-lw-off="1">${btn('x', L('Stop camera', 'Henti kamera'))}</button>`
      : `<button class="btn primary big" data-lw-on="1">${btn('play', L('Start camera', 'Mula kamera'))}</button>`;
    return `${title}<div class="lw lw-cam">${roles}<div class="lw-stage">${box}<div id="lw-sweet">${sweetHtml(D.cards, L)}</div></div>
      <div class="row lw-ctl">${ctl}</div>${devs}
      ${on ? `<details class="lw-act"><summary>${L('Activity', 'Aktiviti')}</summary><div id="lw-log">${logHtml(D, L)}</div></details>` : ''}
      ${err}
      <p class="demo-note">${L('Counts apples and oranges only, over the whole camera picture. Alerts show here and on the viewer while detection is running; the owner and admin also get a phone notification when fruit is taken.', 'Hanya epal dan oren dikira, pada seluruh gambar kamera. Amaran dipaparkan di sini dan pada penonton semasa pengesanan berjalan; pemilik dan admin juga dapat notifikasi telefon bila buah diambil.')}</p></div>`;
  }

  return { watch };
}
