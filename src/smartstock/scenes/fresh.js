/* Scene "fresh" – one file per page. Receives the shared engine API and returns its render functions. */
import { shortReason } from '../freshText.js';
import { isMixed, fitFrame } from '../visionFlow.js';
export default function freshScene(api) {
  const { S, L, sayHint, sh, rm0, esc } = api;
  const SRC={model:['SmartStock Vision','SmartStock Vision'],claude:['Claude Vision (backup)','Claude Vision (sandaran)']};
  const MS_FRUIT={banana:'pisang',apple:'epal',orange:'oren'};

  // empty state: where to put the fruit (a tray zone with an apple and an orange, spaced apart)
  const fruitArt=()=>`<svg viewBox="0 0 220 96" class="fz-art" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">
    <path d="M52 30c-14-8-34 2-34 26 0 22 14 34 26 34 5 0 6-3 11-3s6 3 11 3c12 0 26-12 26-34 0-24-20-34-34-26-3 1-5 2-6 2s-3-1-6-2z"/><path d="M55 28c0-9 4-15 11-18"/><path d="M62 14c8-4 14-1 17 5-7 3-14 1-17-5z"/>
    <circle cx="160" cy="54" r="36"/><path d="M160 18c0 6 0 9 0 12M149 24c5 1 8 4 11 6 3-2 6-5 11-6"/><path d="M142 56h.1M160 70h.1M176 52h.1M150 42h.1M170 66h.1"/></svg>`;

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
   const stCol=r?(r.stage==='rotten'?'var(--bad)':r.stage==='semi'?'var(--warn)':'var(--ok)'):'';
   const off=r?(100-r.conf)*.3:0, pos=r?(r.stage==='rotten'?92-off:r.stage==='semi'?50:8+off).toFixed(1):0;
   const STK={apple:'FR-APL',orange:'FR-ORG',banana:'FR-BNN'};
   const pic=r&&r.fruit?`<span class="rid-pic">${STK[r.fruit]?`<img src="/stickers/${STK[r.fruit]}.png" alt="">`:`<i>${esc(fruitCap[0]||'?')}</i>`}</span>`:'';
   const w=r&&r.weight;
   const kg=w?(w.grams/1000).toFixed(2):'';
   const chip=r&&SRC[r.source]?`<span class="sc-chip">${L(...SRC[r.source])}</span>`:'';
   const modelNote=r&&r.model&&(r.model.stage!==r.stage||r.model.fruit!==r.fruit)?`<p class="meta" style="margin-top:10px">${L('our model said','model kami kata')} ${esc(r.model.fruit)} ${esc(stageTxt[r.model.stage]||'')} ${r.model.conf}%</p>`:'';
   const tiles=w?`<div class="est"><div class="est-w"><b>${w.grams} g</b><span>${w.low_g} ${L('to','hingga')} ${w.high_g} g</span></div>
     <div class="est-s" role="group" aria-label="${L('Pieces','Biji')}"><div class="est-p"><button type="button" data-pieces="-1" aria-label="${L('One piece less','Kurang satu biji')}" ${w.count<=1?'disabled':''}>−</button><b aria-live="polite">${w.count}</b><button type="button" data-pieces="1" aria-label="${L('One piece more','Tambah satu biji')}">+</button></div><small>${w.count===1?L('piece','biji'):L('pieces','biji')}</small></div></div>
     ${w.note?`<p class="sc-warn">${L('Looks like a bunch. Check the count.','Nampak seperti sikat. Semak bilangan.')}</p>`:''}
     <p class="est-n">${L('Photo estimate. Please confirm.','Anggaran dari gambar. Sila sahkan.')}</p>`:'';
   // mixed photo: one row per state, each with its own weight and action
   const fs=(r&&r.fruits)||[], mixed=isMixed(fs);
   const ST={fresh:[L('Fresh','Segar'),'var(--ok)'],rotten:[L('Spoiled','Rosak'),'var(--bad)'],check:[L('Check needed','Perlu semak'),'var(--warn)']};
   const name=f=>{const t=S.lang==='ms'?(MS_FRUIT[f]||f):f;return t?t[0].toUpperCase()+t.slice(1):'?'};
   let boxes='', shotPos='';
   if(fs.length>1&&F.shot&&!F.stream){
    const v=fitFrame(r.iw,r.ih,fs.map(f=>f.box)), fz=v.w*.038, th=fz*1.9;
    const pc=(o,room)=>room>0?(o/room*100).toFixed(2)+'%':'50%';
    if(v.cover)shotPos=` style="object-fit:cover;object-position:${pc(v.x,r.iw-v.w)} ${pc(v.y,r.ih-v.h)}"`;
    const clamp=(n,lo,hi)=>Math.min(Math.max(n,lo),hi);
    // labels alternate from left to right (bottom, top, bottom) so neighbours do not collide
    boxes=`<svg class="fz-box" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${[...fs].sort((a,b)=>a.box[0]+a.box[2]/2-b.box[0]-b.box[2]/2).map((f,i)=>{const [x,y,w,h]=f.box,[st,cl]=ST[f.state],t=`${name(f.fruit)}, ${st.toLowerCase()}`,tw=t.length*fz*.54+fz,cx=clamp(x+w/2,v.x+tw/2,v.x+v.w-tw/2),cy=clamp(i%2?y:y+h,v.y+th/2,v.y+v.h-th/2);return `<g style="--c:${cl}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${v.w*.035}"/><rect class="tag" x="${cx-tw/2}" y="${cy-th/2}" width="${tw}" height="${th}" rx="${th/2}"/><text x="${cx}" y="${cy+fz*.35}" font-size="${fz}">${t}</text></g>`}).join('')}</svg>`;
   }
   const groups={};
   fs.forEach(f=>{const g=groups[f.state+f.fruit]||(groups[f.state+f.fruit]={state:f.state,fruit:f.fruit,n:0,g:0,conf:100});g.n+=f.n;g.g+=f.g;g.conf=Math.min(g.conf,f.conf)});
   const order=['rotten','check','fresh'];
   const mix=mixed?`<div class="result sc-v rid mix">${chip}
    <h2 class="rid-name">${fs.reduce((a,f)=>a+f.n,0)} ${new Set(fs.map(f=>f.fruit)).size>1?L('fruit','buah'):esc(name(fs[0].fruit))+(S.lang==='ms'?'':'s')}</h2>
    <ul class="mx">${Object.values(groups).sort((a,b)=>order.indexOf(a.state)-order.indexOf(b.state)).map(g=>{const [t,cl]=ST[g.state],k=(g.g/1000).toFixed(2);return `<li style="--c:${cl}">${STK[g.fruit]?`<img src="/stickers/${STK[g.fruit]}.png" alt="">`:''}<div class="mx-t"><b>${g.n} ${esc(name(g.fruit))}${g.n>1&&S.lang!=='ms'?'s':''}, ${t.toLowerCase()}</b><span>${k} kg, ${g.conf}% ${L('sure','pasti')}</span></div>${g.state==='rotten'?`<button type="button" class="btn mx-a" data-waste-g="${g.fruit}">${L(`Waste ${k} kg`,`Sisa ${k} kg`)}</button>`:g.state==='fresh'?`<button type="button" class="btn primary mx-a" data-stock-g="${g.fruit}">${L(`Stock in ${k} kg`,`Stok masuk ${k} kg`)}</button>`:`<span class="mx-n">${L('Look, then scan it alone','Tengok, kemudian imbas sendiri')}</span>`}</li>`}).join('')}</ul></div>
    <p class="est-n">${L('Photo estimate. Please confirm.','Anggaran dari gambar. Sila sahkan.')}</p>`:'';
   const res=mixed?mix:r&&r.manual?manual:r&&r.none?none:r?`<div class="result sc-v rid" style="--c:${col};--s:${stCol}">${chip}
    <div class="rid-top">${pic}<div class="rid-id"><h2 class="rid-name">${esc(fruitCap||'?')}</h2><span class="rid-v">${chk?L('Check needed','Perlu semak'):lbl}</span></div>
     <div class="rid-cf" role="img" aria-label="${r.conf}% ${L('sure','pasti')}"><b>${r.conf}<small>%</small></b><span>${L('sure','pasti')}</span></div></div>
    <div class="rid-sc" aria-hidden="true"><div class="rid-bar"><i class="rid-pin${chk?' q':''}" style="left:${pos}%"></i></div><div class="rid-lb"><span>${stageTxt.fresh}</span><span>${stageTxt.semi}</span><span>${stageTxt.rotten}</span></div></div></div>
    ${r.needs?`<div class="ai-check">${esc(shortReason(r.reason,L))}</div>`:''}
    ${modelNote}${tiles}
    ${r.count>1&&!w?`<p class="meta">${L(`${r.count} fruit found. Showing the biggest.`,`${r.count} buah dijumpai. Memaparkan yang terbesar.`)}</p>`:''}
    ${w&&!r.bad?`<button class="btn primary sc-act" data-stockin="1">${L(`Stock in ${kg} kg`,`Stok masuk ${kg} kg`)}</button>`:''}
    ${r.bad&&!chk?(w?`<button class="btn primary sc-act" data-waste="1">${L(`Waste ${kg} kg`,`Sisa ${kg} kg`)}</button>`:`<button class="btn primary sc-act" data-tile="waste">${L('Log waste by hand','Rekod sisa secara manual')}</button>`):''}`:'';
   return `${sh(L('Fresh','Segar'),'')}
   <div class="fresh"><div><div class="finder ${F.scanning?'scanning':''} ${F.stream||F.shot?'live':'idle'}">${F.stream?'<video id="ss-cam" class="shot" autoplay playsinline muted></video>':F.shot?`<img class="shot" src="${F.shot}" alt=""${shotPos}>`:''}${boxes}<div class="vf-grid"></div><i class="br a"></i><i class="br b"></i><i class="br c"></i><i class="br d"></i>${F.stream||F.shot?'':`<div class="vf-art">${fruitArt()}</div>`}</div>
    <div class="fbar">${aiOn?`<button class="ico-btn" data-upload="1" aria-label="${L('Choose a photo','Pilih gambar')}" title="${L('Choose a photo','Pilih gambar')}" ${F.scanning?'disabled':''}><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 9"/></svg></button>`:'<span class="ico-btn ghost"></span>'}<button class="shutter" data-scan="1" aria-label="${F.stream?L('Take photo','Ambil gambar'):L('Scan fruit','Imbas buah')}" title="${F.stream?L('Take photo','Ambil gambar'):L('Scan fruit','Imbas buah')}" ${F.scanning?'disabled':''}></button>${F.stream?`<button class="ico-btn" data-cam-off="1" aria-label="${L('Cancel','Batal')}" title="${L('Cancel','Batal')}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`:(r||F.shot)&&!F.scanning?`<button class="ico-btn" data-clear="1" aria-label="${L('Clear','Kosongkan')}" title="${L('Clear','Kosongkan')}"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`:'<span class="ico-btn ghost"></span>'}</div></div>
    <div class="fside">${targetBar}${res}${r?'':`<div class="fdd"><div class="ok"><svg width="96" height="54" viewBox="0 0 96 54" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="22" cy="27" r="17"/><circle cx="74" cy="27" r="17"/></svg><b><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg>${L('Spread out','Berjauhan')}</b></div><div class="no"><svg width="96" height="54" viewBox="0 0 96 54" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="36" cy="30" r="18"/><circle cx="60" cy="30" r="18"/><circle cx="48" cy="20" r="18"/></svg><b><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>${L('Piled up','Bertindih')}</b></div></div><p class="meta fhint">${sayHint(L('Scan','Imbas'))}</p>`}<div class="fwh"><h2 class="h2">${L('Waste this week','Sisa minggu ini')}</h2><b class="fwt">${rm0(wt)}</b></div>
    <div class="fw">${S.waste.map(w=>{const d=Math.round(56+w.amt/mx*40);return `<figure class="fwi"><span class="fwc" style="width:${d}px;height:${d}px">${w.img?`<img src="${esc(w.img)}" alt="" loading="lazy">`:`<i>${esc((w.n||'?')[0])}</i>`}</span><figcaption><b>${esc(w.n)}</b>${rm0(w.amt)}</figcaption></figure>`}).join('')}</div></div></div>
   <p class="demo-note">${aiOn?L('AI freshness check. An indicator only. Piles and crowded trays are not reliable: spread the fruit out.','Semakan kesegaran AI. Indikator sahaja. Longgokan dan dulang padat tidak boleh dipercayai: susun buah berjauhan.'):L('Camera scan is coming: the AI service is not connected yet. Waste below is real data.','Imbasan kamera akan datang: perkhidmatan AI belum disambung. Sisa di bawah ialah data sebenar.')}</p>
   <p class="demo-note"><button type="button" class="chip" data-ai-set="1">${L('AI service address','Alamat servis AI')}</button></p>`;
  }

  return { fresh:freshScene };
}
