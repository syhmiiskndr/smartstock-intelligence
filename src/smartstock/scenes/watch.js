/* Scene "watch" – Live Watch. One camera card per camera. For now the only source is a webcam and nothing is detected yet:
   the detector, shelf zone and the two alerts are the next steps. The camera itself is opened by the engine (startWatch). */
export default function watchScene(api) {
  const { S, L, sh, esc } = api;

  function watch() {
    const W = S.watch, on = !!W.stream;
    const view = on
      ? '<video id="lw-cam" autoplay playsinline muted></video>'
      : `<div class="lw-off"><b>${L('Camera is off', 'Kamera ditutup')}</b><span>${L('Plug in the webcam and press Start.', 'Pasang webcam dan tekan Mula.')}</span></div>`;
    const devs = on && W.devs.length > 1
      ? `<div class="row cam-links">${W.devs.map((d) => `<button type="button" class="chip ${d.id === W.id ? 'on' : ''}" data-lw-dev="${esc(d.id)}">${esc(d.name)}</button>`).join('')}</div>` : '';
    const card = (t, d) => `<div class="sc-tile"><span class="sc-k">${t}</span><span class="sc-sub">${d}</span></div>`;
    return `${sh(L('Live Watch', 'Pantau Langsung'), L('shelf camera', 'kamera rak'))}
    <div class="lw"><div>
      <div class="lw-view ${on ? 'on' : ''}">${view}${on ? `<span class="sc-chip">${L('Live', 'Langsung')}</span>` : ''}</div>
      <div class="row" style="margin-top:12px"><button class="btn primary big" data-lw-${on ? 'off' : 'on'}="1">${on ? L('Stop', 'Henti') : L('Start', 'Mula')}</button></div>
      ${devs}${W.err ? `<p class="sc-warn" style="margin-top:10px">${esc(W.err)}</p>` : ''}
    </div><div>
      <h2 class="h2" style="margin-top:0">${L('Alerts', 'Amaran')}</h2>
      <div class="sc-tiles" style="grid-template-columns:1fr">
        ${card(L('Out of stock', 'Stok habis'), L('Tells you when the shelf is empty.', 'Beritahu bila rak kosong.'))}
        ${card(L('Someone took stock', 'Ada orang ambil stok'), L('Tells you when 1 or 2 items leave the shelf.', 'Beritahu bila 1 atau 2 item keluar dari rak.'))}
      </div>
      <p class="demo-note">${L('Not switched on yet: the camera only shows the picture. The detector and the alerts come next.', 'Belum aktif: kamera hanya tunjuk gambar. Pengesan dan amaran menyusul.')}</p>
    </div></div>`;
  }

  return { watch };
}
