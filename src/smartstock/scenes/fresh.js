/* Scene "fresh" – one file per page. Receives the shared engine API and returns its render functions. */
export default function freshScene(api) {
  const { S, L, sayHint, sh, rm0, esc } = api;
  const SRC={model:['AI model','Model AI'],claude:['Backup AI (Claude)','AI sandaran (Claude)']};
  const MS_FRUIT={banana:'pisang',apple:'epal',orange:'oren'};

  function bananaSvg(bad){
   const f=bad?'#7A5A2B':'#F2C94C', s=bad?'#4C3516':'#B8901A';
   return `<svg viewBox="0 0 200 140" width="62%" aria-hidden="true"><path d="M22 60C40 112 118 126 180 52c-24 36-84 44-132-6z" fill="${f}" stroke="${s}" stroke-width="4" stroke-linejoin="round"/>${bad?'<circle cx="80" cy="92" r="6" fill="#3a2810"/><circle cx="116" cy="88" r="5" fill="#3a2810"/><circle cx="140" cy="74" r="4" fill="#3a2810"/>':''}<path d="M22 60l-8-10" stroke="${s}" stroke-width="6" stroke-linecap="round"/></svg>`;
  }

  function freshScene(){
   const aiOn=api.aiOn; // read at render time: the address can change while the app is open
   const F=S.fresh, r=F.res, c=2*Math.PI*30;
   const wt=S.waste.reduce((a,w)=>a+w.amt,0), mx=Math.max(1,...S.waste.map(w=>w.amt));
   const stageTxt={fresh:L('Fresh','Segar'),semi:L('Use soon','Guna segera'),rotten:L('Spoiled','Rosak')};
   const lbl=r?(stageTxt[r.stage]||(r.bad?L('Spoiled','Rosak'):L('Fresh','Segar'))):'';
   const chk=!!(r&&r.needs);
   const col=r?(chk?'var(--warn)':r.bad?'var(--bad)':r.stage==='semi'?'var(--warn)':'var(--ok)'):'';
   const fruitTxt=r&&r.fruit?(S.lang==='ms'?(MS_FRUIT[r.fruit]||r.fruit):r.fruit):'';
   const fruitCap=fruitTxt?fruitTxt[0].toUpperCase()+fruitTxt.slice(1):'';
   const none=r&&r.none?`<div class="result"><div><b style="color:var(--ink-2)">${L('No fruit detected','Tiada buah dikesan')}</b><span class="say">${L('Move closer, use good light, keep one to three fruit in the frame, then retake.','Dekatkan, guna cahaya yang baik, letak satu hingga tiga buah dalam bingkai, kemudian ambil semula.')}</span></div></div>`:'';
   const manual=r&&r.manual?`<div class="result"><div><b style="color:var(--warn)">${L('Please check it yourself','Sila semak sendiri')}</b><span class="say">${L('The AI could not check this photo right now. Look at the fruit and enter it by hand.','AI tidak dapat menyemak gambar ini sekarang. Lihat buah itu dan masukkan secara manual.')}</span></div></div>
    <div class="p-chips"><button class="btn primary" data-tile="receive">${L('Enter stock in by hand','Masukkan stok secara manual')}</button><button class="btn" data-tile="waste">${L('Log waste by hand','Rekod sisa secara manual')}</button></div>`:'';
   const T=F.target, tg=r&&r.target;
   const tgCol=tg?(tg.status==='ok'?'var(--ok)':tg.status.endsWith('far')?'var(--bad)':'var(--warn)'):'';
   const targetBar=T?`<div class="ai-check" style="border-color:var(--accent)"><b>${L('Recipe target','Sasaran resipi')}: ${Math.round(T.kg*1000)} g ${esc(T.fruit)}</b>${tg?`<span style="color:${tgCol};font-weight:600">${esc(api.targetMessage(tg,r.fruit||T.fruit,L))}</span>`:r&&!r.manual&&!r.none?L('No weight estimate for this photo: weigh it or count the pieces.','Tiada anggaran berat untuk gambar ini: timbang atau kira bilangan.'):L('Take a photo of what you have.','Ambil gambar apa yang ada.')} <button type="button" class="chip" data-target-off="1">${L('Clear target','Buang sasaran')}</button></div>`:'';
   const w=r&&r.weight;
   const kg=w?(w.grams/1000).toFixed(2):'';
   const chip=r&&SRC[r.source]?`<span class="sc-chip">${L(...SRC[r.source])}</span>`:'';
   const modelNote=r&&r.model&&(r.model.stage!==r.stage||r.model.fruit!==r.fruit)?`<p class="meta" style="margin-top:10px">${L('our model said','model kami kata')} ${esc(r.model.fruit)} ${esc(stageTxt[r.model.stage]||'')} ${r.model.conf}%</p>`:'';
   const tiles=w?`<div class="sc-tiles"><div class="sc-tile"><span class="sc-k">${L('Pieces','Biji')}</span><div class="sc-step"><button type="button" data-pieces="-1" aria-label="${L('One piece less','Kurang satu biji')}">−</button><b>${w.count}</b><button type="button" data-pieces="1" aria-label="${L('One piece more','Tambah satu biji')}">+</button></div></div>
     <div class="sc-tile"><span class="sc-k">${L('Weight','Berat')}</span><b class="sc-big">${w.grams} g</b><span class="sc-sub">${w.low_g} ${L('to','hingga')} ${w.high_g} g</span></div></div>
     ${w.note?`<p class="sc-warn">${L('Looks like a bunch. Check the count.','Nampak seperti sikat. Semak bilangan.')}</p>`:''}
     <p class="sc-sub" style="margin:10px 2px 0">${L('Photo estimate. Please confirm.','Anggaran dari gambar. Sila sahkan.')}</p>`:'';
   const res=r&&r.manual?manual:r&&r.none?none:r?`<div class="result sc-v">${chip}<svg width="76" height="76" viewBox="0 0 76 76" style="transform:rotate(-90deg)"><circle cx="38" cy="38" r="30" fill="none" stroke="var(--surface-2)" stroke-width="8"/><circle cx="38" cy="38" r="30" fill="none" stroke="${col}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${(r.conf/100*c).toFixed(1)} ${c.toFixed(1)}"/></svg><div><b style="color:${col}">${chk?L('Check needed','Perlu semak'):lbl}</b><span class="say">${chk?`${L('Model guess','Tekaan model')}: ${esc(fruitCap)} ${lbl.toLowerCase()}, ${L('confidence','keyakinan')} ${r.conf}%`:`${esc(fruitCap)} · ${L('confidence','keyakinan')} ${r.conf}%`}</span><span class="say">${L('An indicator only, not a food-safety certification.','Indikator sahaja, bukan pengesahan keselamatan makanan.')}</span></div></div>
    ${r.needs?`<div class="ai-check"><b>${L('Please check this one','Sila semak yang ini')}</b>${esc(r.reason)}</div>`:''}
    ${modelNote}${tiles}
    ${r.count>1&&!w?`<p class="meta">${L(`${r.count} fruit found. Showing the biggest.`,`${r.count} buah dijumpai. Memaparkan yang terbesar.`)}</p>`:''}
    ${w&&!r.bad?`<button class="btn primary sc-act" data-stockin="1">${L(`Stock in ${kg} kg`,`Stok masuk ${kg} kg`)}</button>`:''}
    ${r.bad&&!chk?(w?`<button class="btn primary sc-act" data-waste="1">${L(`Waste ${kg} kg`,`Sisa ${kg} kg`)}</button>`:`<button class="btn primary sc-act" data-tile="waste">${L('Log waste by hand','Rekod sisa secara manual')}</button>`):''}`:`<p class="meta" style="margin-top:14px">${L('Lay the fruit apart so none overlap, then scan.','Susun buah berjauhan, jangan bertindih, kemudian imbas.')}${sayHint(L('Scan','Imbas'))}</p>`;
   return `${sh(L('Fresh','Segar'),L(`waste this week ${rm0(wt)}`,`sisa minggu ini ${rm0(wt)}`))}
   <div class="fresh"><div><div class="finder ${F.scanning?'scanning':''}"><i class="fc f1"></i><i class="fc f2"></i><i class="fc f3"></i><i class="fc f4"></i>${F.stream?'<video id="ss-cam" class="shot" autoplay playsinline muted></video>':F.shot?`<img class="shot" src="${F.shot}" alt="">`:bananaSvg(r&&r.bad)}</div>
    <div class="row"><button class="btn primary big" data-scan="1" aria-label="${L('Scan','Imbas')}" ${F.scanning?'disabled':''}>${F.scanning?L('Scanning…','Mengimbas…'):L('Scan','Imbas')}</button></div>${aiOn?`<div class="row cam-links">${F.stream?`<button class="btn" data-cam-off="1">${L('Cancel','Batal')}</button>`:(r||F.shot)&&!F.scanning?`<button class="btn primary" data-retake="1">${L('Retake','Ambil semula')}</button><button class="btn" data-clear="1">${L('Clear','Kosongkan')}</button>`:''}<button class="btn" data-upload="1" ${F.scanning?'disabled':''}>${L('Choose a photo instead','Pilih gambar sebaliknya')}</button></div>`:''}</div>
    <div>${targetBar}${res}<h2 class="h2" style="margin-top:${r?22:6}px">${L('Waste by cost (RM)','Sisa ikut kos (RM)')}</h2>
    <div class="bubbles">${S.waste.map(w=>{const d=46+w.amt/mx*54;return `<span class="bub" style="width:${d}px;height:${d}px">${esc(w.n)}<br>${Math.round(w.amt)}</span>`}).join('')}</div></div></div>
   <p class="demo-note">${aiOn?L('AI freshness check. An indicator only. Piles and crowded trays are not reliable: spread the fruit out.','Semakan kesegaran AI. Indikator sahaja. Longgokan dan dulang padat tidak boleh dipercayai: susun buah berjauhan.'):L('Camera scan is coming: the AI service is not connected yet. Waste below is real data.','Imbasan kamera akan datang: perkhidmatan AI belum disambung. Sisa di bawah ialah data sebenar.')}</p>
   <p class="demo-note"><button type="button" class="chip" data-ai-set="1">${L('AI service address','Alamat servis AI')}</button></p>`;
  }

  return { fresh:freshScene };
}
