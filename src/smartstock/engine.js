/* SmartStock Intelligence – voice-first engine (Apple-style prototype)
 * Shared by every /voice/* page. Scenes live in ./scenes/*.js (one file per page).
 * mountVoiceApp() builds the UI once; pages call show(scene) to switch. */
import './voice.css';
import './skin.css';
import MARKUP from './markup.js';
import * as DB from './data.js';
import * as Push from './push.js';
import { toItemUnit, receiveLine } from './stockRules.js';
import { understand, transcribe } from './llmClient.js';
import { startRecording, recorderSupported } from './recorder.js';
import { buildPiles } from './stockPile.js';
import { special } from './voiceIntent.js';
import { action } from './voiceActions.js';
import { newerBuild } from './liveSync.js';
import { HELP } from './voiceHelp.js';
import { wireImagePicker, imagePickerHtml } from './itemImage.js';
import { aiConfigured, aiBase, setAiBase, testAi, validAiUrl } from './aiClient.js';
import { smartScan, targetCheck, targetMessage, scaleWeight, shopWeights, isMixed } from './visionFlow.js';

const sceneModules = import.meta.glob('./scenes/*.js', { eager: true });
import { openCamera, listCameras, keepAwake, cameraError } from './liveWatch';
import { cameraSide, viewerSide } from './watchLink';
import { createDetector, startLoop, countBy, FRUIT } from './detector';
import { dayKey, fromKey, loadFrom, range } from './auditRange';
import { makeShelf, makePending, pendHtml, logHtml, countsHtml, bannerHtml, alertNow, tilesHtml, lastHtml, sweetHtml, sweetFruits, viewSweetHtml, weigh, midArea, grams, takenGrams, centres, SHELF } from './shelf';
import { createJudge } from './watchFresh.js';
const store = (globalThis.__smartstockVoice ||= {}); // keeps data and state while you move between pages

export function mountVoiceApp(host, opts = {}) {
  if (!document.getElementById('ss-font')) {
    const l = document.createElement('link');
    l.id = 'ss-font'; l.rel = 'stylesheet';
    l.href = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
    document.head.appendChild(l);
  }
  const root = document.createElement('div');
  root.id = 'ss-root';
  root.dataset.theme = 'dark'; // the brand palette is navy; the light tokens in skin.css stay for later
  root.innerHTML = MARKUP;
  host.appendChild(root);
  const offs = [];
  const track = (t, e, f, o) => { t.addEventListener(e, f, o); offs.push(() => t.removeEventListener(e, f, o)); };

  const $=(s,el=root)=>el.querySelector(s);
  const $$=(s,el=root)=>[...el.querySelectorAll(s)];
  const esc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const r2=n=>Math.round(n*100)/100;
  const fq=n=>{n=r2(n);return Number.isInteger(n)?String(n):n.toFixed(1)};
  const fqx=n=>String(r2(n)); // the amount a worker is about to confirm: 0.48 stays 0.48 (fq would show 0.5)
  const rm=n=>'RM '+n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2});
  const rm0=n=>'RM '+Math.round(n).toLocaleString('en-US');
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));

  const IC={
   home:'M3 11l9-8 9 8M5 10v10h14V10',
   box:'M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8',
   coin:'M12 3v18M16.500 7H10a3 3 0 000 6h4a3 3 0 010 6H7.500',
   eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6',
   leaf:'M5 19C5 10 11 4 20 4c0 9-6 15-15 15zM5 19l8-8',
   check:'M20 6L9 17l-5-5',
   users:'M16 20v-2a4 4 0 00-4-4H7a4 4 0 00-4 4v2M9.500 10a3.500 3.500 0 100-7 3.500 3.500 0 000 7M21 20v-2a4 4 0 00-3-3.900M16 3.100a3.500 3.500 0 010 6.800',
   grid:'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
   kbd:'M3 6h18v12H3zM7 10h.01M11 10h.01M15 10h.01M7 14h10',
   mic:'M12 3a3 3 0 013 3v6a3 3 0 01-6 0V6a3 3 0 013-3zM5 11a7 7 0 0014 0M12 18v3',
   bell:'M6 8a6 6 0 1112 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4',
   sliders:'M4 6h8M16 6h4M4 12h2M10 12h10M4 18h12M12 4v4M8 10v4M16 16v4',
   out:'M9 21H5V3h4M16 17l5-5-5-5M21 12H9',
   clock:'M12 7v5l3 2M21 12a9 9 0 11-3-6.700L21 8M21 3v5h-5',
   x:'M6 6l12 12M18 6L6 18',
   play:'M7 4l13 8-13 8z',
   stop:'M6 6h12v12H6z',
   spk:'M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 010 6',
   send:'M4 12l16-8-6 16-3-7z',
   down:'M12 4v13M6 12l6 6 6-6',
   up:'M12 20V7M6 12l6-6 6 6',
   alert:'M12 4l10 17H2zM12 10v5M12 18h.01',
   clockw:'M12 6v6l4 2M12 21a9 9 0 100-18 9 9 0 000 18z',
   trash:'M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3',
   trend:'M3 17l6-6 4 4 8-8M15 7h6v6',
   back:'M15 5l-7 7 7 7',
   edit:'M11 5H5v14h14v-6M17.5 3.5a2.1 2.1 0 013 3L12 15l-4 1 1-4z',
   camera:'M4 8h3l2-3h6l2 3h3v11H4zM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z'
  };
  const ic=(n,s=20)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${IC[n]}"/></svg>`;

  /* ---- data: everything comes from Supabase (see data.js). Nothing is hardcoded here. ---- */
  const P=store.P||(store.P=[]);
  const prod=id=>P.find(p=>p.id===id);
  const L=(en,ms)=>S.lang==='ms'?ms:en;
  const pn=p=>L(p.en,p.name);
  const U=u=>u==='biji'?L('pcs','biji'):u;
  const uw=u=>S.lang==='ms'?{kg:'kilo',g:'gram',L:'liter',biji:'biji'}[u]:{kg:'kg',g:'grams',L:'litres',biji:'pieces'}[u];
  const IOS=/iPad|iPhone|iPod/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const S=store.S||(store.S=(()=>{
  const S={
   role:'staff',scene:'home',filter:'all',lang:'en',draft:null,pulse:null,micBlocked:false,speakNext:false,voiceOut:(()=>{let v=null;try{v=localStorage.getItem('ss-voice-out')}catch(e){}return v?v==='on':!IOS})(),
   use:{},series:[],requests:[],waste:[],tasks:[],moves:[],
   audit:[],fresh:{res:null,scanning:false,n:0},watch:{stream:null,devs:[],id:'',err:'',wake:null,remote:null,link:null,det:{on:false,loading:false,err:'',stop:null,d:null,model:/[?&]model=general\b/.test(location.search)?'coco':'fruit',shelf:makeShelf(),rot:makeShelf(),chk:makeShelf(),ref:{},seen:{},cards:[],log:[],pend:makePending(),pt:null},rs:null,tick:null,sent:{j:'',t:0},role:typeof matchMedia!=='undefined'&&matchMedia('(pointer:coarse)').matches?'view':'cam'},rid:1
  };
  S.notes=[];S.range=7;S.orders=[];S.user=null;S.drawer=null;S.live=false;S.me=null;S.team=null;S.vendors=null;S.expired=null;
  S.rules={lowAlert:true,expAlert:true,anomaly:true,confirm:true,limit:15,adminFinance:false,autonomy:'draft',autoLimit:100,autoCap:500,expDays:3};
  return S})());
  if(!S.an)S.an={metric:'cost',range:30,cmp:true,fc:true,cat:null};
  if(!S.pl)S.pl={sel:null,day:0,used:{},filter:null,playing:false,shown:0,toast:''};
  /* clear everything that belongs to the signed-in company (used on sign-out) */
  function clearData(){S.photos=null;S.records=[];S.viewId=null;S.pfTab='act';
   P.length=0;Object.assign(S,{daily:null,use:{},series:[],requests:[],waste:[],tasks:[],moves:[],orders:[],live:false,me:null,team:null,vendors:null,expired:null,authMode:null});
   S.notes=[];Object.assign(S.rules,{adminFinance:false,limit:15,autonomy:'draft',autoLimit:100,autoCap:500,expDays:3,lowAlert:true,expAlert:true,anomaly:true,confirm:true});S.auditV=null;S.pl.sel=null;S.pl.used={};
  }
  function alertNote(a){
   const p=prod(a.pid);if(!p)return null;const n=pn(p),t=new Date(a.t);
   const m={low_stock:['warn',L('Low stock: '+n,'Stok rendah: '+n),L(`${fq(p.qty)} ${U(p.unit)} left.`,`Baki ${fq(p.qty)} ${U(p.unit)}.`)],
    out_of_stock:['bad',L('Out of stock: '+n,'Stok habis: '+n),L('Order or receive stock.','Buat order atau terima stok.')],
    expiring_soon:['warn',L('Expiring soon: '+n,'Hampir luput: '+n),L(`Expires in ${p.exp} days. Use it first.`,`Luput dalam ${p.exp} hari. Guna dahulu.`)],
    expired:['bad',L('Expired: '+n,'Luput: '+n),L('Write off the expired stock.','Tulis-off stok yang luput.')]}[a.type];
   return m?{tone:m[0],title:m[1],body:m[2],t,read:false,db:true,aid:a.id}:null;
  }
  function applyData(d){
   DB.syncStart(freshen);S.photos=d.photos;S.records=d.records;
   P.length=0;P.push(...d.products);
   P.forEach(p=>{p.sup=p.sup||L('No supplier yet','Belum ada pembekal')});
   Object.assign(S,{daily:d.daily,use:d.use,series:d.series,moves:d.moves,waste:d.waste,requests:d.requests,orders:d.orders,tasks:d.tasks||[],live:true,me:d.me,team:d.team,vendors:d.vendors,expired:d.expired});
   Object.assign(S.rules,d.rules);
   if(!S.pushSaved){S.pushSaved=true;Push.refresh(S.lang)}syncPush();
   if(!P.some(p=>p.id===S.pl.sel)){S.pl.sel=P[0]?P[0].id:null;S.pl.used={}}
   S.alerts=d.alerts;S.notes=S.notes.filter(n=>!n.db).concat(d.alerts.map(alertNote).filter(Boolean));updateBell();
  }
  const rehydrate=()=>DB.loadAll().then(d=>{applyData(d);if(S.user){applyChrome();refresh()}});
  /* live numbers: another device saved something, or this app came back to the front (a phone PWA is never reloaded by itself) */
  const freshen=()=>{if(S.live&&S.user)rehydrate().catch(()=>{})};
  const running=()=>document.querySelector('script[type="module"][src^="/assets/"]')?.getAttribute('src');
  function updateApp(){ // a new deploy: reload, but never under a camera, an open panel or a half-said command
   const idle=()=>S.scene!=='watch'&&S.scene!=='fresh'&&!S.draft&&cmdEl.hidden&&!panelEl.classList.contains('show');
   if(!running()||!idle())return;
   fetch('/',{cache:'no-store'}).then(r=>r.ok?r.text():'').then(h=>{if(newerBuild(h,running())&&idle())location.reload()}).catch(()=>{});
  }
  track(document,'visibilitychange',()=>{if(document.visibilityState==='visible'){freshen();updateApp()}});
  track(window,'online',freshen);
  offs.push(()=>DB.syncStop());
  /* the CatBoost forecast arrives in the background (data.js refreshMlForecast); reload the numbers when it does */
  track(window,'ss-ml-forecast',()=>{if(S.live&&S.user)rehydrate().catch(()=>{})});
  /* run a database write, then reload the real numbers; on error show it and reload so the screen never lies */
  function dbw(fn){
   if(!S.live)return;
   fn().then(rehydrate).catch(e=>{notify('bad',L('Not saved','Tidak disimpan'),String(e&&e.message||e));rehydrate().catch(()=>{})});
  }

  /* ---- company setup and management forms (live accounts only) ---- */
  const FM=(id,label,type,ph,val)=>`<label class="fm-f"><span>${label}</span><input id="fm-${id}" type="${type||'text'}" placeholder="${esc(ph||'')}" value="${esc(val||'')}" autocomplete="off" ${type==='number'?'inputmode="decimal" step="any"':''}></label>`;
  const FMS=(id,label,opts,sel)=>`<label class="fm-f"><span>${label}</span><select id="fm-${id}">${opts.map(([v,t])=>`<option value="${esc(v)}" ${String(v)===String(sel)?'selected':''}>${esc(t)}</option>`).join('')}</select></label>`;
  const fmErr=m=>{const e=$('#fm-err');if(e){e.textContent=m;if(m)e.scrollIntoView({block:'nearest'})}};
  /* each item has a usual supplier. The form starts on it, follows the item you pick, and asks twice before you choose someone else. */
  const supName=id=>{const v=(S.vendors||[]).find(x=>String(x.id)===String(id));return v?v.name:''};
  function supplierOpts(p){
   const vs=S.vendors||[],usual=p.supId?String(p.supId):'',opt=v=>`<option value="${esc(v.id)}" ${String(v.id)===usual?'selected':''}>${esc(v.name)}</option>`;
   const main=vs.filter(v=>String(v.id)===usual),rest=vs.filter(v=>String(v.id)!==usual);
   return `${usual?'':'<option value="">-</option>'}${main.map(opt).join('')}${rest.length?`<optgroup label="${L('Other suppliers','Pembekal lain')}">${rest.map(opt).join('')}</optgroup>`:''}`;
  }
  const supplierField=p=>`<label class="fm-f"><span>${L('Supplier','Pembekal')}</span><select id="fm-vendor">${supplierOpts(p)}</select></label><p class="fm-warn" id="fm-warn" role="status"></p>`;
  function supplierWarn(){
   const it=prod($('#fm-item').value),sel=$('#fm-vendor'),w=$('#fm-warn');if(!it||!sel||!w)return false;
   const odd=!!(it.supId&&sel.value&&String(sel.value)!==String(it.supId));
   w.textContent=odd?L(`${pn(it)} usually comes from ${supName(it.supId)}. Choose ${supName(sel.value)} only if this delivery really came from them.`,`${pn(it)} biasanya datang daripada ${supName(it.supId)}. Pilih ${supName(sel.value)} hanya jika penghantaran ini memang daripada mereka.`):'';
   w.classList.toggle('on',odd);return odd;
  }
  function bindSupplierField(){
   const it=$('#fm-item'),sel=$('#fm-vendor');if(!it||!sel)return;
   S.supOk=null;
   it.addEventListener('change',()=>{const p=prod(it.value);if(p)sel.innerHTML=supplierOpts(p);const c=$('#fm-cost');if(c&&p&&p.cost)c.value=String(Math.round(p.cost*100)/100);S.supOk=null;supplierWarn()});
   sel.addEventListener('change',()=>{S.supOk=null;supplierWarn()});
  }
  /* first tap on Receive with an unusual supplier only shows the warning; the same choice tapped again goes through */
  function supplierGuard(v){
   const it=prod(v.item);if(!it||!it.supId||!v.vendor||String(v.vendor)===String(it.supId))return '';
   const key=v.item+':'+v.vendor;if(S.supOk===key)return '';
   S.supOk=key;supplierWarn();
   return L(`Not the usual supplier for ${pn(it)}. Tap again to confirm.`,`Bukan pembekal biasa untuk ${pn(it)}. Tekan sekali lagi untuk sahkan.`);
  }
  function fmPanel(o){
   panel({state:o.state||'',title:o.title,body:o.body,persist:true,
    html:`<div class="fm">${o.html}<p class="lg-err fm-err" id="fm-err" role="alert"></p></div>`,
    actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:o.cta,kind:'ok',fn:()=>{
     const v={};$$('#panel input[id^="fm-"],#panel select[id^="fm-"]').forEach(el=>{v[el.id.slice(3)]=el.value.trim()});
     const bad=o.check&&o.check(v);if(bad){fmErr(bad);return}
     fmErr('');ppDone(o.run(v),o.done)}}]});
   const f=$('#panel input');if(f)f.focus({preventScroll:true});
  }
  /* receive an order: one tap when it all arrived, a short form when something differs */
  function receiveSheet(o){
   const p=prod(o.item);if(!p)return;
   const u=U(p.unit),money=canFin()&&o.cost!=null,done=L('Order received. Stock updated.','Order diterima. Stok dikemas kini.');
   const exp=p.shelf?DB.addDays(new Date().toLocaleDateString('en-CA'),p.shelf):'';
   const head=`<div class="rc-head">${p.imgUrl?`<img src="${esc(p.imgUrl)}" alt="">`:''}<div><b>${esc(pn(p))}</b><span>${esc(o.sup||'')}</span></div></div>`;
   const top={state:`PO #${o.no}`,persist:true};
   const all=()=>ppDone(DB.receivePO(o.poId),done);
   if(o.more){panel({...top,title:L(`Receive ${o.more+1} items?`,`Terima ${o.more+1} item?`),actions:[{label:L('All arrived','Semua sampai'),kind:'ok',fn:all}]});return} // shortcut: orders with several items cannot be edited yet; the app only creates one-item orders
   panel({...top,html:`${head}<div class="rc-big">${fq(o.qty)} <small>${u}</small></div>
    <p class="rc-sub">${[money?rm(o.qty*o.cost):'',exp?L(`expires ${dayStr(exp)}`,`luput ${dayStr(exp)}`):''].filter(Boolean).join(' · ')}</p><p class="lg-err fm-err" id="fm-err" role="alert"></p>`,
    bigBtn:true,actions:[{label:L('All arrived','Semua sampai'),kind:'ok',fn:all},{label:L('Something is different','Ada yang berbeza'),kind:'rc-link',fn:form}]});
   function form(){
    const step=p.unit==='g'?100:1;
    panel({...top,html:`<div class="fm rc">${head}
      <label class="fm-f" for="rc-qty"><span>${L('Arrived','Sampai')} (${u})</span></label>
      <div class="rc-step"><button type="button" data-step="-1" aria-label="${L('Less','Kurang')}">−</button><input id="rc-qty" type="number" inputmode="decimal" step="any" min="0" value="${esc(String(o.qty))}"><button type="button" data-step="1" aria-label="${L('More','Tambah')}">+</button></div>
      <div class="rc-two">${money?FM('rc-cost',L(`RM per ${u}`,`RM setiap ${u}`),'number','',String(o.cost)):''}${FM('rc-exp',L('Expires','Luput'),'date','',exp)}</div>
      <p class="rc-diff" id="rc-diff" aria-live="polite" hidden></p>
      <p class="lg-err fm-err" id="fm-err" role="alert"></p></div>`,
     actions:[{label:L('Add to stock','Masukkan stok'),kind:'ok',fn:()=>{
      const line=readLine();if(!line){fmErr(L('Enter a quantity above 0 and a valid price.','Masukkan kuantiti lebih 0 dan harga yang sah.'));return}
      fmErr('');ppDone(DB.receivePO(o.poId,[line]),done)}}]});
    const q=$('#rc-qty'),btn=$('#panel .p-actions .btn.ok'),diff=$('#rc-diff');
    const readLine=()=>receiveLine(p.dbId,{qty:q.value,cost:money?$('#fm-rc-cost').value:'',expiry:$('#fm-rc-exp').value});
    const sync=()=>{const n=Number(q.value)||0,d=r2(o.qty-n);diff.hidden=!d;diff.textContent=d>0?L(`${fq(d)} ${u} short of the order`,`Kurang ${fq(d)} ${u} dari order`):L(`${fq(-d)} ${u} more than ordered`,`Lebih ${fq(-d)} ${u} dari order`);
     btn.textContent=L(`Add ${fq(n)} ${u} to stock`,`Masukkan ${fq(n)} ${u}`)};
    q.addEventListener('input',sync);
    $$('#panel [data-step]').forEach(b=>b.addEventListener('click',()=>{q.value=String(Math.max(0,r2((Number(q.value)||0)+step*Number(b.dataset.step))));sync()}));
    sync();
   }
  }
  function ppDone(pr,msg){
   return Promise.resolve(pr).then(rehydrate).then(()=>{hidePanel();notify('ok',msg,'')}).catch(e=>{
    const m=String(e&&e.message||e);if($('#fm-err'))fmErr(m);else notify('bad',L('Not saved','Tidak disimpan'),m)});
  }
  /* one line of text per task, in the current language; automatic tasks are built from their data */
  function taskText(t){
   const p=t.p&&prod(t.p),n=p?pn(p):'',u=p?U(p.unit):'',d=t.data||{},q=x=>fq(Number(x)||0);
   switch(t.kind){
    case 'use_first':return L(`Use ${n} first: ${q(d.qty)} ${u} ${d.days<=0?'expires today':'expires in '+d.days+' day'+(d.days===1?'':'s')}`,`Guna ${n} dahulu: ${q(d.qty)} ${u} ${d.days<=0?'luput hari ini':'luput dalam '+d.days+' hari'}`);
    case 'spoil':return L(`Move or promote ${n}: about ${q(d.qty)} ${u} may spoil`,`Gerak atau promosi ${n}: kira-kira ${q(d.qty)} ${u} mungkin rosak`);
    case 'low':return L(`Check ${n}: ${q(d.qty)} ${u} left (reorder level ${q(d.level)})`,`Semak ${n}: tinggal ${q(d.qty)} ${u} (paras susun semula ${q(d.level)})`);
    case 'receive':return L(`Receive delivery PO #${d.po}${d.vendor?' from '+d.vendor:''}${d.late>0?` (${d.late} day${d.late===1?'':'s'} late)`:''}`,`Terima penghantaran PO #${d.po}${d.vendor?' daripada '+d.vendor:''}${d.late>0?` (lewat ${d.late} hari)`:''}`);
    case 'expired':return L(`Remove expired ${n} (${q(d.qty)} ${u})`,`Buang ${n} yang luput (${q(d.qty)} ${u})`);
    case 'review':return L(`Review ${d.n} approval${d.n===1?'':'s'} waiting`,`Semak ${d.n} kelulusan menunggu`);
    default:return t.title;
   }
  }
  function ppAct(a){
   if(!S.live)return;
   const [k,arg]=a.split(':'),own=isOwner(),mgr=isMgr();
   if(k==='seed'&&mgr){
    ppDone(DB.seedSample(),L('Sample data loaded','Data contoh dimuat'));
   }else if(k==='resetdemo'&&own){
    panel({state:L('Reset','Reset'),tone:'warn',title:L('Reset demo data?','Reset data demo?'),body:L('All stock, orders and history in this demo company are deleted and the sample data is loaded again.','Semua stok, order dan sejarah dalam syarikat demo ini dipadam dan data contoh dimuat semula.'),persist:true,
     actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Reset','Reset'),kind:'ok',fn:()=>ppDone(DB.resetDemo(),L('Demo data reset','Data demo di-reset'))}]});
   }else if(k==='addtask'&&mgr){
    const people=(S.team||[]).filter(m=>m.active);
    fmPanel({state:L('New task','Tugas baru'),title:L('Add a task','Tambah tugas'),cta:L('Add','Tambah'),done:L('Task added','Tugas ditambah'),
     html:FM('title',L('What needs doing?','Apa yang perlu dibuat?'),'text',L('Wipe the display shelves','Lap rak paparan'))
      +FMS('who',L('For','Untuk'),[['',L('Everyone','Semua orang')],...people.map(m=>[m.id,m.name])],'')
      +FMS('prio',L('Priority','Keutamaan'),[['normal',L('Normal','Biasa')],['high',L('High','Tinggi')]],'normal')
      +FM('due',L('Due date (optional)','Tarikh akhir (pilihan)'),'date'),
     check:v=>v.title?'':L('Enter the task.','Masukkan tugas.'),run:v=>DB.createTask({title:v.title,assigned:v.who,priority:v.prio,due:v.due})});
   }else if(k==='deltask'&&mgr){
    const t=S.tasks.find(x=>x.id===arg);if(!t)return;
    panel({state:L('Remove','Buang'),title:L('Remove this task?','Buang tugas ini?'),body:t.title,persist:true,
     actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Remove','Buang'),kind:'ok',fn:()=>ppDone(DB.cancelTask(t.id),L('Task removed','Tugas dibuang'))}]});
   }else if(k==='invite'&&mgr){
    const mk=role=>DB.createInvite(role).then(code=>panel({state:L('Invite','Jemputan'),title:L('Invite code','Kod jemputan'),big:code,
      body:L('Share this code. It works once and expires in 7 days. They register on the login page, choose "Join with code" and enter it.','Kongsi kod ini. Ia sah sekali sahaja dan tamat dalam 7 hari. Mereka daftar di halaman log masuk, pilih "Sertai dengan kod" dan masukkan kod ini.'),
      persist:true,actions:[{label:L('Done','Selesai'),kind:'ok',fn:hidePanel}]})).catch(e=>notify('bad',L('Not created','Tidak dicipta'),String(e.message||e)));
    panel({state:L('Invite','Jemputan'),title:L('Invite a team member','Jemput ahli pasukan'),body:L('Pick the role they will have.','Pilih peranan mereka.'),persist:true,
     actions:[{label:L('Staff','Staf'),kind:'ok',fn:()=>mk('staff')},...(own?[{label:'Admin',fn:()=>mk('admin')}]:[])]});
   }else if(k==='member'&&!own){openMember(arg);
   }else if(k==='member'){
    const m=(S.team||[]).find(x=>x.id===arg);if(!m||m.id===S.me.id)return;
    panel({state:roleName(m.role),title:m.name,body:m.email||'',persist:true,actions:[
     {label:L('View profile','Lihat profil'),fn:()=>openMember(m.id)},
     ...(m.role!=='admin'?[{label:L('Make admin','Jadikan admin'),fn:()=>ppDone(DB.setMember(m.id,'admin',m.active),L('Role updated','Peranan dikemas kini'))}]:[]),
     ...(m.role!=='staff'?[{label:L('Make staff','Jadikan staf'),fn:()=>ppDone(DB.setMember(m.id,'staff',m.active),L('Role updated','Peranan dikemas kini'))}]:[]),
     {label:m.active?L('Deactivate','Nyahaktif'):L('Reactivate','Aktifkan semula'),fn:()=>ppDone(DB.setMember(m.id,m.role,!m.active),L('Updated','Dikemas kini'))}]});
   }else if(k==='addsup'&&mgr){
    fmPanel({state:L('New supplier','Pembekal baru'),title:L('Add a supplier','Tambah pembekal'),cta:L('Add','Tambah'),done:L('Supplier added','Pembekal ditambah'),
     html:FM('name',L('Supplier name','Nama pembekal'),'text','Segar Jaya')+FM('contact',L('Contact person','Orang untuk dihubungi'))+FM('phone',L('Phone','Telefon'),'tel')+FM('lead',L('Delivery time (days)','Masa penghantaran (hari)'),'number','2','2'),
     check:v=>v.name?'':L('Enter the supplier name.','Masukkan nama pembekal.'),run:v=>DB.addVendor(v)});
   }else if(k==='delsup'&&mgr){
    const v=(S.vendors||[]).find(x=>String(x.id)===arg);if(!v)return;
    panel({state:L('Remove','Buang'),tone:'warn',title:L(`Remove ${v.name}?`,`Buang ${v.name}?`),body:L('Past stock and orders keep their history.','Stok dan order lepas kekal dalam sejarah.'),persist:true,
     actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Remove','Buang'),kind:'ok',fn:()=>ppDone(DB.removeVendor(v.id),L('Supplier removed','Pembekal dibuang'))}]});
   }else if(k==='addprod'&&mgr){
    fmPanel({state:L('New item','Item baru'),title:L('Add an item','Tambah item'),cta:L('Add','Tambah'),done:L('Item added','Item ditambah'),
     html:FM('name',L('Item name','Nama item'),'text','Epal Fuji')+FMS('unit',L('Unit','Unit'),[['kg','kg'],['g','g'],['pcs',L('pieces','biji')]])
      +FM('reorder',L('Reorder level (alert below this)','Paras susun semula (amaran di bawah ini)'),'number','10')+FM('shelf',L('Shelf life (days)','Hayat simpanan (hari)'),'number','7')
      +imagePickerHtml(L)
      +FM('price',L('Selling price per unit (RM)','Harga jualan seunit (RM)'),'number','')+FM('stock',L('Opening stock (optional)','Stok permulaan (pilihan)'),'number','')+FM('cost',L('Cost per unit, RM (optional)','Kos seunit, RM (pilihan)'),'number','')
      +FMS('vendor',L('Supplier (optional)','Pembekal (pilihan)'),[['','-'],...(S.vendors||[]).map(v=>[v.id,v.name])]),
     check:v=>!v.name?L('Enter the item name.','Masukkan nama item.'):(Number(v.shelf)<0||Number(v.stock)<0?L('Numbers cannot be negative.','Nombor tidak boleh negatif.'):''),run:v=>DB.addProduct(v)});
    wireImagePicker($('#panel .fm-img'),()=>$('#fm-name').value,L);
   }else if(k==='manage'&&mgr){
    panel({state:L('Items','Item'),title:L('Manage items','Urus item'),body:L('Removed items keep their history.','Item yang dibuang kekal sejarahnya.'),persist:true,
     html:`<div class="mng">${P.map(p=>`<div><span>${esc(pn(p))}</span><span><button class="mng-x" data-pp="editprod:${p.id}" aria-label="${L('Edit','Edit')} ${esc(pn(p))}">${ic('edit',15)}</button> <button class="mng-x" data-pp="delprod:${p.id}" aria-label="${L('Remove','Buang')} ${esc(pn(p))}">${ic('trash',15)}</button></span></div>`).join('')}</div>`,
     actions:[{label:L('Done','Selesai'),kind:'ok',fn:hidePanel}]});
   }else if(k==='delprod'&&mgr){
    const p=prod(arg);if(!p)return;
    panel({state:L('Remove','Buang'),tone:'warn',title:L(`Remove ${pn(p)}?`,`Buang ${pn(p)}?`),body:L(`${fq(p.qty)} ${U(p.unit)} is in stock. The item leaves the list; history stays.`,`${fq(p.qty)} ${U(p.unit)} dalam stok. Item keluar dari senarai; sejarah kekal.`),persist:true,
     actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Remove','Buang'),kind:'ok',fn:()=>ppDone(DB.removeProduct(p.dbId),L('Item removed','Item dibuang'))}]});
   }else if(k==='recv'){
    const p0=prod(arg)||P[0];if(!p0)return;
    const t=isMgr(),fin=canFin();
    fmPanel({state:L('Receive stock','Terima stok'),title:t?L('Receive stock','Terima stok'):L('Report a delivery','Lapor penghantaran'),
     body:t?'':L('An admin approves it before stock is added.','Admin lulus dahulu sebelum stok ditambah.'),cta:t?L('Receive','Terima'):L('Send to admin','Hantar kepada admin'),
     done:t?L('Stock received','Stok diterima'):L('Sent to admin','Dihantar kepada admin'),
     html:FMS('item',L('Item','Item'),P.map(x=>[x.id,pn(x)]),p0.id)+FM('qty',L('Quantity received','Kuantiti diterima'),'number','0')
      +supplierField(p0)
      +(fin||t?FM('cost',L('Cost per unit (RM)','Kos seunit (RM)'),'number','',p0.cost?String(Math.round(p0.cost*100)/100):''):'')
      +FM('expiry',L('Expiry date (leave empty to use shelf life)','Tarikh luput (kosongkan untuk guna hayat simpanan)'),'date','',''),
     check:v=>!(Number(v.qty)>0)?L('Enter the quantity received.','Masukkan kuantiti diterima.'):(v.expiry&&v.expiry<new Date().toISOString().slice(0,10)?L('Expiry date is in the past.','Tarikh luput telah lepas.'):supplierGuard(v)),
     run:v=>{const x=prod(v.item),o={vendorId:v.vendor?Number(v.vendor):null,cost:v.cost===''||v.cost==null?null:Number(v.cost),expiry:v.expiry||null};
      return t?DB.receive(x,Number(v.qty),o):DB.requestStockIn(x,Number(v.qty),o)}});
    bindSupplierField();
   }else if(k==='count'&&mgr){
    fmPanel({state:L('Stock count','Kiraan stok'),title:L('Count your stock','Kira stok anda'),body:L('Fill in only the items you counted. The difference is recorded.','Isi item yang dikira sahaja. Perbezaan direkod.'),
     cta:L('Save count','Simpan kiraan'),done:L('Stock count saved','Kiraan stok disimpan'),
     html:P.map(x=>FM('c-'+x.dbId,`${esc(pn(x))} (${L('system','sistem')}: ${fq(x.qty)} ${U(x.unit)})`,'number','')).join('')
      +FMS('why',L('Reason','Sebab'),[['stock count',L('Regular count','Kiraan biasa')],['damaged',L('Damaged or lost','Rosak atau hilang')],['found',L('Found extra','Jumpa lebihan')],['other',L('Other','Lain-lain')]]),
     check:v=>P.some(x=>v['c-'+x.dbId]!==''&&Number(v['c-'+x.dbId])>=0)?'':L('Enter at least one counted quantity.','Masukkan sekurang-kurangnya satu kuantiti.'),
     run:v=>P.filter(x=>v['c-'+x.dbId]!==''&&Number(v['c-'+x.dbId])>=0).reduce((pr,x)=>pr.then(()=>DB.adjust(x,Number(v['c-'+x.dbId]),v.why)),Promise.resolve())});
   }else if(k==='wexp'&&mgr){
    const e=S.expired||{n:0,value:0};if(!e.n)return;
    panel({state:L('Expired','Luput'),tone:'warn',title:L(`Write off ${e.n} expired batch${e.n>1?'es':''}?`,`Tulis-off ${e.n} kelompok luput?`),
     body:(canFin()?L(`Worth about ${rm0(e.value)}. `,`Bernilai kira-kira ${rm0(e.value)}. `):'')+L('The loss is recorded as waste.','Kerugian direkod sebagai sisa.'),persist:true,
     actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Write off','Tulis-off'),kind:'ok',fn:()=>ppDone(DB.writeOffExpired(),L('Expired stock written off','Stok luput ditulis-off'))}]});
   }else if(k==='editprod'&&mgr){
    const p=prod(arg);if(!p)return;
    fmPanel({state:L('Edit item','Edit item'),title:pn(p),cta:L('Save','Simpan'),done:L('Item updated','Item dikemas kini'),
     html:FM('name',L('Item name','Nama item'),'text','',p.name)+FMS('unit',L('Unit','Unit'),[['kg','kg'],['g','g'],['pcs',L('pieces','biji')]],p.unit==='biji'?'pcs':p.unit)
      +FM('reorder',L('Reorder level','Paras susun semula'),'number','',String(p.reorder))+FM('shelf',L('Shelf life (days)','Hayat simpanan (hari)'),'number','',p.shelf?String(p.shelf):'')
      +FM('price',L(`Selling price per ${U(p.unit)} (RM)`,`Harga jualan setiap ${U(p.unit)} (RM)`),'number','',p.price?String(p.price):'')+imagePickerHtml(L),
     check:v=>v.name?'':L('Enter the item name.','Masukkan nama item.'),run:v=>DB.updateProduct(p.dbId,v,p.img)});
    wireImagePicker($('#panel .fm-img'),()=>$('#fm-name').value,L,p.imgUrl);
   }else if(k==='editsup'&&mgr){
    const v0=(S.vendors||[]).find(x=>String(x.id)===arg);if(!v0)return;
    fmPanel({state:L('Edit supplier','Edit pembekal'),title:v0.name,cta:L('Save','Simpan'),done:L('Supplier updated','Pembekal dikemas kini'),
     html:FM('name',L('Supplier name','Nama pembekal'),'text','',v0.name)+FM('contact',L('Contact person','Orang untuk dihubungi'),'text','',v0.contact)+FM('phone',L('Phone','Telefon'),'tel','',v0.phone)+FM('lead',L('Delivery time (days)','Masa penghantaran (hari)'),'number','',String(v0.lead)),
     check:v=>v.name?'':L('Enter the supplier name.','Masukkan nama pembekal.'),run:v=>DB.updateVendor(v0.id,v)});
   }else if(k==='recvpo'&&mgr){
    const o=S.orders.find(x=>String(x.poId)===arg);if(o)receiveSheet(o);
   }else if(k==='cancelpo'&&mgr){
    panel({state:L('Cancel','Batal'),tone:'warn',title:L('Cancel this order?','Batalkan order ini?'),persist:true,
     actions:[{label:L('Keep','Kekal'),fn:hidePanel},{label:L('Cancel order','Batal order'),kind:'ok',fn:()=>ppDone(DB.cancelPO(Number(arg)),L('Order cancelled','Order dibatalkan'))}]});
   }
  }
  track(document,'click',e=>{const b=e.target.closest('[data-pp]');if(b)ppAct(b.dataset.pp)});
  const costToday=()=>S.daily?series('cost',1)[0]:P.reduce((a,p)=>a+(S.use[p.id]||0)*p.cost,0);
  const costAvg=()=>S.series.length?S.series.reduce((a,b)=>a+b,0)/S.series.length:0;
  const stockValue=()=>P.reduce((a,p)=>a+p.qty*p.cost,0);
  const pending=()=>S.requests.filter(r=>r.status==='pending');
  /* Roles: owner (Intelligence layer: finance, rules, everything), admin (Operational layer: runs the day, finance only if the owner allows), staff (records stock). Client-side only; real enforcement is Supabase RLS. */
  const isOwner=()=>S.role==='owner';
  const isMgr=()=>S.role==='owner'||S.role==='admin';
  const canFin=()=>S.role==='owner'||(S.role==='admin'&&!!S.rules.adminFinance);
  const ALLOW={owner:['profile','home','analytics','stock','cost','fresh','watch','ops','people','audit','rules'],admin:['profile','home','stock','fresh','watch','ops','people','audit'],staff:['profile','home','stock','fresh']};
  const allowed=sc=>(ALLOW[S.role]||[]).includes(sc)||(sc==='cost'&&canFin());
  const who=()=>S.me?S.me.name:'';
  const roleName=r=>r==='owner'?L('Owner','Pemilik'):r==='admin'?'Admin':L('Staff','Staf');
  /* days of stock left: the forecast (day by day, weekday-aware) once there is usage history, else balance / average use */
  /* nothing on the shelf means 0 days, whatever an older forecast row still says */
  const runDays=p=>p.qty<=0?0:p.fc&&p.fc.method!=='rules'?(p.fc.days==null?31:p.fc.days):p.qty/p.avg;
  const eta=p=>{const d=runDays(p),h=d*24;return p.qty<=0?L('0 days','0 hari'):d>30?L('over 30 days','lebih 30 hari'):h<1?L('under 1 hour','kurang 1 jam'):h<36?Math.round(h)+L(' hours',' jam'):(h/24).toFixed(1)+L(' days',' hari')};
  /* what the forecast is based on, shown next to every prediction so people know how much to trust it */
  const aiTag=p=>{const f=p.fc;if(!f)return '';
   if(f.method==='rules')return L('AI learning: no usage yet, using your reorder level','AI belajar: belum ada penggunaan, guna paras susun semula anda');
   if(f.method==='ml')return L('AI forecast: CatBoost model (trained on simulated data)','Ramalan AI: model CatBoost (dilatih dengan data simulasi)');
   if(f.dataDays<14)return L(`AI learning: ${f.dataDays} of 14 days of usage`,`AI belajar: ${f.dataDays} daripada 14 hari penggunaan`);
   return L(`AI forecast: weekday pattern, ${Math.round(f.conf*100)}% confident`,`Ramalan AI: corak hari minggu, yakin ${Math.round(f.conf*100)}%`)};
  const suggest=p=>p.fc&&p.fc.need&&p.fc.qty>0?p.fc.qty:Math.max(10,Math.round((p.avg*2.5-p.qty)/10)*10);
  /* voice hints use the company's own first two items ({a}, {b}); generic wording when there are none yet */
  const EX={
   ms:{admin:['Buka stok produk','Tunjuk stok rendah','Kenapa kos naik?','Bila {a} habis?','Order 20 kilo {a}','Lulus'],
       staff:['{a} dah guna 2 kilo','Terima 10 kilo {b}','Buang 1 kilo {b}','Buka stok']},
   en:{admin:['Open product stock','Show low stock','Why did costs rise?','When will {a} run out?','Order 20 kg {a}','Approve'],
       staff:['We used 2 kg {a}','Receive 10 kg {b}','Waste 1 kg {b}','Open stock']}
  };
  EX.ms.owner=EX.ms.admin;EX.en.owner=EX.en.admin;
  const liveHint=x=>{const a=P[0]?pn(P[0]).toLowerCase():L('stock','stok'),b=P[1]?pn(P[1]).toLowerCase():a;return x.replace(/\{a\}/g,a).replace(/\{b\}/g,b)};
  const examples=()=>EX[S.lang][S.role].filter(x=>canFin()||!/kos|cost/i.test(x)).map(liveHint);

  /* ---- scenes ---- */
  const greet=()=>{const h=new Date().getHours();return h<11?L('Good morning','Selamat pagi'):h<15?L('Good afternoon','Selamat tengah hari'):h<19?L('Good evening','Selamat petang'):L('Good evening','Selamat malam')};
  const sh=(t,m)=>`<div class="sh"><h1 class="h1">${t}</h1><p class="meta">${m}</p></div>`;
  const sayHint=t=>`<span class="say">${L('or say','atau sebut')} <q>${esc(t)}</q></span>`;
  const orderSay=p=>`Order ${suggest(p)} ${uw(p.unit)} ${pn(p).toLowerCase()}`;
  const reqTitle=r=>{const p=prod(r.item),a=`${fq(r.qty)} ${U(p.unit)} ${pn(p)}`;return r.kind==='order'?`Order ${a}`:r.kind==='stockin'?L(`Receive ${a}`,`Terima ${a}`):L(`Write off ${a}`,`Tulis-off ${a}`)};
  const reqReason=r=>{const p=prod(r.item);return r.rkey==='in'?L('Staff delivery','Penghantaran staf'):r.rkey==='ai'?(p.fc&&runDays(p)>(p.fc.lead||3)+2?(p.fc.atRisk>0.05?L('Forecast: part of the stock will spoil','Ramalan: sebahagian stok akan rosak'):L('Forecast: stock getting low','Ramalan: stok semakin rendah')):L('Forecast: runs out in ','Ramalan: habis dalam ')+eta(p)):r.rkey==='exp'?L('Expired','Luput'):r.rkey==='rep'?L('Reported spoiled','Dilapor rosak'):L('Runs out in ','Habis dalam ')+eta(p)};
  const byName=b=>b==='staff'?L('Staff','Staf'):b;

  const SCENES={};const missingScene=()=>`<div class="sh"><h1 class="h1">${L("Not available yet","Belum tersedia")}</h1><p class="meta">${L("This page has not been merged into the project yet.","Page ini belum digabungkan ke dalam projek.")}</p></div>`;

  /* ---- shell: render, panel, dock ---- */
  const stage=$('#stage'), panelEl=$('#panel'), cmdEl=$('#cmd');
  let acts=[], panelTimer, hintTimer, hintI=0, typing=null;

  /* a brand-new company has no data yet: show a short setup checklist instead of empty charts */
  const EMPTY_OK=['home','analytics','stock','cost','fresh'];
  function emptyScene(){
   const mgr=isMgr(),own=isOwner();
   const st=(n,t,d,act)=>`<div class="rcard"><b>${n}. ${t}</b><p class="meta">${d}</p>${act&&mgr?`<div class="row"><button class="btn primary" data-pp="${act}">${t}</button></div>`:''}</div>`;
   return `${sh(L('Welcome','Selamat datang'),S.me&&S.me.company?esc(S.me.company):'')}
    <p class="meta">${mgr?L('Your company has no items yet. Set it up in a few steps.','Syarikat anda belum ada item. Sediakan dalam beberapa langkah.'):L('No items yet. Ask your admin to set up the stock list.','Belum ada item. Minta admin sediakan senarai stok.')}</p>
    ${mgr?st(1,L('Add a supplier','Tambah pembekal'),L('Who you buy from, and how many days delivery takes.','Daripada siapa anda beli, dan berapa hari penghantaran.'),'addsup')
     +st(2,L('Add an item','Tambah item'),L('Name, unit, reorder level and shelf life.','Nama, unit, paras susun semula dan hayat simpanan.'),'addprod')
     +st(3,L('Invite your team','Jemput pasukan'),L('Create a code for admin or staff to join.','Cipta kod untuk admin atau staf menyertai.'),'invite')
     +(own?`<div class="rcard"><b>${L('Just exploring?','Sekadar mencuba?')}</b><p class="meta">${L('Load a sample fruit shop (10 items, 3 suppliers, 14 days of usage). You can reset it later in Rules.','Muat kedai buah contoh (10 item, 3 pembekal, 14 hari penggunaan). Boleh reset kemudian di Rules.')}</p><div class="row"><button class="btn" data-pp="seed">${L('Load sample data','Muat data contoh')}</button></div></div>`:''):''}`;
  }
  function render(bloom){
   if(S.scene!=='fresh')stopCam();
   if(S.scene!=='watch')stopWatch();
   stage.innerHTML=(S.live&&!P.length&&EMPTY_OK.includes(S.scene)?emptyScene:SCENES[S.scene]||missingScene)();
   if(bloom){stage.classList.remove('bloom');void stage.offsetWidth;stage.classList.add('bloom');stage.scrollTop=0}
   if(S.scene==='ops')bindOps();
   if(S.scene==='home'&&S.role!=='staff'){if(bloom){S.pl.picked=false;S.pl.shown=0;S.pl.seed=Math.random()*1e9|0;S.pl.dropAt=Date.now()}plCount();piles(bloom)}
   renderPetals();
   if(S.scene==='fresh')attachCam();
   if(S.scene==='watch')attachWatch();
  }

  /* ---- Business Pulse (home for owner and admin): patch the page in place so tiles, gauge and bars animate ---- */
  let plRaf=0,plTm=0,plTt=0;
  function morph(a,b){
   if(a.nodeType!==b.nodeType||a.nodeName!==b.nodeName){a.replaceWith(b.cloneNode(true));return}
   if(a.nodeType===3){if(a.nodeValue!==b.nodeValue)a.nodeValue=b.nodeValue;return}
   if(a.nodeType!==1)return;
   [...a.attributes].forEach(t=>{if(!b.hasAttribute(t.name))a.removeAttribute(t.name)});
   [...b.attributes].forEach(t=>{if(a.getAttribute(t.name)!==t.value)a.setAttribute(t.name,t.value)});
   if(a.id==='pl-day'){a.value=b.getAttribute('value');return}
   if(a.classList.contains('pl-pile'))return; /* its fruit are drawn by buildPiles, not by the template */
   const ac=[...a.childNodes],bc=[...b.childNodes];
   bc.forEach((n,i)=>ac[i]?morph(ac[i],n):a.appendChild(n.cloneNode(true)));
   ac.slice(bc.length).forEach(n=>n.remove());
  }
  /* the stock room tiles fill with sticker fruit; on every visit to Home they fall in, other redraws keep them still */
  function piles(drop){const t=drop?0:Date.now()-(S.pl.dropAt||0);requestAnimationFrame(()=>buildPiles(stage,{animate:drop||t<2600,seed:S.pl.seed||1,elapsed:t}))}
  function plPatch(){
   const root=stage.querySelector('.pl');if(!root||!SCENES[S.scene])return;
   const t=document.createElement('div');t.innerHTML=SCENES[S.scene]();const nr=t.querySelector('.pl');
   if(nr){morph(root,nr);plCount();piles(false)}
  }
  function plCount(){
   const el=stage.querySelector('.pl-score');if(!el)return;
   const to=+el.dataset.to,from=S.pl.shown;if(from===to){el.textContent=to;return}
   cancelAnimationFrame(plRaf);const t0=performance.now();
   const step=now=>{const k=Math.min(1,(now-t0)/800),v=Math.round(from+(to-from)*(1-Math.pow(1-k,3))),e=stage.querySelector('.pl-score');S.pl.shown=v;if(e)e.textContent=v;if(k<1)plRaf=requestAnimationFrame(step)};
   plRaf=requestAnimationFrame(step);
  }
  function plToast(msg){S.pl.toast=msg;clearTimeout(plTt);plTt=setTimeout(()=>{S.pl.toast='';plPatch()},2600)}
  function pulseOrder(id){const p=prod(id);if(!p||S.orders.some(o=>o.item===id&&!o.done))return false;if(S.live&&!p.supId){startDraft('order',id,suggest(p),null,orderSay(p));return false}newPO({item:id,qty:suggest(p)});log(orderSay(p),L('Order','Order'),L('Done','Dilaksana'));return true}
  function pulseUse(id){const p=prod(id);if(!p||S.pl.used[id])return false;S.pl.used[id]=true;log(`Use ${p.en||p.name} first`,L('Use first','Guna dahulu'),L('Done','Dilaksana'));return true}
  function plAct(k,id,el){
   const PL=S.pl;
   if(k==='sel'){PL.sel=id;PL.picked=true}
   else if(k==='filter')PL.filter=PL.filter===id?null:id;
   else if(k==='order'){if(pulseOrder(id))plToast(L(`${pn(prod(id))} ordered`,`${pn(prod(id))} diorder`))}
   else if(k==='use'){if(pulseUse(id))plToast(L(`${pn(prod(id))} marked to use first`,`${pn(prod(id))} ditanda guna dahulu`))}
   else if(k==='fix'){const o=(el.dataset.order||'').split(',').filter(Boolean),u=(el.dataset.use||'').split(',').filter(Boolean);o.forEach(pulseOrder);u.forEach(pulseUse);if(o.length+u.length)plToast(L('Everything handled','Semua telah diurus'))}
   else if(k==='play'){
    clearInterval(plTm);
    if(PL.playing){PL.playing=false}
    else{PL.playing=true;if(PL.day>=7)PL.day=0;plTm=setInterval(()=>{const nd=Math.round((S.pl.day+.1)*10)/10;if(nd>7||!stage.querySelector('.pl')){clearInterval(plTm);S.pl.playing=false}else S.pl.day=nd;plPatch()},110)}
   }
   else if(k==='reset'){clearInterval(plTm);Object.assign(PL,{day:0,used:{},filter:null,playing:false,sel:P[0]?P[0].id:null,toast:''})}
   plPatch();
  }
  function go(scene){
   if(!allowed(scene))return deny();
   S.scene=scene;S.viewId=null;closeMenu();if(scene==='audit'&&S.live)loadAudit(true);render(true);if(opts.onNavigate)opts.onNavigate(scene);
  }
  /* activity log: manager-only feed from the database, loaded 60 at a time */
  function loadAudit(reset){
   const A=S.auditV||(S.auditV={rows:[],more:true,loading:false,filter:'all',err:''});
   if(reset){A.rows=[];A.more=true;A.err='';A.period='day';A.date=dayKey(new Date());A.limit=30;A.cal=false}
   const from=loadFrom(fromKey(A.date||dayKey(new Date())));
   const covered=()=>A.rows.length&&new Date(A.rows[A.rows.length-1].at)<from;
   if(A.loading||!A.more||covered())return;
   A.loading=true;if(S.scene==='audit')refresh();
   const last=A.rows.length?A.rows[A.rows.length-1].at:null;
   DB.auditFeed(200,last).then(rows=>{A.rows=A.rows.concat(rows);A.more=rows.length>=200}).catch(e=>{A.err=String(e&&e.message||e);A.more=false}).finally(()=>{A.loading=false;if(S.auditV!==A)return;if(!A.err)loadAudit(false);if(S.scene==='audit')refresh()});
  }
  function deny(){
   panel({state:L('No access','Tiada akses'),tone:'bad',title:(S.role==='staff'?L('This screen is for admins only.','Skrin ini untuk admin sahaja.'):L('This screen needs the owner or a finance permission.','Skrin ini perlukan pemilik atau kebenaran kewangan.')),chips:[{label:L('Open stock','Buka stok'),say:L('Open stock','Buka stok')}],ttl:5000});
  }
  /* spoken replies: only for answers to something the person said (not for taps), in the app language */
  let speaking=false;
  /* debug strip for phones: open the app with ?voicedebug=1 to see what the microphone reports */
  const DEBUG=/[?&]voicedebug=1/.test(location.search);let dbgLines=[];
  function dbg(m){if(!DEBUG)return;dbgLines=[...dbgLines.slice(-7),new Date().toLocaleTimeString('en-GB')+' '+m];let el=document.getElementById('voicedbg');if(!el){el=document.createElement('pre');el.id='voicedbg';el.style.cssText='position:fixed;left:6px;right:6px;bottom:84px;z-index:99999;margin:0;padding:6px 8px;border-radius:10px;background:rgba(0,0,0,.82);color:#DDF35B;font:11px/1.35 ui-monospace,monospace;white-space:pre-wrap;pointer-events:none';document.body.appendChild(el)}el.textContent=dbgLines.join('\n')}
  let voices=[];try{voices=speechSynthesis.getVoices();speechSynthesis.onvoiceschanged=()=>{voices=speechSynthesis.getVoices()}}catch(e){}
  function say(txt){
   if(!S.voiceOut||!txt)return;
   try{
    const lang=S.lang==='ms'?'ms-MY':'en-US',lc=lang.toLowerCase(),pre=lc.slice(0,2);
    const v=voices.find(x=>x.lang.replace('_','-').toLowerCase()===lc)||voices.find(x=>x.lang.toLowerCase().startsWith(pre));
    speechSynthesis.cancel();const u=new SpeechSynthesisUtterance(String(txt));u.lang=lang;if(v)u.voice=v;speaking=true;dbg('speak: '+String(txt).slice(0,30));u.onend=u.onerror=()=>{speaking=false;dbg('speak ended')};speechSynthesis.speak(u);
   }catch(e){}
  }
  function panel(o){
   clearTimeout(panelTimer);acts=[];S.ok=(o.actions||[]).find(c=>c.kind==='ok')||null;
   if(S.speakNext&&o.speak!==false){S.speakNext=false;say(o.speak||[o.title,o.big,o.body].filter(Boolean).map(x=>String(x).replace(/[.\s]+$/,'')).join('. '))}
   const chips=(o.chips||[]).map(c=>{acts.push(c);return `${c.head?`<span class="p-head">${esc(c.head)}</span>`:''}<button class="chip ${c.cls||''}" data-i="${acts.length-1}">${c.cls==='line'?ic('mic',16):''}${esc(c.label)}</button>`}).join('');
   const btns=(o.actions||[]).map(c=>{acts.push(c);return `<button class="btn ${c.kind||''} ${o.bigBtn?'big':''}" data-i="${acts.length-1}" style="${c.kind==='ok'?'flex:1':''}">${esc(c.label)}</button>`}).join('');
   const facts=o.facts?`<div class="facts">${o.facts.map(([a,b])=>`<div><b>${esc(b)}</b><span>${esc(a)}</span></div>`).join('')}</div>`:'';
   panelEl.className='panel show '+(o.tone||'');panelEl.hidden=false;
   panelEl.innerHTML=`<div class="p-top"><span class="p-state">${esc(o.state||'')}</span><button class="p-x" aria-label="${L('Close','Tutup')}" data-close="1">${ic('x',18)}</button></div>
   ${o.said?`<p class="p-say">“${esc(o.said)}”</p>`:''}${o.title?`<h3>${esc(o.title)}</h3>`:''}${o.big?`<div class="p-big">${esc(o.big)}</div>`:''}
   ${o.body?`<p class="p-body">${esc(o.body)}</p>`:''}${facts}${o.html||''}${btns?`<div class="p-actions">${btns}</div>`:''}${chips?`<div class="p-chips">${chips}</div>`:''}`;
   if(!o.persist)panelTimer=setTimeout(hidePanel,o.ttl||9000);
  }
  function hidePanel(keep){panelEl.classList.remove('show');if(!keep){S.ok=null;acts=[]}}
  panelEl.addEventListener('click',e=>{
   if(e.target.closest('[data-close]')){hidePanel();return}
   const b=e.target.closest('[data-i]');if(!b)return;
   const a=acts[+b.dataset.i];if(!a)return;
   if(a.say)speakSim(a.say);else if(a.fn)a.fn();
  });

  /* petals */
  const NAVALL=[['home','Home','Utama','home'],['analytics','Analytics','Analitik','trend'],['stock','Stock','Stok','box'],['cost','Cost','Kos','coin'],['fresh','Fresh','Segar','leaf'],['watch','Watch','Pantau','eye'],['ops','Approve','Lulus','check'],['people','People','Orang','users'],['audit','Activity','Aktiviti','clock'],['rules','Rules','Tetapan','sliders']];
  const navList=()=>NAVALL.filter(n=>allowed(n[0]));

  function openMenu(){closeCmd();$('#petals').classList.add('open');$('#scrim').hidden=false;$('#b-menu').setAttribute('aria-pressed','true')}
  function closeMenu(){$('#petals').classList.remove('open');$('#scrim').hidden=true;$('#b-menu').setAttribute('aria-pressed','false')}
  $('#b-menu').onclick=()=>$('#petals').classList.contains('open')?closeMenu():openMenu();
  $('#scrim').onclick=closeMenu;
  $('#petals').onclick=e=>{const b=e.target.closest('[data-nav]');if(b)go(b.dataset.nav)};

  /* hint + orb */
  function setHint(t,live){const h=$('#hint');h.textContent=t;h.classList.toggle('live',!!live)}
  function rotateHint(){const ex=examples();setHint(`${L('Try saying','Cuba sebut')} “${ex[hintI++%ex.length]}”`)}

  function startHints(){clearInterval(hintTimer);rotateHint();hintTimer=setInterval(()=>{if($('#orb').dataset.state==='idle'&&cmdEl.hidden)rotateHint()},4200)}

  /* command popover (typed fallback) */
  const NOMIC=()=>L('Microphone is not available here. Type, or tap a phrase to simulate voice.','Mikrofon tidak aktif di sini. Taip atau tekan frasa untuk demo suara.');
  function openCmd(note){
   closeMenu();hidePanel(true);cmdEl.hidden=false;void cmdEl.offsetWidth;cmdEl.classList.add('show');
   $('#cmd-note').textContent=note||L('Type a command, or tap a phrase.','Taip arahan atau tekan satu frasa.');
   $('#cmd-chips').innerHTML=examples().map(x=>`<button type="button" class="chip" data-say="${esc(x)}">${esc(x)}</button>`).join('');
   setTimeout(()=>$('#cmd-input').focus({preventScroll:true}),50);
  }
  function closeCmd(){cmdEl.classList.remove('show');setTimeout(()=>{if(!cmdEl.classList.contains('show'))cmdEl.hidden=true},250)}
  $('#b-type').onclick=()=>cmdEl.classList.contains('show')?closeCmd():openCmd();
  cmdEl.addEventListener('click',e=>{const b=e.target.closest('[data-say]');if(b){speakSim(b.dataset.say)}});
  cmdEl.addEventListener('submit',async e=>{e.preventDefault();const v=$('#cmd-input').value.trim();if(!v)return;$('#cmd-input').value='';closeCmd();setOrb('processing');await sleep(350);setOrb('idle');run(v,'text')});

  /* voice: simulated (works everywhere) and real (Web Speech API when the page may use the mic) */
  function speakSim(text,src='tap'){ // taps run silently; only what was said aloud is answered aloud
   return new Promise(res=>{
    closeCmd();closeMenu();hidePanel(true);clearInterval(typing);setOrb('listening');
    let i=0;const step=Math.max(18,Math.min(45,1300/text.length));
    typing=setInterval(()=>{i++;setHint('“'+text.slice(0,i)+'”',true);
     if(i>=text.length){clearInterval(typing);setOrb('processing');setTimeout(()=>{setOrb('idle');setHint('');run(text,src);startHints();res()},450)}},step);
   });
  }
  const SR=window.SpeechRecognition||window.webkitSpeechRecognition;
  let rec=null,recTimer=null,listenSeq=0;
  /* Phones (iPhone Safari especially) can leave the microphone unavailable right after the app spoke, or never end a
     recognition that heard nothing. So: stop our own voice first, close any earlier recognition, and give up after 9 s of silence. */
  function stopRec(){clearTimeout(recTimer);const r=rec;rec=null;if(r){r.onstart=r.onresult=r.onerror=r.onend=null;try{r.abort()}catch(e){}}}
  /* iPhone: the browser's own recogniser works once and then hears nothing, so record and transcribe on our Worker instead.
     Add ?stt=whisper to the address to use it on any device (for testing). */
  const WHISPER=()=>(IOS||/[?&]stt=whisper/.test(location.search))&&S.live&&recorderSupported();
  let rc=null;
  const heardNothing=()=>panel({state:L("Didn't catch that",'Tak dengar'),tone:'bad',title:L('No speech detected. Tap the mic and try again.','Tiada suara dikesan. Tekan mikrofon dan cuba lagi.'),ttl:4000});
  async function listenRecorded(){
   const seq=++listenSeq;stopRec();if(rc){rc.cancel();rc=null}
   try{
    dbg('rec: start');setOrb('listening');setHint(L('Listening…','Mendengar…'),true);hidePanel(true);
    const r=await startRecording({onAutoStop:()=>{if(rc===r)finishRecorded()}});
    if(seq!==listenSeq){r.cancel();return}
    rc=r;
   }catch(e){dbg('rec: error '+(e&&e.name));setOrb('idle');startHints();rc=null;
    if(e&&(e.name==='NotAllowedError'||e.name==='SecurityError')){S.micBlocked=true;openCmd(NOMIC())}else heardNothing()}
  }
  async function finishRecorded(){
   const r=rc;if(!r)return;rc=null;
   setOrb('processing');setHint(L('Understanding…','Memproses…'),true);
   const out=await r.stop();dbg('rec: stopped, heard='+out.heard+', '+Math.round(out.blob.size/1024)+' KB');
   if(!out.heard||!out.blob.size){setOrb('idle');startHints();return heardNothing()}
   const hint=['open home','open stock','open freshness','how much is left',...P.slice(0,20).map(p=>p.name)].join(', ').slice(0,300);
   const res=await transcribe(out.blob,S.lang,hint);dbg('stt: '+(res.error||('"'+res.text+'"')));
   setOrb('idle');startHints();
   if(res.error==='limit')return panel({state:L('Voice','Suara'),tone:'bad',title:L('The free daily voice allowance is used up. It resets at 8am. Type your command instead.','Had percuma suara harian dah habis. Ia set semula pukul 8 pagi. Taip arahan anda.'),ttl:7000});
   if(res.error==='unavailable')return panel({state:L('Voice','Suara'),tone:'bad',title:L('Voice is not available right now. Type your command instead.','Suara tidak tersedia sekarang. Taip arahan anda.'),ttl:6000});
   if(res.error)return panel({state:L('Voice','Suara'),tone:'bad',title:L('Could not understand the recording. Try again.','Tak dapat memahami rakaman. Cuba lagi.'),ttl:5000});
   if(!res.text)return heardNothing();
   setHint('“'+res.text+'”',true);
   run(res.text,'voice');
  }
  function listen(){
   if(WHISPER())return listenRecorded();
   if(!SR||S.micBlocked)return openCmd(S.micBlocked?NOMIC():L('This browser has no speech recognition. Type, or tap a phrase.','Pelayar ini tiada pengecaman suara. Taip atau tekan frasa.'));
   const wasSpeaking=speaking,seq=++listenSeq;dbg('tap: listen (speaking='+wasSpeaking+', ios='+IOS+')');
   try{speechSynthesis.cancel()}catch(e){}
   speaking=false;stopRec();
   const begin=()=>{
    if(seq!==listenSeq)return; // tapped again while waiting
    try{
     const me=rec=new SR();me.lang=S.lang==='ms'?'ms-MY':'en-US';me.interimResults=true;me.maxAlternatives=1;
     let final='',got=false;
     const giveUp=()=>{if(rec!==me||got)return;dbg('gave up after 9 s');got=true;stopRec();setOrb('idle');startHints();panel({state:L("Didn't catch that",'Tak dengar'),tone:'bad',title:L('No speech detected. Tap the mic and try again.','Tiada suara dikesan. Tekan mikrofon dan cuba lagi.'),ttl:4000})};
     me.onstart=()=>{dbg('onstart');setOrb('listening');setHint(L('Listening…','Mendengar…'),true);hidePanel(true);clearTimeout(recTimer);recTimer=setTimeout(giveUp,9000)};
     me.onresult=e=>{clearTimeout(recTimer);let t='';for(const r of e.results){t+=r[0].transcript;if(r.isFinal)final=t}dbg('result: '+t+(final?' [final]':''));setHint('“'+t+'”',true)};
     me.onerror=e=>{dbg('error: '+e.error);clearTimeout(recTimer);got=true;setOrb('idle');startHints();
      if(['not-allowed','service-not-allowed','audio-capture'].includes(e.error)){S.micBlocked=true;openCmd(NOMIC())}
      else if(e.error==='no-speech')panel({state:L("Didn't catch that",'Tak dengar'),tone:'bad',title:L('No speech detected. Try again.','Tiada suara dikesan. Cuba lagi.'),ttl:4000});};
     me.onend=()=>{dbg('onend (final='+(final?'yes':'no')+')');clearTimeout(recTimer);if($('#orb').dataset.state==='listening'){setOrb('idle');startHints()}if(final&&!got){got=true;setOrb('processing');setTimeout(()=>{setOrb('idle');run(final,'voice');startHints()},300)}};
     dbg('start()');me.start();
    }catch(err){S.micBlocked=true;openCmd(NOMIC())}
   };
   if(wasSpeaking&&!IOS){setOrb('listening');setHint(L('Listening…','Mendengar…'),true);setTimeout(begin,350)} // let the phone hand the microphone back
   else begin();
  }
  $('#orb').onclick=()=>{
   const st=$('#orb').dataset.state;
   if(st==='listening'&&rc){finishRecorded();return}
   if(st==='listening'){listenSeq++;clearTimeout(recTimer);try{rec&&rec.stop()}catch(e){}clearInterval(typing);setOrb('idle');startHints();return}
   if(st==='idle')listen();
  };

  /* ---- audit ---- */
  function log(text,intent,status){S.audit.unshift({t:new Date(),who:S.role,text,intent,status});}
  const hhmm=d=>d.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'});

  /* ---- language: parse Malay + English, always both ---- */
  const norm=t=>t.toLowerCase().replace(/[.,!?'"“”]/g,' ').replace(/\s+/g,' ').trim();
  const FSYN=[['apple','epal'],['orange','oren'],['banana','pisang'],['watermelon','tembikai'],['papaya','betik'],['mango','mangga'],['grapes','anggur'],['grape','anggur'],['strawberry','strawberi'],['strawberries','strawberi'],['pineapple','nanas'],['guava','jambu']];
  const findItem=t=>{
   for(const [w,key] of FSYN)if(new RegExp('\\b('+w+'s?|'+key+')\\b').test(t)){const p=P.find(x=>{const ws=norm(x.name+' '+(x.en||'')).split(' ');return ws.includes(key)||ws.includes(w)});if(p)return p.id}
   // any other product (a chicken or fish seller, say): match the words of its names; if two products tie, ask instead of guessing
   const words=x=>norm(x||'').split(' ').filter(w=>w.length>2);
   const scored=P.map(p=>{const ws=[...new Set([...words(p.name),...words(p.en)])];return {p,n:ws.filter(w=>new RegExp('\\b'+w+'s?\\b').test(t)).length}}).filter(x=>x.n>0).sort((a,b)=>b.n-a.n);
   if(scored.length&&(scored.length===1||scored[0].n>scored[1].n))return scored[0].p.id;
   return null};
  /* the fruit named in a sentence, in English ("pisang" -> "banana"); tells the photo check what to expect */
  const fruitWord=t=>{for(const [w,key] of FSYN)if(new RegExp('\\b('+w+'s?|'+key+')\\b').test(t))return w.replace(/ies$/,'y').replace(/s$/,'');return ''};
  const NW={setengah:.5,separuh:.5,half:.5,satu:1,one:1,dua:2,two:2,tiga:3,three:3,empat:4,four:4,lima:5,five:5,enam:6,six:6,tujuh:7,seven:7,lapan:8,eight:8,sembilan:9,nine:9,sepuluh:10,ten:10,'dua puluh':20,twenty:20,'tiga puluh':30,thirty:30,'lima puluh':50,fifty:50};
  const UR='(kilogram|kilos|kilo|kg|grams|gram|g|millilitre|ml|litres|litre|liters|liter|l|biji|butir|pcs|pieces|piece|keping)';
  const UM={kilogram:'kg',kilos:'kg',kilo:'kg',kg:'kg',grams:'g',gram:'g',g:'g',millilitre:'ml',ml:'ml',litres:'L',litre:'L',liters:'L',liter:'L',l:'L',biji:'biji',butir:'biji',pcs:'biji',pieces:'biji',piece:'biji',keping:'biji'};
  function findQty(t){
   let n=null,u=null,m=t.match(new RegExp('(\\d+(?:[.,]\\d+)?)\\s*'+UR+'?(?![a-z])'));
   if(m){n=parseFloat(m[1].replace(',','.'));u=m[2]}
   else for(const k of Object.keys(NW).sort((a,b)=>b.length-a.length)){const mm=t.match(new RegExp('\\b'+k+'\\b\\s*'+UR+'?(?![a-z])'));if(mm){n=NW[k];u=mm[2];break}}
   if(n==null)return null;
   u=u?UM[u]:null;if(u==='g'){n/=1000;u='kg'}if(u==='ml'){n/=1000;u='L'}
   return {n,u};
  }
  const V={usage:/\b(guna|digunakan|used|use|potong|keluarkan|pakai|dipakai)\b/,receive:/\b(terima|receive|received|receiving|masuk|tambah|restock|arrived|delivered|delivery|sampai)\b/,order:/\b(order|tempah|pesan|beli|purchase)\b/,waste:/\b(buang|membuang|dibuang|buangkan|campak|waste|wasted|rosak|basi|spoiled|threw|throw|thrown|dumped)\b/};
  const YES=/\b(ya|yes|betul|ok|okay|confirm|setuju|boleh|sahkan|correct)\b/, NO=/\b(tak|tidak|no|batal|cancel|salah|ulang)\b/;
  const NAVR=[['profile',/\b(profile|profil)\b/],['analytics',/\b(analytics|analitik|analisis|analysis|trend|graf|chart|ramalan|forecast)\b/],['home',/\b(utama|home|dashboard|balik)\b/],['stock',/\b(stok|stock|produk|product|inventori|inventory|barang)\b/],['cost',/\b(kos|cost|kewangan|belanja)\b/],
   ['fresh',/\b(segar|fresh|freshness|kesegaran|imbas|scan|sisa|waste)\b/],['ops',/\b(lulus|kelulusan|approve|approval|approvals|tindakan|operasi|operations)\b/],['rules',/\b(rules|automation|settings|tetapan|automasi|peraturan)\b/],['people',/\b(pasukan|team|staf|staff|pembekal|supplier|suppliers|orang|people)\b/],
   ['watch',/\b(live|watch|kamera|camera|cctv|pantau|pantauan|tonton)\b/],['audit',/\b(activity|aktiviti|audit|log|sejarah|history)\b/]];
  const navName=id=>{if(id==='profile')return L('profile','profil');const n=NAVALL.find(x=>x[0]===id);return n?L(n[1],n[2]).toLowerCase():id};
  const INTENT={order:['Order','Order'],usage:['Use stock','Guna stok'],receive:['Receive stock','Terima stok'],waste:['Report waste','Lapor sisa']};

  function stockAnswer(item,text,usedQ){
    const p=prod(item);log(text,L('Stock question','Soalan stok'),L('Answered','Dijawab'));
    if(usedQ){const u=S.use[p.id]||0;return panel({state:L('Answer','Jawapan'),said:text,title:L(`${pn(p)} used today: ${fq(u)} ${U(p.unit)}`,`${pn(p)} digunakan hari ini: ${fq(u)} ${U(p.unit)}`),facts:[[L('usual','biasa'),`${p.avg} ${U(p.unit)}`],[L('balance','baki'),`${fq(p.qty)} ${U(p.unit)}`]],ttl:10000})}
    const low=p.qty<=p.reorder;
    return panel({state:L('Answer','Jawapan'),said:text,tone:low?'warn':'',title:L(`${pn(p)}: ${fq(p.qty)} ${U(p.unit)} left`,`${pn(p)}: baki ${fq(p.qty)} ${U(p.unit)}`),
     speak:L(`${pn(p)}: ${fq(p.qty)} ${U(p.unit)} left. Lasts ${eta(p)}${low?'. This is low.':'.'}`,`${pn(p)}: baki ${fq(p.qty)} ${U(p.unit)}. Cukup untuk ${eta(p)}${low?'. Stok rendah.':'.'}`),
     facts:[[L('lasts about','cukup untuk'),eta(p)],[L('reorder at','order semula pada'),`${p.reorder} ${U(p.unit)}`]],
     chips:low&&isMgr()?[{label:L('Order ','Order ')+suggest(p)+' '+U(p.unit),say:orderSay(p)}]:[{label:L('Open details','Buka butiran'),fn:()=>{S.filter='all';go('stock');setTimeout(()=>openDetail(item),500)}}],ttl:12000});
  }

  /* a question with Cancel / Yes, answerable by tap or by saying betul / batal */
  function ask(o,run){
   panel({...o,persist:true,actions:[{label:o.no||L('Cancel','Batal'),fn:hidePanel},{label:o.yes,kind:'ok',fn:()=>{hidePanel();run()}}],
    html:(o.html||'')+`<span class="say" style="margin-top:12px">${L('or say','atau sebut')} <q>${L('confirm','betul')}</q></span>`});
  }
  /* what voiceIntent.js recognised; false = not ours, let the normal rules read it */
  function doSpecial(c,item,text){
   const k=c.k,p=item&&prod(item),ans=o=>(panel({state:L('Answer','Jawapan'),said:text,ttl:12000,...o}),true);
   const no=msg=>ans({state:L('No access','Tiada akses'),tone:'bad',title:msg,ttl:5000});
   if(k==='itemPrice'){if(!p)return false;log(text,L('Price question','Soalan harga'),L('Answered','Dijawab'));
    return ans(p.price?{title:L(`${pn(p)}: ${rm(p.price)} per ${U(p.unit)}`,`${pn(p)}: ${rm(p.price)} se${p.unit==='kg'?'kilo':U(p.unit)}`),big:rm(p.price)}
     :{tone:'warn',title:L(`${pn(p)} has no selling price yet.`,`${pn(p)} belum ada harga jual.`)})}
   if(k==='itemCost'){if(!p)return false;log(text,L('Cost question','Soalan kos'),L('Answered','Dijawab'));
    if(!canFin()){deny();return true}
    return ans({title:L(`${pn(p)} costs ${rm(p.cost)} per ${U(p.unit)}`,`Kos ${pn(p).toLowerCase()} ${rm(p.cost)} setiap ${U(p.unit)}`),big:rm(p.cost),facts:p.price?[[L('selling price','harga jual'),rm(p.price)]]:[]})}
   if(k==='itemExpiry'){if(!p)return false;log(text,L('Expiry question','Soalan luput'),L('Answered','Dijawab'));
    const b=(p.batches||[]).find(x=>x.exp),n=pn(p);
    if(!(p.qty>0)||p.exp>=999)return ans({title:p.qty>0?L(`${n} has no expiry date recorded.`,`${n} tiada tarikh luput direkod.`):L(`No ${n.toLowerCase()} in stock.`,`Tiada stok ${n.toLowerCase()}.`)});
    return ans({tone:p.exp<=(S.rules.expDays||3)?'warn':'',title:p.exp<=0?L(`${n} expires today`,`${n} luput hari ini`):L(`${n} expires in ${p.exp} day${p.exp===1?'':'s'}`,`${n} luput dalam ${p.exp} hari`),
     facts:b?[[L('date','tarikh'),dayStr(b.exp)],[L('in that batch','dalam kelompok itu'),`${fq(b.qty)} ${U(p.unit)}`]]:[]})}
   if(k==='orderStatus'){log(text,L('Order status','Status order'),L('Answered','Dijawab'));
    const open=S.orders.filter(o=>!o.done&&(!item||o.item===item)),wait=pending().filter(r=>r.kind==='order'&&(!item||r.item===item));
    const name=o=>{const x=prod(o.item||o);return x?`${pn(x)}`:''};
    if(!open.length&&!wait.length)return ans({title:p?L(`No open order for ${pn(p).toLowerCase()}.`,`Tiada order terbuka untuk ${pn(p).toLowerCase()}.`):L('No open orders.','Tiada order terbuka.')});
    return ans({title:open.length?L(`${open.length} order${open.length>1?'s':''} on the way`,`${open.length} order dalam perjalanan`):L('Waiting for approval, not sent yet.','Menunggu kelulusan, belum dihantar.'),
     facts:[...open.slice(0,4).map(o=>[`PO #${o.no}`,`${fq(o.qty)} ${U(prod(o.item).unit)} ${name(o)} · ${o.sup}${o.due?' · '+dayStr(o.due):''}`]),...wait.slice(0,2).map(r=>[L('waiting','menunggu'),`${fq(r.qty)} ${U(prod(r.item).unit)} ${name(r.item)}`])],persist:true})}
   if(k==='receivePO'||k==='cancelPO'){
    if(!isMgr())return no(L('Only admins can receive or cancel an order.','Hanya admin boleh terima atau batalkan order.'));
    const list=S.orders.filter(o=>!o.done&&(c.no?o.no===c.no:!item||o.item===item)),rc=k==='receivePO';
    log(text,rc?L('Receive order','Terima order'):L('Cancel order','Batal order'),list.length===1?L('Awaiting confirmation','Menunggu pengesahan'):L('Answered','Dijawab'));
    if(!list.length)return ans({tone:'warn',title:c.no?L(`No open order #${c.no}.`,`Tiada order #${c.no} yang terbuka.`):L('No open orders.','Tiada order terbuka.')});
    if(list.length>1)return ans({title:L('Which order?','Order yang mana?'),chips:list.slice(0,4).map(o=>({label:`PO #${o.no} ${pn(prod(o.item))}`,say:`${rc?L('receive','terima'):L('cancel','batalkan')} order ${o.no}`})),persist:true});
    const o=list[0],what=`${fq(o.qty)} ${U(prod(o.item).unit)} ${pn(prod(o.item))}`;
    if(!S.live)return ans({title:L('Orders can only be changed on a signed-in account.','Order hanya boleh diubah pada akaun yang log masuk.')});
    if(rc){receiveSheet(o);return true}
    ask({state:`PO #${o.no}`,tone:'warn',said:text,title:L(`Cancel the order for ${what}?`,`Batalkan order ${what}?`),yes:L('Cancel order','Batal order'),no:L('Keep order','Kekalkan')},()=>ppDone(DB.cancelPO(o.poId),L('Order cancelled','Order dibatalkan')));return true}
   if(k==='activity'){log(text,L('Open ','Buka ')+navName('audit'),allowed('audit')?L('Navigated','Navigasi'):L('Not allowed','Tidak dibenarkan'));
    if(!allowed('audit')){deny();return true}
    hidePanel();go('audit');if(S.auditV){S.auditV.filter=c.filter;refresh()}return true}
   if(k==='autonomy'||k==='rule'||k==='expDays'){
    if(!isOwner())return no(L('Only the owner can change the rules.','Hanya pemilik boleh tukar tetapan.'));
    log(text,L('Change rule','Tukar tetapan'),L('Awaiting confirmation','Menunggu pengesahan'));
    const days=[1,2,3,5,7,10,14];
    if(k==='expDays'&&!days.includes(c.days))return ans({tone:'warn',title:L(`Choose ${days.join(', ')} days.`,`Pilih ${days.join(', ')} hari.`)});
    if(k==='autonomy'&&c.level==='auto'){
     if(S.rules.autonomy==='auto')return ans({title:L('Auto-order is already on.','Auto-order sudah dihidupkan.')});
     pickAutonomy('auto');return true}
    const patch=k==='autonomy'?{autonomy:c.level}:k==='expDays'?{expDays:c.days}:{[c.rule]:c.on};
    const NAMES={lowAlert:L('low-stock alerts','amaran stok rendah'),expAlert:L('expiry alerts','amaran luput'),adminFinance:L('admins seeing costs','admin nampak kos')};
    const what=k==='autonomy'?(c.level==='draft'?L('Set reordering to draft orders','Tukar kepada draf order'):L('Set reordering to suggest only','Tukar kepada cadang sahaja'))
     :k==='expDays'?L(`Warn ${c.days} days before expiry`,`Amaran ${c.days} hari sebelum luput`):(c.on?L('Turn on ','Hidupkan '):L('Turn off ','Matikan '))+NAMES[c.rule];
    ask({state:L('Rules','Tetapan'),tone:'warn',said:text,title:what+'?',yes:L('Confirm','Betul')},()=>{setRule(patch);notify('ok',L('Rule saved','Tetapan disimpan'),'')});return true}
   if(k==='logout'){ask({state:L('Log out','Log keluar'),said:text,title:L('Log out now?','Log keluar sekarang?'),yes:L('Log out','Log keluar')},logout);return true}
   if(k==='startCamera'){
    if(S.scene==='fresh'){log(text,L('Start camera','Mula kamera'),L('Done','Dilaksana'));startCam();return true}
    log(text,L('Start camera','Mula kamera'),allowed('watch')?L('Done','Dilaksana'):L('Not allowed','Tidak dibenarkan'));
    if(!allowed('watch')){deny();return true}
    hidePanel();go('watch');S.watch.role==='view'?viewWatch():startWatch(S.watch.id);return true}
   return false;
  }

  /* ---- the open panel, by voice: press a button by saying it, "confirm" / "cancel", or fill in a form ---- */
  function answerPanel(text,t){
   if(!acts.length&&!S.ok)return false;
   const press=a=>{panelEl.classList.add('show');panelEl.hidden=false;if(a.say)speakSim(a.say,'voice');else a.fn();return true};
   const named=acts.find(a=>norm(a.label)===t);
   if(named)return press(named);
   if(!S.ok)return false;
   if(/^(ya|yes|betul|ok|okay|confirm|sahkan|setuju|boleh|correct|save|simpan|add|tambah)$/.test(t)){log(text,L('Confirm','Sahkan'),L('Done','Dilaksana'));return press(S.ok)}
   if(/^(batal|cancel|tak|tidak|no|jangan)$/.test(t)){log(text,L('Cancel','Batal'),L('Cancelled','Dibatalkan'));S.ok=null;acts=[];cancelDraft();return true}
   return fillForm(text);
  }
  const FIELDS=[[['name','title'],'name|nama|title|tajuk'],[['contact'],'contact person|contact|orang'],[['phone'],'phone number|phone|telefon|nombor'],[['lead'],'delivery days|delivery time|lead|penghantaran'],
   [['reorder'],'reorder level|reorder|paras'],[['shelf'],'shelf life|hayat'],[['price'],'selling price|price|harga jual|harga'],[['cost','rc-cost'],'unit cost|cost|kos'],[['stock'],'opening stock|stok permulaan'],
   [['qty','rc-qty'],'quantity|qty|kuantiti|arrived|sampai'],[['expiry','rc-exp','due'],'expiry date|expiry|expires|luput|due date|due|tarikh'],[['vendor'],'supplier|pembekal'],[['item'],'item|barang'],[['unit'],'unit'],[['who'],'for|untuk'],[['prio'],'priority|keutamaan']];
  function fillForm(text){
   if(!$('#panel .fm'))return false;
   const box=id=>$('#fm-'+id)||(id==='rc-qty'?$('#rc-qty'):null);
   const set=(el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));panelEl.classList.add('show');panelEl.hidden=false;
    el.scrollIntoView({block:'nearest'});log(text,L('Fill in form','Isi borang'),L('Done','Dilaksana'));return true};
   const clean=text.replace(/[.!?]+$/,'');
   for(const [ids,words] of FIELDS){
    const m=clean.match(new RegExp('^(?:set |tukar )?(?:'+words+')\\b\\s*(?:is |ialah |to |jadi |:)?\\s*(.+)$','i'));if(!m)continue;
    const el=ids.map(box).find(Boolean);if(!el)continue;
    const v=m[1].trim(),n=findQty(norm(v));
    if(el.tagName==='SELECT'){const o=[...el.options].find(o=>norm(o.textContent).includes(norm(v)));return o?set(el,o.value):false}
    if(el.type==='tel')return set(el,v.replace(/[^\d+]/g,''));
    if(el.type==='date'){const days=/tomorrow|esok/i.test(v)?1:n&&/day|hari/i.test(v)?n.n:null;return days?set(el,DB.addDays(new Date().toLocaleDateString('en-CA'),days)):false}
    if(el.type==='number'){const d=v.match(/\d+(?:\.\d+)?/);return d?set(el,d[0]):n?set(el,String(n.n)):false}
    return set(el,v.charAt(0).toUpperCase()+v.slice(1));
   }
   /* stock count: "guava 5" */
   const it=findItem(norm(text)),q=findQty(norm(text)),el=it&&q&&$('#fm-c-'+prod(it).dbId);
   return el?set(el,String(q.n)):false;
  }

  /* which of these did the sentence name? most matching words wins, a tie means none */
  function named(list,t,label){
   const sc=list.map(x=>({x,n:norm(label(x)).split(' ').filter(w=>w.length>2&&t.split(' ').includes(w)).length})).filter(y=>y.n).sort((a,b)=>b.n-a.n);
   return sc.length&&(sc.length===1||sc[0].n>sc[1].n)?sc[0].x:null;
  }

  function doAction(c,item,text,t){
   const a=c.a,p=item&&prod(item);
   const note=(title,o)=>(panel({state:L('Answer','Jawapan'),said:text,title,ttl:9000,...o}),true);
   const logIt=(en,ms)=>log(text,L(en,ms),L('Done','Dilaksana'));
   const only=(ok,en,ms)=>{if(ok)return true;note(L(en,ms),{state:L('No access','Tiada akses'),tone:'bad'});return false};
   const mgr=()=>only(isMgr(),'Only admins can do that.','Hanya admin boleh buat itu.');
   const own=()=>only(isOwner(),'Only the owner can do that.','Hanya pemilik boleh buat itu.');
   /* go to the page, then press its button; wait a moment for data that is still loading */
   const press=(scene,sel,missing,times=1)=>{
    if(!allowed(scene)){deny();return true}
    hidePanel();if(S.scene!==scene)go(scene);
    let tries=0;const tap=()=>{const el=$(sel);
     if(el&&!el.disabled){el.click();if(--times>0)setTimeout(tap,60);return}
     if(!el&&tries++<20)return setTimeout(tap,150);
     note(missing||L('That is not available right now.','Itu tidak tersedia sekarang.'),{tone:'warn'})};
    tap();return true};
   const form=(act,fill)=>{if(!S.live)return note(L('This needs a signed-in account.','Ini perlukan akaun yang log masuk.'));hidePanel();closeDrawer();ppAct(act);
    for(const [id,v] of Object.entries(fill||{})){const el=$('#fm-'+id);if(el&&v!=null&&v!=='')el.value=id==='name'||id==='title'?String(v).charAt(0).toUpperCase()+String(v).slice(1):String(v)}return true};
   const which=(list,label,sayFor,title)=>note(title,{chips:list.slice(0,6).map(x=>({label:label(x),say:sayFor(x)})),persist:true});

   if(a==='help'){logIt('Help','Bantuan');showHelp(t);return true}
   if(a==='photo'){logIt('Change photo','Tukar gambar');go('profile');if(!photosReady())return true; // browsers only open the file chooser from a real tap
    return note(L('Tap to choose a photo.','Tekan untuk pilih gambar.'),{persist:true,actions:[{label:L('Choose a photo','Pilih gambar'),kind:'ok',fn:()=>{hidePanel();pickPhoto(c.kind)}}]})}
   if(a==='viewProfile'){const m=named((S.team||[]).filter(x=>!S.me||x.id!==S.me.id),t,x=>x.name)||(S.team||[]).find(x=>x.username&&t.includes(x.username));if(!m)return false;logIt('View profile','Lihat profil');openMember(m.id);return true}
   if(a==='editName'){logIt('Change name','Tukar nama');go('profile');editName();return true}
   if(a==='pushRule'){if(S.role!=='owner')return deny(),true;if(S.rules[c.key]===c.on)return note(L('It is already set that way.','Memang sudah begitu.'));
    return press('rules',`#stage [data-rule="${c.key}"]`)}
   if(a==='push'){logIt('Phone notifications','Notifikasi telefon');S.pfTab='set';go('profile');refresh();
    if(!c.on){setPush(false);return true}
    Push.state().then(s=>{S.push=s;refresh();
      if(s==='unsupported'||s==='blocked')return note(s==='blocked'?L('Allow notifications in your phone settings first.','Benarkan notifikasi dalam tetapan telefon dulu.'):L('Add SmartStock to your Home Screen first.','Tambah SmartStock ke Home Screen dulu.'),{tone:'warn'});
      if(Notification.permission==='granted')return setPush(true); // a voice command is not a tap: the first time needs a button
      note(L('Tap to allow notifications.','Tekan untuk benarkan notifikasi.'),{persist:true,actions:[{label:L('Turn on','Hidupkan'),kind:'ok',fn:()=>{hidePanel();setPush(true)}}]})});
    return true}
   if(a==='close'){hidePanel();closeDrawer();closeMenu();S.draft=null;return true}
   if(a==='notes'){logIt('Notifications','Notifikasi');showNotes();return true}

   if(a==='addTask'){if(!mgr())return true;logIt('Add task','Tambah tugas');return form('addtask',{title:c.title})}
   if(a==='delTask'||a==='doneTask'){
    const open=S.tasks.filter(x=>a==='delTask'?x.kind==='manual':!x.done),k=named(open,t,taskText)||(open.length===1&&/\b(task|tugas)\b/.test(t)?open[0]:null);
    if(a==='delTask'){if(!mgr())return true;
     if(!open.length)return note(L('No task of your own to remove.','Tiada tugas sendiri untuk dibuang.'));
     if(!k)return which(open,taskText,x=>L('delete the task ','buang tugas ')+taskText(x),L('Which task?','Tugas yang mana?'));
     logIt('Remove task','Buang tugas');return form('deltask:'+k.id)}
    if(!k)return /\b(task|tugas|mark|tandakan)\b/.test(t)&&open.length?which(open,taskText,x=>L('mark done ','tandakan siap ')+taskText(x),L('Which task is done?','Tugas mana yang siap?')):false;
    logIt('Complete task','Siapkan tugas');k.done=true;refresh();dbw(()=>DB.completeTask(k.id,true));return note(L('Task done.','Tugas siap.'),{tone:'ok'})}
   if(a==='showTasks'){logIt('Show tasks','Tunjuk tugas');if(S.role==='staff'){go('home');return true}S.tasksAll=true;go('home');refresh();
    setTimeout(()=>{const el=$('#stage .tasks');if(el)el.scrollIntoView({behavior:'smooth',block:'center'});else note(S.tasks.length?L(`${S.tasks.filter(x=>!x.done).length} tasks open`,`${S.tasks.filter(x=>!x.done).length} tugas belum siap`):L('No tasks right now.','Tiada tugas sekarang.'),{facts:S.tasks.slice(0,4).map(x=>[x.done?L('done','siap'):L('open','belum'),taskText(x)]),persist:true})},60);return true}

   if(a==='fixAll'){if(!mgr())return true;logIt('Fix everything','Selesaikan semua');return press('home','#stage [data-pl="fix"]')}
   if(a==='play'){if(!mgr())return true;logIt('Play forecast','Main ramalan');return press('home','#stage [data-pl="play"]')}

   if(a==='phone'){const v=named(S.vendors||[],t,x=>x.name);if(!v)return false;if(!mgr())return true;
    return note(v.phone?`${v.name}: ${v.phone}`:L(`${v.name} has no phone number yet.`,`${v.name} belum ada nombor telefon.`),{persist:true,facts:v.contact?[[L('contact','orang'),v.contact]]:[]})}
   if(a==='supplierOf'){if(!p)return false;const v=(S.vendors||[]).find(x=>String(x.id)===String(p.supId));
    return note(p.supId?L(`${pn(p)} comes from ${p.sup}`,`${pn(p)} daripada ${p.sup}`):L(`${pn(p)} has no supplier yet.`,`${pn(p)} belum ada pembekal.`),{persist:true,facts:v&&v.phone&&isMgr()?[[L('phone','telefon'),v.phone]]:[]})}
   if(a==='addSupplier'){if(!mgr())return true;logIt('Add supplier','Tambah pembekal');return form('addsup',{name:c.name})}
   if(a==='editSupplier'||a==='delSupplier'){if(!mgr())return true;const v=named(S.vendors||[],t,x=>x.name),del=a==='delSupplier';
    if(!v)return which(S.vendors||[],x=>x.name,x=>(del?L('remove supplier ','buang pembekal '):L('edit supplier ','edit pembekal '))+x.name,L('Which supplier?','Pembekal yang mana?'));
    logIt(del?'Remove supplier':'Edit supplier',del?'Buang pembekal':'Edit pembekal');return form((del?'delsup:':'editsup:')+v.id)}

   if(a==='invite'){if(!mgr())return true;if(c.role==='admin'&&!own())return true;logIt('Invite','Jemput');form('invite');
    if(c.role){const b=acts.find(x=>norm(x.label)===(c.role==='admin'?'admin':norm(L('Staff','Staf'))));if(b)b.fn()}return true}
   if(a==='member'){const m=named((S.team||[]).filter(x=>!S.me||x.id!==S.me.id),t,x=>x.name);if(!m)return false;if(!own())return true;
    const role=c.role||m.role,active=c.active===undefined?m.active:c.active;
    logIt('Change member','Tukar ahli');ask({state:L('People','Orang'),tone:'warn',said:text,yes:L('Confirm','Betul'),
     title:c.role?L(`Make ${m.name} ${roleName(role).toLowerCase()}?`,`Jadikan ${m.name} ${roleName(role).toLowerCase()}?`):active?L(`Reactivate ${m.name}?`,`Aktifkan semula ${m.name}?`):L(`Deactivate ${m.name}?`,`Nyahaktifkan ${m.name}?`)},
     ()=>ppDone(DB.setMember(m.id,role,active),L('Updated','Dikemas kini')));return true}

   if(a==='manage'){if(!mgr())return true;logIt('Manage items','Urus item');return form('manage')}
   if(a==='addItem'){if(!mgr())return true;logIt('Add item','Tambah item');return form('addprod',{name:c.name})}
   if(a==='editItem'||a==='delItem'||a==='setPrice'){if(!p)return false;if(!mgr())return true;
    logIt(a==='delItem'?'Remove item':'Edit item',a==='delItem'?'Buang item':'Edit item');return form((a==='delItem'?'delprod:':'editprod:')+p.id,a==='setPrice'?{price:c.price}:null)}
   if(a==='writeOff'){if(!mgr())return true;if(!(S.expired&&S.expired.n))return note(L('Nothing has expired.','Tiada stok yang luput.'));logIt('Write off','Tulis-off');return form('wexp')}
   if(a==='count'){if(!mgr())return true;logIt('Stock count','Kiraan stok');return form('count',p&&findQty(t)?{['c-'+p.dbId]:findQty(t).n}:null)}
   if(a==='receiveForm'){logIt('Receive form','Borang terima');return form(item?'recv:'+item:'recv')}

   if(a==='scan'||a==='snap'){logIt('Scan','Imbas');const F=S.fresh,fw=fruitWord(t);if(fw)F.expect=fw;
    if(S.scene==='fresh'&&F.stream){hidePanel();snap();return true}
    hidePanel();if(S.scene!=='fresh')go('fresh');setTimeout(()=>scan(true),600);return true}
   if(a==='upload'){logIt('Upload photo','Muat naik gambar');go('fresh'); // browsers only open the file chooser from a real tap
    return note(L('Tap to choose a photo.','Tekan untuk pilih gambar.'),{persist:true,actions:[{label:L('Choose a photo','Pilih gambar'),kind:'ok',fn:()=>{hidePanel();stopCam();photoInput.click()}}]})}
   const scanFirst=L('Scan a fruit first.','Imbas buah dahulu.');
   if(a==='clearScan')return press('fresh','#stage [data-clear]',L('There is no result to clear.','Tiada keputusan untuk dipadam.'));
   if(a==='scanStockIn'){logIt('Stock in from scan','Stok masuk dari scan');return press('fresh','#stage [data-stockin],#stage [data-stock-g]',scanFirst)}
   if(a==='scanWaste'){logIt('Waste from scan','Sisa dari scan');return press('fresh','#stage [data-waste],#stage [data-waste-g]',L('No spoiled fruit in a scan yet.','Belum ada buah rosak dalam imbasan.'))}
   if(a==='pieces'){const w=S.fresh.res&&S.fresh.res.weight;if(S.scene!=='fresh'||!w)return note(scanFirst,{tone:'warn'});
    if(c.n<1||c.n>50)return note(L('Say 1 to 50 pieces.','Sebut 1 hingga 50 biji.'),{tone:'warn'});
    const d=c.n-w.count;return d?press('fresh',`#stage [data-pieces="${d>0?1:-1}"]`,null,Math.abs(d)):true}

   if(a==='cameraOff'){logIt('Stop camera','Tutup kamera');if(S.scene==='fresh'){stopCam();refresh()}else{stopWatch();if(S.scene==='watch')refresh()}return note(L('Camera off.','Kamera ditutup.'),{tone:'ok',ttl:3000})}
   if(a==='detect'||a==='watchRole'||a==='disconnect'||a==='connect'||a==='shelfCount'){
    if(!allowed('watch')){deny();return true}
    const W=S.watch,D=W.det;
    if(a==='shelfCount'){const s=D.on&&D.shelf.steady;if(!s)return note(L('Start detecting first, then ask again.','Mula pengesanan dahulu, lepas tu tanya lagi.'),{tone:'warn'});
     const l=Object.entries(s).filter(([,n])=>n>0);return note(l.length?l.map(([n,v])=>`${v} ${n}`).join(', '):L('No fruit on the shelf.','Tiada buah atas rak.'))}
    if(S.scene!=='watch'){hidePanel();go('watch')}
    if(a==='watchRole'){logIt('Camera mode','Mod kamera');stopWatch();W.err='';W.role=c.role;refresh();return true}
    if(a==='disconnect'){stopWatch();refresh();return true}
    if(a==='connect'){viewWatch();return true}
    logIt(c.on?'Start detecting':'Stop detecting',c.on?'Mula pengesanan':'Henti pengesanan');
    if(c.on===D.on)return true;
    if(c.on&&!W.stream){W.role='cam';startWatch(W.id).then(()=>{if(W.stream)setTimeout(toggleDetect,800)});return true}
    toggleDetect();return true}

   if(a==='csv')return press('audit','#stage a[download]',L('Nothing in this period to download.','Tiada apa untuk dimuat turun.'));
   if(a==='more')return press('audit','#stage [data-alimit]',L('Everything is already showing.','Semua sudah dipaparkan.'));
   if(a==='day'){const d=new Date();d.setDate(d.getDate()-c.back);const k=dayKey(d);
    if(!allowed('audit')){deny();return true}
    logIt('Activity','Aktiviti');hidePanel();if(S.scene!=='audit')go('audit');const A=S.auditV;if(A){A.period='day';A.date=k;A.limit=30;loadAudit(false);refresh()}return true}
   if(a==='calendar'&&S.scene==='audit'&&S.auditV&&S.auditV.cal&&!/\b(close|hide|tutup|sorok)\b/.test(t))return true; // already open
   if(a==='calendar')return press('audit','#stage [data-acal]');
   if(a==='period')return press('audit',`#stage [data-aperiod="${c.period}"]`);
   if(a==='range'){
    if(/\b(cost|kos)\b/.test(t)||S.scene==='cost')return press('cost',`#stage [data-range="${c.n}"]`,L('Cost shows 7 or 30 days.','Kos papar 7 atau 30 hari.'));
    if(S.scene==='audit')return press('audit',`#stage [data-aperiod="${c.n>7?'month':'week'}"]`);
    logIt('Range','Julat');return press('analytics',`#stage [data-an-range="${c.n}"]`,L('Analytics shows 7, 30 or 60 days.','Analitik papar 7, 30 atau 60 hari.'))}
   if(a==='metric'){logIt('Chart','Carta');return press('analytics',`#stage [data-an-metric="${c.metric}"]`)}
   if(a==='toggle'){if(!allowed('analytics')){deny();return true}logIt('Chart','Carta');S.an[c.key]=c.on;hidePanel();S.scene==='analytics'?refresh():go('analytics');return true}
   if(a==='focus'||a==='allItems'){if(a==='focus'&&!p)return false;if(!allowed('analytics')){if(a==='allItems')return false;deny();return true}
    logIt('Analytics','Analitik');S.an.cat=a==='focus'?p.id:null;hidePanel();S.scene==='analytics'?refresh():go('analytics');return true}

   if(a==='limit'){if(!own())return true;const max={limit:100,autoLimit:1000,autoCap:5000}[c.key];
    if(c.n>max)return note(L(`The most is RM ${max}.`,`Paling banyak RM ${max}.`),{tone:'warn'});
    const what={limit:L('write-off limit','had tulis-off'),autoLimit:L('largest auto order','order auto terbesar'),autoCap:L('daily spending cap','had belanja harian')}[c.key];
    logIt('Change rule','Tukar tetapan');ask({state:L('Rules','Tetapan'),tone:'warn',said:text,title:L(`Set the ${what} to RM ${c.n}?`,`Tukar ${what} kepada RM ${c.n}?`),yes:L('Confirm','Betul')},()=>{setRule({[c.key]:c.n});notify('ok',L('Rule saved','Tetapan disimpan'),'')});return true}
   if(a==='switch'){if(!own())return true;const what={confirm:L('confirm before recording','sahkan sebelum rekod'),anomaly:L('unusual usage flag','tanda penggunaan luar biasa')}[c.key];
    logIt('Change rule','Tukar tetapan');ask({state:L('Rules','Tetapan'),tone:'warn',said:text,title:(c.on?L('Turn on ','Hidupkan '):L('Turn off ','Matikan '))+what+'?',yes:L('Confirm','Betul')},()=>{setRule({[c.key]:c.on});notify('ok',L('Rule saved','Tetapan disimpan'),'')});return true}
   if(a==='resetDemo'){if(!own())return true;if(!(S.me&&S.me.isDemo))return note(L('Reset is only for the demo company.','Reset hanya untuk syarikat demo.'),{tone:'warn'});logIt('Reset demo','Reset demo');return form('resetdemo')}
   return false;
  }

  /* what can I say: this page first, other pages one tap away; only what this role may do */
  function showHelp(t){
   const PAGE={profile:['Profile','Profil'],home:['Home','Utama'],stock:['Stock','Stok'],fresh:['Freshness','Kesegaran'],watch:['Live Watch','Live Watch'],ops:['Approvals','Kelulusan'],people:['People','Orang'],analytics:['Analytics','Analitik'],cost:['Cost','Kos'],audit:['Activity','Aktiviti'],rules:['Rules','Tetapan']};
   const can=who=>!who||(who==='m'?isMgr():isOwner());
   const asked=NAVR.find(([sc,re])=>HELP[sc]&&re.test(t)),sc=asked&&allowed(asked[0])?asked[0]:(HELP[S.scene]&&allowed(S.scene)?S.scene:'home');
   const lines=[...HELP[sc],...(sc==='home'?HELP.any:[])].filter(x=>can(x[2])).map(x=>liveHint(x[S.lang==='ms'?1:0]).replace(/^./,c=>c.toUpperCase()));
   const others=Object.keys(PAGE).filter(k=>k!==sc&&allowed(k)&&HELP[k].some(x=>can(x[2])));
   panel({state:L('What you can say','Apa boleh cakap'),title:L(...PAGE[sc]),persist:true,
    chips:[...lines.map(x=>({label:x,say:x,cls:'line'})),...others.map((k,i)=>({label:L(...PAGE[k]),say:L('help ','bantuan ')+L(...PAGE[k]).toLowerCase(),head:i?'':L('Other pages','Page lain')}))]});
  }

  function run(raw,src){
   const text=raw.trim();if(!text)return;const t=norm(text);
   S.speakNext=src==='voice';
   if(!S.draft){if(answerPanel(text,t))return;S.ok=null;acts=[]} // any other command drops the open panel
   const d=S.draft;
   if(d){
    if(d.awaiting==='confirm'){if(YES.test(t)){log(text,L('Confirm','Sahkan'),L('Done','Dilaksana'));return commit()}if(NO.test(t)){log(text,L('Cancel','Batal'),L('Cancelled','Dibatalkan'));return cancelDraft()}}
    else if(d.awaiting==='item'){const it=findItem(t);if(it){d.item=it;log(text,L('Pick item','Pilih item'),L('Accepted','Diterima'));return advance()}}
    else if(d.awaiting==='qty'){const q=findQty(t);if(q){d.qty=q.n;d.u=q.u;log(text,L('Pick quantity','Pilih kuantiti'),L('Accepted','Diterima'));return advance()}}
    S.draft=null;
   }
   const item=findItem(t), q=findQty(t), navVerb=/\b(buka|open|pergi|go|tunjuk|show)\b/.test(t);
   // settings by voice: language, spoken replies
   if(/\b(tukar|switch|change|ubah)\b/.test(t)&&/\b(bahasa|language)\b/.test(t)){
    const to=/\b(inggeris|english)\b/.test(t)?'en':/\b(melayu|malay|bm)\b/.test(t)?'ms':(S.lang==='ms'?'en':'ms');
    log(text,L('Change language','Tukar bahasa'),L('Done','Dilaksana'));setLang(to);S.speakNext=true;
    return panel({state:L('Language','Bahasa'),tone:'ok',title:L('Switched to English.','Bertukar ke Bahasa Melayu.'),ttl:3000});
   }
   if(/\b(mute|senyap|diam|voice off|unmute|voice on|buka suara)\b/.test(t)){
    const on=/\b(unmute|voice on|buka suara)\b/.test(t);S.voiceOut=on;try{localStorage.setItem('ss-voice-out',on?'on':'off')}catch(e){}
    log(text,L('Spoken replies','Jawapan bersuara'),L('Done','Dilaksana'));S.speakNext=on;
    return panel({state:L('Voice','Suara'),tone:'ok',title:on?L('Spoken replies are on.','Jawapan bersuara dihidupkan.'):L('Spoken replies are off.','Jawapan bersuara dimatikan.'),ttl:3000});
   }
   const sp=special(t);
   if(sp&&doSpecial(sp,item,text))return;
   const ac=action(t);
   if(ac&&doAction(ac,item,text,t))return;
   // question: what should we order
   if(!item&&!q&&/\b(perlu|patut|kena|should|need|what to|apa nak)\b/.test(t)&&/\b(beli|dibeli|membeli|order|diorder|tempah|ditempah|buy|purchase|reorder)\b/.test(t)){
    const low=P.filter(p=>p.qty<=p.reorder).sort((a,b)=>runDays(a)-runDays(b));
    log(text,L('What to order','Apa perlu order'),L('Answered','Dijawab'));
    if(!low.length)return panel({state:L('Answer','Jawapan'),said:text,title:L('Nothing needs ordering right now.','Tiada apa perlu diorder sekarang.'),ttl:8000});
    return panel({state:L('Answer','Jawapan'),said:text,title:L(`${low.length} item${low.length>1?'s':''} to order soon`,`${low.length} item perlu diorder`),
     speak:L(`Order soon: ${low.map(p=>`${pn(p)}, ${suggest(p)} ${U(p.unit)}`).join('. ')}.`,`Perlu order: ${low.map(p=>`${pn(p)}, ${suggest(p)} ${U(p.unit)}`).join('. ')}.`),
     facts:low.slice(0,4).map(p=>[pn(p),`${suggest(p)} ${U(p.unit)}`]),chips:low.slice(0,3).map(p=>({label:L('Order ','Order ')+pn(p),say:orderSay(p)})),persist:true});
   }
   // question: how much is left / how much did we use
   if(item&&!q&&/\b(berapa|how much|how many|baki|left|remaining|tinggal|lagi)\b/.test(t)&&!V.waste.test(t)&&!V.receive.test(t)&&!V.order.test(t))return stockAnswer(item,text,V.usage.test(t));
   // recipe target: "I need 500 g banana for a cake" / "perlu 500 gram pisang untuk kek" -> open the camera with a target
   if(q&&q.u==='kg'&&/\b(need|needs|perlu|recipe|resipi|untuk buat|nak buat|to make|for a|for the)\b/.test(t)&&!V.receive.test(t)&&!V.order.test(t)&&!V.waste.test(t)&&!V.usage.test(t)){
    const fw=fruitWord(t);
    if(item||fw){
     const F=S.fresh;F.target={kg:q.n,item,fruit:fw||(item?norm(prod(item).en||prod(item).name):'')};F.expect=fw;F.res=null;
     log(text,L('Recipe target','Sasaran resipi'),L('Set','Ditetapkan'));go('fresh');
     return panel({state:L('Recipe target','Sasaran resipi'),tone:'ok',said:text,title:L(`Target ${Math.round(q.n*1000)} g ${F.target.fruit}. Tap Scan and take the photo.`,`Sasaran ${Math.round(q.n*1000)} g ${F.target.fruit}. Tekan Imbas dan ambil gambar.`),ttl:9000});
    }
   }
   // transactions
   for(const k of ['order','usage','receive','waste']){
    if(V[k].test(t)&&(item||q||k==='order')){
     log(text,L(...INTENT[k]),L('Awaiting confirmation','Menunggu pengesahan'));
     return startDraft(k,item,q?q.n:null,q?q.u:null,text);
    }
   }
   // approvals
   if(!navVerb&&/\b(lulus|luluskan|approve|approved)\b/.test(t)&&pending().length||/\b(tolak|reject|decline)\b/.test(t)){
    const ok=!/\b(tolak|reject|decline)\b/.test(t),r=pending()[0];log(text,ok?L('Approve','Lulus'):L('Reject','Tolak'),isMgr()?L('Awaiting confirmation','Menunggu pengesahan'):L('Not allowed','Tidak dibenarkan'));
    if(!isMgr()||!r)return decide(ok,text);
    return ask({state:ok?L('Approve','Lulus'):L('Reject','Tolak'),tone:'warn',said:text,title:(ok?L('Approve: ','Lulus: '):L('Reject: ','Tolak: '))+reqTitle(r)+'?',yes:ok?L('Approve','Lulus'):L('Reject','Tolak')},()=>decide(ok,text));
   }
   // questions
   if(/\b(nilai|worth|value)\b/.test(t)&&/\b(stok|stock|inventori|inventory)\b/.test(t)){
    log(text,L('Stock value question','Soalan nilai stok'),L('Answered','Dijawab'));
    if(!canFin())return deny();
    return panel({state:L('Answer','Jawapan'),said:text,title:L('Stock value right now','Nilai stok sekarang'),big:rm0(stockValue()),facts:[[L('items','item'),String(P.length)],[L('method','kaedah'),L('balance × unit cost','baki × kos seunit')]],chips:[{label:L('Open stock','Buka stok'),say:L('Open stock','Buka stok')}]});
   }
   if(/\b(kenapa|mengapa|why)\b/.test(t)&&/\b(kos|cost|costs)\b/.test(t)){
    log(text,L('Cost question','Soalan kos'),L('Answered','Dijawab'));if(!canFin())return deny();
    const dr=P.map(p=>({p,x:((S.use[p.id]||0)-p.avg)*p.cost})).sort((a,b)=>b.x-a.x)[0], pct=costAvg()>0?Math.round((costToday()/costAvg()-1)*100):0;
    if(!dr)return panel({state:L('Answer','Jawapan'),said:text,title:L('No items yet','Tiada item lagi')});
    if(dr.x<=0)return panel({state:L('Answer','Jawapan'),said:text,title:L('No item is above its usual use today.','Tiada item diguna lebih daripada biasa hari ini.'),chips:[{label:L('Open cost','Buka kos'),say:L('Open cost','Buka kos')}],ttl:9000});
    return panel({state:L('Answer','Jawapan'),said:text,title:L(`${pn(dr.p)} pushes cost up the most`,`${pn(dr.p)} paling menaikkan kos`),big:'+'+rm0(dr.x),facts:[[L('used today','guna hari ini'),`${fq(S.use[dr.p.id]||0)} ${U(dr.p.unit)}`],[L('usual','biasa'),`${dr.p.avg} ${U(dr.p.unit)}`],[L('total cost','jumlah kos'),`${pct>=0?'+':''}${pct}%`]],chips:[{label:L('Open cost','Buka kos'),say:L('Open cost','Buka kos')}],ttl:14000});
   }
   if(item&&!V.usage.test(t)&&/\b(bila|when|habis|run out|runs out|lama|how long)\b/.test(t)){
    const p=prod(item);log(text,L('Stock forecast','Ramalan stok'),L('Answered','Dijawab'));
    return panel({state:L('Estimate','Anggaran'),said:text,title:L(`${pn(p)} will last`,`${pn(p)} cukup untuk`),big:eta(p),facts:[[L('balance','baki'),`${fq(p.qty)} ${U(p.unit)}`],[L('average use','purata guna'),`${p.avg} ${U(p.unit)}/${L('day','hari')}`],[L('based on','asas'),L('14 days of sample data','14 hari data contoh')]],body:L('Estimated from average use, not guaranteed.','Anggaran dari purata guna, bukan jaminan.'),chips:S.role==='admin'?[{label:`Order ${suggest(p)} ${U(p.unit)}`,say:orderSay(p)}]:[],ttl:14000});
   }
   if(/\b(ringkasan|briefing|summary|brief)\b/.test(t)||(/\b(macam mana|bagaimana|how is|how are|how s|status)\b/.test(t)&&/\b(stok|stock)\b/.test(t))){log(text,L('Daily briefing','Ringkasan harian'),L('Answered','Dijawab'));go('home');return setTimeout(speakBrief,700)}
   // filters
   if(/\b(expire|expires|expiry|expiring|luput|tamat tempoh|hampir tamat)\b/.test(t)){log(text,L('Filter expiring','Tapis hampir luput'),L('Navigated','Navigasi'));S.filter='exp';return go('stock')}
   if(/\b(rendah|low|hampir habis|kurang|nak habis)\b/.test(t)){log(text,L('Filter low stock','Tapis stok rendah'),L('Navigated','Navigasi'));S.filter='low';return go('stock')}
   // navigation
   for(const [sc,re] of NAVR){
    if(re.test(t)){
     if(!allowed(sc)){log(text,L('Open ','Buka ')+navName(sc),L('Not allowed','Tidak dibenarkan'));return deny()}
     log(text,L('Open ','Buka ')+navName(sc),L('Navigated','Navigasi'));if(sc==='stock')S.filter='all';
     const auto=sc==='fresh'&&/\b(imbas|scan)\b/.test(t);if(sc==='fresh'&&fruitWord(t))S.fresh.expect=fruitWord(t);if(src==='voice')say(L('Opening ','Membuka ')+navName(sc));
     go(sc);if(auto)setTimeout(()=>scan(true),900);return;
    }
   }
   const detail=()=>{log(text,L('Item details','Butiran item'),L('Navigated','Navigasi'));S.filter='all';go('stock');setTimeout(()=>openDetail(item),500)};
   if(item){if(S.live&&!S.draft&&t.split(' ').length>3)return askLlm(text,detail);return detail()}
   if(S.live&&!S.draft)return askLlm(text);
   notUnderstood(text);
  }
  function notUnderstood(text){
   log(text,L('Not understood','Tidak faham'),L('Not understood','Tidak difahami'));
   panel({state:L('Not sure','Saya tak pasti'),tone:'bad',speak:L('Sorry, I did not catch that. Try one of these.','Maaf, saya tak faham. Cuba salah satu ini.'),said:text,title:L('Try one of these:','Cuba salah satu ini:'),chips:examples().slice(0,4).map(x=>({label:x,say:x})),ttl:12000});
  }

  /* ---- when the word rules do not understand: ask the Worker (an LLM that reads this company's own product list) ---- */
  let llmSeq=0;
  async function askLlm(text,onFail){
   const fail=()=>onFail?(hidePanel(),onFail()):notUnderstood(text);
   const my=++llmSeq;
   panel({state:L('Working it out','Sedang faham'),title:L('One moment…','Sebentar…'),speak:false,persist:true});
   const it=await understand(text,P,S.lang);
   if(my!==llmSeq)return; // a newer command took over
   if(!it)return fail();
   const p=it.item_id?P.find(x=>String(x.id)===String(it.item_id)):null;
   if(['usage','receive','order','waste'].includes(it.intent)){
    log(text,L(...INTENT[it.intent]),L('Awaiting confirmation','Menunggu pengesahan'));
    return startDraft(it.intent,p?p.id:null,it.qty,p&&it.unit===p.unit?it.unit:null,text);
   }
   if(it.intent==='stock_question'&&p)return stockAnswer(p.id,text,false);
   if(it.intent==='navigate'&&it.screen){
    if(!allowed(it.screen)){log(text,L('Open ','Buka ')+navName(it.screen),L('Not allowed','Tidak dibenarkan'));return deny()}
    log(text,L('Open ','Buka ')+navName(it.screen),L('Navigated','Navigasi'));hidePanel();
    if(it.screen==='stock')S.filter='all';go(it.screen);return;
   }
   if(it.intent==='briefing'){log(text,L('Daily briefing','Ringkasan harian'),L('Answered','Dijawab'));hidePanel();go('home');return setTimeout(speakBrief,700)}
   fail();
  }

  /* ---- guided actions: ask only for what is missing, validate, confirm ---- */
  const TITLES=()=>({usage:L('Use what?','Guna apa?'),receive:L('Receive what?','Terima apa?'),order:L('Order what?','Order apa?'),waste:L('Waste what?','Buang apa?')});
  const QOPT=(t,p)=>p.unit==='g'?[100,250,500,1000]:p.unit==='biji'?[10,30,60]:t==='order'?[10,20,50]:[.5,1,2,5];
  const VERB=()=>({usage:L('Use','Guna'),receive:L('Receive','Terima'),order:'Order',waste:L('Waste','Buang')});
  function startDraft(type,item,qty,u,said){S.draft={type,item,qty,u,said};advance()}
  /* Scan card, one tap: save the scan and let the database write it off if its rules allow (spoiled, confident, under the kg limit).
     Anything it refuses goes the normal confirm / approval way, so a worker is never stuck. */
  async function scanWasteFlow(r,it){
   const kg=Math.round(r.weight.grams)/1000,said=L(`Photo: about ${r.weight.grams} g ${r.fruit||''}`,`Gambar: lebih kurang ${r.weight.grams} g ${r.fruit||''}`);
   const p=it&&prod(it);
   if(!S.live||!p||p.unit!=='kg')return startDraft('waste',it,kg,'kg',said);
   try{
    const id=await DB.saveScan(r,p);
    await DB.scanWaste(id,kg);
    rehydrate();S.pulse=p.id;
    panel({state:L('Recorded','Direkod'),tone:'ok',title:L(`Waste logged: ${kg} kg ${pn(p).toLowerCase()}.`,`Sisa ${kg} kg ${pn(p).toLowerCase()} direkod.`),
     body:L('Taken from the oldest batch and tagged AI scan.','Diambil daripada kelompok tertua dan ditanda imbasan AI.'),
     chips:[{label:L('Undo','Buat asal'),fn:()=>undoScan(id,p)}],ttl:30000});
   }catch(e){
    notify('warn',L('Needs a check','Perlu semakan'),String(e&&e.message||e));
    startDraft('waste',it,kg,'kg',said);
   }
  }
  async function undoScan(id,p){
   try{
    if(!await DB.undoScanWaste(id))throw new Error(L('Nothing to undo: it was already undone.','Tiada untuk dibuat asal: ia sudah dibuat asal.'));
    rehydrate();S.pulse=p.id;
    panel({state:L('Undone','Dibuat asal'),tone:'ok',title:L(`${pn(p)} stock put back.`,`Stok ${pn(p).toLowerCase()} dipulihkan.`),ttl:6000});
   }catch(e){notify('bad',L('Could not undo','Tidak dapat buat asal'),String(e&&e.message||e))}
  }
  function cancelDraft(){S.draft=null;panel({state:L('Cancelled','Dibatalkan'),title:L('No changes made.','Tiada perubahan dibuat.'),ttl:2500})}
  function advance(){
   const d=S.draft;if(!d)return;
   if(!d.item){d.awaiting='item';return panel({state:L('Question','Tanya'),tone:'warn',said:d.said,title:TITLES()[d.type],chips:P.map(p=>({label:pn(p),fn:()=>{d.item=p.id;advance()}})),persist:true})}
   const p=prod(d.item);
   const inUnit=toItemUnit(d.qty,d.u,p.unit);if(d.qty!=null&&inUnit!=null){d.qty=inUnit;d.u=p.unit}
   if(d.u&&d.u!==p.unit){S.draft=null;return panel({state:L('Unit mismatch','Unit tak sepadan'),tone:'bad',title:L(`${pn(p)} is measured in ${U(p.unit)}, not ${U(d.u)}.`,`${pn(p)} diukur dalam ${U(p.unit)}, bukan ${U(d.u)}.`),chips:[{label:L('Try again','Cuba lagi'),say:`${VERB()[d.type]} 2 ${uw(p.unit)} ${pn(p).toLowerCase()}`}],ttl:7000})}
   if(d.qty==null){d.awaiting='qty';return panel({state:L('Question','Tanya'),tone:'warn',said:d.said,title:L(`How many ${U(p.unit)} of ${pn(p).toLowerCase()}?`,`Berapa ${U(p.unit)} ${pn(p).toLowerCase()}?`),chips:QOPT(d.type,p).map(n=>({label:`${n} ${U(p.unit)}`,fn:()=>{d.qty=n;advance()}})),persist:true})}
   if(d.type==='order'&&S.live&&!p.supId){const vs=S.vendors||[];
    return panel({state:L('Question','Tanya'),tone:'warn',said:d.said,title:vs.length?L(`Who do you buy ${pn(p).toLowerCase()} from?`,`${pn(p)} dibeli daripada siapa?`):L('Add a supplier first (People page).','Tambah pembekal dahulu (page Orang).'),
     chips:vs.map(v=>({label:v.name,fn:()=>{p.supId=v.id;p.sup=v.name;advance()}})),persist:true})}
   const q=d.qty;
   if(q<=0){S.draft=null;return panel({state:L('Invalid','Tidak sah'),tone:'bad',title:L('Quantity must be above zero.','Kuantiti mesti lebih daripada sifar.'),ttl:4000})}
   if((d.type==='usage'||d.type==='waste')&&q>p.qty){S.draft=null;log(d.said||'',VERB()[d.type],L('Rejected (not enough stock)','Ditolak (stok tak cukup)'));return panel({state:L('Checked by system','Disemak sistem'),tone:'bad',title:L(`Only ${fq(p.qty)} ${U(p.unit)} of ${pn(p).toLowerCase()} in stock.`,`Stok ${pn(p).toLowerCase()} cuma ${fq(p.qty)} ${U(p.unit)}.`),body:L('The system does not allow a negative balance.','Sistem tak benarkan baki jadi negatif.'),chips:[{label:`${fq(p.qty)} ${U(p.unit)}`,fn:()=>{startDraft(d.type,d.item,p.qty)}}],ttl:9000})}
   d.awaiting='confirm';
   if(!S.rules.confirm&&(d.type==='usage'||d.type==='receive'))return commit();
   const amt=q*p.cost, sign=d.type==='receive'?'+':d.type==='order'?'':'−';
   const lvl=d.type==='order'?L('Needs admin approval','Perlu kelulusan admin'):d.type==='waste'&&amt>S.rules.limit?L(`Over RM ${S.rules.limit}, needs approval`,`Melebihi RM ${S.rules.limit}, perlu kelulusan`):'';
   const facts=d.type==='order'?[[L('estimate','anggaran'),rm(amt)],[L('supplier','pembekal'),p.sup]]:[[L('new balance','baki baru'),`${fqx(d.type==='receive'?p.qty+q:p.qty-q)} ${U(p.unit)}`],...(canFin()?[[L('cost','kos'),rm(amt)]]:[])];
   panel({state:lvl||L('Confirm','Sahkan'),tone:lvl?'warn':'',said:d.said,speak:L(`${VERB()[d.type]} ${fqx(q)} ${U(p.unit)} ${pn(p).toLowerCase()}${lvl?'. '+lvl:''}. Say confirm, or cancel.`,`${VERB()[d.type]} ${fqx(q)} ${U(p.unit)} ${pn(p).toLowerCase()}${lvl?'. '+lvl:''}. Sebut betul, atau batal.`),title:VERB()[d.type]+' '+pn(p).toLowerCase(),big:`${sign}${fqx(q)} ${U(p.unit)}`,facts,
    actions:[{label:L('Redo','Ulang'),fn:()=>{S.draft=null;hidePanel()}},{label:d.type==='order'&&S.role==='staff'?L('Send to admin','Hantar kepada admin'):L('Confirm','Betul'),kind:'ok',fn:commit}],bigBtn:true,persist:true,html:`<span class="say" style="margin-top:12px">${L('or say','atau sebut')} <q>${L('confirm','betul')}</q></span>`});
  }
  function tick(){} /* tasks close themselves on the server once the stock situation changes (generate_tasks) */
  function commit(){
   const d=S.draft;if(!d)return;S.draft=null;const p=prod(d.item),q=d.qty,amt=q*p.cost,before=p.qty,n=pn(p).toLowerCase();
   if(d.type==='usage'){
    p.qty=r2(p.qty-q);S.use[p.id]+=q;tick('usage:'+p.id);addMove(p,'usage',q);dbw(()=>DB.usage(p,q));
    const crossed=before>p.reorder&&p.qty<=p.reorder&&S.rules.lowAlert;
    if(crossed)notify('bad',L('Low stock: '+pn(p),'Stok rendah: '+pn(p)),L(`${fq(p.qty)} ${U(p.unit)} left. Alert sent to admin.`,`Baki ${fq(p.qty)} ${U(p.unit)}. Amaran dihantar kepada admin.`));
    S.pulse=p.id;refresh();
    panel({state:L('Recorded','Direkod'),tone:'ok',title:L(`${pn(p)}: ${fq(p.qty)} ${U(p.unit)} left`,`${pn(p)}: baki ${fq(p.qty)} ${U(p.unit)}`),body:canFin()?L(`Cost today ${rm(costToday())}.`,`Kos hari ini ${rm(costToday())}.`):L('Thanks. Cost is calculated automatically.','Terima kasih. Kos dikira automatik.'),
     html:crossed?`<div class="row"><span class="pill bad">${ic('alert',13)}${L('Low-stock alert sent to admin','Amaran stok rendah dihantar kepada admin')}</span></div>`:'',chips:crossed&&isMgr()?[{label:`Order ${suggest(p)} ${U(p.unit)}`,say:orderSay(p)}]:[],ttl:10000});
   }else if(d.type==='receive'){
    if(S.live&&!isMgr()){dbw(()=>DB.requestStockIn(p,q));panel({state:L('Awaiting approval','Menunggu kelulusan'),tone:'warn',title:L('Sent to admin.','Dihantar kepada admin.'),body:L(`${fq(q)} ${U(p.unit)} ${pn(p).toLowerCase()} is added after an admin approves.`,`${fq(q)} ${U(p.unit)} ${pn(p).toLowerCase()} ditambah selepas admin lulus.`),ttl:7000});return}
    if(S.live)dbw(()=>DB.receive(p,q));
    p.qty=r2(p.qty+q);tick('receive:'+p.id);addMove(p,'receive',q);receivePO(p);S.pulse=p.id;refresh();
    panel({state:L('Recorded','Direkod'),tone:'ok',title:L(`${pn(p)}: ${fq(p.qty)} ${U(p.unit)} now`,`${pn(p)}: baki ${fq(p.qty)} ${U(p.unit)}`),body:L('New batch added with an expiry date.','Kelompok baru ditambah dengan tarikh luput.'),ttl:7000});
   }else if(d.type==='waste'){
    if(amt>S.rules.limit){if(S.live)dbw(()=>DB.requestWaste(p,q));else addReq({kind:'writeoff',item:p.id,qty:q,amount:amt,by:isMgr()?who():'staff',rkey:'rep'});
     panel({state:L('Awaiting approval','Menunggu kelulusan'),tone:'warn',title:L('Sent to admin.','Dihantar kepada admin.'),body:L(`${rm(amt)} is above the automatic write-off limit.`,`${rm(amt)} melebihi had tulis-off automatik.`),ttl:7000})}
    else{p.qty=r2(p.qty-q);addMove(p,'waste',q);dbw(()=>DB.waste(p,q));S.waste.push({n:pn(p),amt,img:p.imgUrl});S.pulse=p.id;refresh();panel({state:L('Recorded','Direkod'),tone:'ok',title:L(`Waste logged: ${fq(q)} ${U(p.unit)} ${n}.`,`Sisa ${fq(q)} ${U(p.unit)} ${n} direkod.`),body:L(`Waste cost ${rm(amt)}.`,`Kos sisa ${rm(amt)}.`),ttl:7000})}
   }else if(d.type==='order'){
    const dup=pending().find(r=>r.kind==='order'&&r.item===p.id);
    if(!dup){if(S.live)dbw(()=>DB.requestPO(p,q));else addReq({kind:'order',item:p.id,qty:q,amount:amt,supplier:p.sup,by:isMgr()?who():'staff',rkey:'low'})}
    if(isMgr()){go('ops');setTimeout(()=>panel({state:dup?L('Already waiting','Sudah menunggu'):L('Awaiting approval','Menunggu kelulusan'),tone:'warn',title:L(`The ${n} order is on the top card.`,`Order ${n} ada di kad atas.`),ttl:5000}),900)}
    else panel({state:L('Sent','Dihantar'),tone:'ok',title:L('Order suggestion sent to admin.','Cadangan order dihantar kepada admin.'),ttl:6000});
   }
  }
  function addReq(r){r.id=S.rid++;r.status='pending';S.requests.unshift(r);refresh()}
  function refresh(){render(false);if(S.drawer)drawDrawer()}

  /* AI service address: saved on this device, so it can be changed (laptop tunnel, Cloud Run) without a new deploy. */
  function aiSettings(msg){
   const say=m=>{const e=$('#ai-msg');if(e)e.textContent=m};
   const val=()=>($('#ai-url')||{}).value||'';
   const test=async()=>{
    const u=validAiUrl(val());
    if(!u){say(L('That is not a usable address. It must start with https://','Alamat itu tidak boleh digunakan. Ia mesti bermula dengan https://'));return}
    say(L('Testing…','Menguji…'));
    const r=await testAi(u);
    say(r.ok?L('Connected. Model '+(r.model||''),'Bersambung. Model '+(r.model||'')):r.kind==='starting'?L('Service is starting. Try again in a few seconds.','Servis sedang bermula. Cuba lagi sebentar.'):r.kind==='timeout'?L('No answer in 10 seconds. Is the service running?','Tiada jawapan dalam 10 saat. Adakah servis berjalan?'):r.kind==='http'?L('The address answered with an error ('+r.status+').','Alamat itu menjawab dengan ralat ('+r.status+').'):L('Cannot reach it. Check the address, the internet, and that the service allows this website (ALLOWED_ORIGINS).','Tidak dapat dicapai. Semak alamat, internet, dan servis membenarkan laman ini (ALLOWED_ORIGINS).'));
   };
   const save=()=>{
    try{setAiBase(val())}catch{say(L('That is not a usable address. It must start with https://','Alamat itu tidak boleh digunakan. Ia mesti bermula dengan https://'));return}
    say(L('Saved on this device.','Disimpan pada peranti ini.'));refresh();
   };
   panel({state:L('AI service','Servis AI'),persist:true,title:L('AI service address','Alamat servis AI'),
    html:`<div class="fm"><label class="fm-f">${L('AI service address','Alamat servis AI')}<input id="ai-url" type="url" inputmode="url" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="https://" value="${esc(aiBase())}"></label><p class="p-body" id="ai-msg" aria-live="polite">${esc(msg||L('Saved on this device only. Must start with https://','Disimpan pada peranti ini sahaja. Mesti bermula dengan https://'))}</p></div>`,
    actions:[{label:L('Test','Uji'),fn:test},{label:L('Save','Simpan'),kind:'ok',fn:save}],
    chips:[{label:L('Use default','Guna lalai'),fn:()=>{setAiBase('');aiSettings(L('Back to the default address.','Kembali ke alamat lalai.'));refresh()}}]});
  }

  function decide(ok,said){
   if(!isMgr())return panel({state:L('No access','Tiada akses'),tone:'bad',title:L('Only admins can approve.','Hanya admin boleh meluluskan.'),ttl:4000});
   const r=pending()[0];
   if(!r)return panel({state:L('None','Tiada'),title:L('Nothing is waiting for approval.','Tiada kelulusan menunggu.'),ttl:3000});
   if(S.live){
    const q=r.db;if(!q)return;
    (q.t==='stockin'?DB.reviewStockIn(q.id,ok,ok?null:'Rejected'):DB.decideApproval(q.id,ok,ok?null:'Rejected')).then(rehydrate).then(()=>{
     S.scene==='ops'?refresh():go('ops');
     panel({state:ok?L('Approved','Dilulus'):L('Rejected','Ditolak'),tone:ok?'ok':'bad',said,
      title:ok?(r.kind==='order'?L(`Order sent to ${r.supplier}.`,`Order dihantar kepada ${r.supplier}.`):r.kind==='stockin'?L('Stock received and batch recorded.','Stok diterima dan kelompok direkod.'):L('Stock written off and waste cost calculated.','Stok ditulis-off dan kos sisa dikira.')):L('Request rejected and recorded.','Permintaan ditolak dan direkod.'),
      body:L('The action is in the audit trail.','Tindakan masuk jejak audit.'),ttl:6000})
    }).catch(e=>notify('bad',L('Not saved','Tidak disimpan'),String(e&&e.message||e)));
    return;
   }
   r.status=ok?'approved':'rejected';
   if(ok&&r.kind==='order')newPO(r);
   if(ok&&r.kind==='writeoff'){const p=prod(r.item);dbw(()=>DB.waste(p,r.qty));p.qty=r2(Math.max(0,p.qty-r.qty));S.waste.push({n:pn(p),amt:r.amount,img:p.imgUrl})}
   S.scene==='ops'?refresh():go('ops');
   panel({state:ok?L('Approved','Dilulus'):L('Rejected','Ditolak'),tone:ok?'ok':'bad',said,title:ok?(r.kind==='order'?L(`Order sent to ${r.supplier}.`,`Order dihantar kepada ${r.supplier}.`):L('Stock written off and waste cost calculated.','Stok ditulis-off dan kos sisa dikira.')):L('Request rejected and recorded.','Permintaan ditolak dan direkod.'),body:L('The action is in the audit trail.','Tindakan masuk jejak audit.'),chips:[{label:L('View trail','Lihat jejak'),fn:showAudit}],ttl:8000});
  }
  function bindOps(){
   const el=$('#rtop');if(!el)return;let sx=null;
   el.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;sx=e.clientX;el.setPointerCapture(e.pointerId);el.style.transition='none'});
   el.addEventListener('pointermove',e=>{if(sx==null)return;const dx=e.clientX-sx;el.style.transform=`translateX(${dx}px) rotate(${dx/20}deg)`;el.dataset.dir=dx>50?'ok':dx<-50?'no':''});
   const end=e=>{if(sx==null)return;const dx=e.clientX-sx;sx=null;el.style.transition='';
    if(dx>110){log(L('(drag right)','(seret kanan)'),L('Approve','Lulus'),L('Done','Dilaksana'));decide(true)}else if(dx<-110){log(L('(drag left)','(seret kiri)'),L('Reject','Tolak'),L('Done','Dilaksana'));decide(false)}else{el.style.transform='';el.dataset.dir=''}};
   el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
  }

  /* freshness scan: sends a photo to the AI service (ai/service). Without VITE_AI_SERVICE_URL it shows "coming soon". */
  const MS_FRUIT={banana:'pisang',apple:'epal',orange:'oren'};
  const photoInput=document.createElement('input');
  photoInput.type='file';photoInput.accept='image/*';photoInput.setAttribute('capture','environment');photoInput.hidden=true;
  root.appendChild(photoInput);
  photoInput.addEventListener('change',()=>{const f=photoInput.files&&photoInput.files[0];photoInput.value='';if(f)runScan(f)});
  async function runScan(f){
   const F=S.fresh;
   if(F.shot)URL.revokeObjectURL(F.shot);
   F.shot=URL.createObjectURL(f);F.res=null;F.scanning=true;refresh();
   try{
    // own model -> Claude backup (via our Worker) -> manual entry; see visionFlow.js
    const out=await smartScan(f,{expectedFruit:F.expect||'',lang:S.lang});
    shopWeights(out,n=>{const it=findItem(norm(n||''));return (it&&prod(it)?.unitGrams)||0});
    if(F.target&&out.weight){
     // a mixed photo counts only the good fruit of the recipe's kind
     const good=isMixed(out.fruits)?out.fruits.filter(x=>x.state==='fresh'&&x.fruit===F.target.fruit):null;
     const g=good?good.reduce((a,x)=>a+x.g,0):out.weight.grams,n=good?good.reduce((a,x)=>a+x.n,0):out.weight.count;
     out.target=targetCheck(g,F.target.kg*1000,n?g/n:0);
    }
    F.scanning=false;F.res=out;refresh();
    if(out.target)say(targetMessage(out.target,out.fruit||F.target.fruit,L));
   }catch(e){
    F.scanning=false;F.res=null;refresh();
    const net=e.kind==='network'||e.kind==='timeout';
    panel({state:L('Scan failed','Imbasan gagal'),tone:'bad',
     title:net?L('Cannot reach the AI service.','Tidak dapat hubungi perkhidmatan AI.'):L('The AI service could not read this photo.','Perkhidmatan AI tidak dapat baca gambar ini.'),
     body:net?L('Check that the service is running and try again.','Pastikan perkhidmatan berjalan dan cuba lagi.'):(e.message||''),ttl:9000});
   }
  }
  /* live camera (computers with a webcam). Phones use the file input above, which opens the phone camera app. */
  function stopCam(){const F=S.fresh;if(F.stream){F.stream.getTracks().forEach(t=>t.stop());F.stream=null}}
  function attachCam(){
   const F=S.fresh,v=stage.querySelector('#ss-cam');
   if(v&&F.stream&&v.srcObject!==F.stream){v.srcObject=F.stream;v.play().catch(()=>{})}
  }
  /* Live Watch camera: opens a webcam only. The detector and alerts are added later. */
  function stopWatch(){const W=S.watch;stopDetect();if(W.stream){W.stream.getTracks().forEach(t=>t.stop());W.stream=null}if(W.wake){W.wake.release().catch(()=>{});W.wake=null}if(W.link){W.link.close();W.link=null}clearInterval(W.tick);W.tick=null;W.rs=null;W.remote=null}
  function attachWatch(){const W=S.watch,v=stage.querySelector('#lw-cam'),s=W.stream||W.remote;if(v&&s&&v.srcObject!==s){v.srcObject=s;v.play().catch(()=>{})}}
  /* object detection on the camera picture (laptop only); the model is COCO by default, or our fruit model when picked */
  function stopDetect(){const D=S.watch.det;if(D.stop)D.stop();D.stop=null;D.on=false;D.shelf.reset();D.rot.reset();D.chk.reset();D.ref={};D.seen={};D.cards=[];D.pend.clear();clearInterval(D.pt);D.pt=null}
  /* auto-deduct: a take waits 15 s (a put-back cancels it), then the weight of the pieces leaves the stock; kg items use the piece weight set in products.unit_grams */
  const fruitProduct=name=>P.find(p=>new RegExp(name==='apple'?'\\b(apple|epal)\\b':'\\b(orange|oren)\\b','i').test(p.en+' '+p.name));
  const pieceQty=(p,n)=>p.unit==='kg'?r2((p.unitGrams||0)*n/1000):p.unit==='g'?(p.unitGrams||0)*n:n;
  function paintPend(){
   const el=stage.querySelector('#lw-pend');if(!el)return;
   el.innerHTML=pendHtml(S.watch.det.pend.list().map(t=>{const p=fruitProduct(t.name);return {...t,note:p&&takeQty(p,t)>0?'-'+fqx(takeQty(p,t))+' '+U(p.unit):L('set piece weight','tetapkan berat sebiji')}}),Date.now(),L);
  }
  // what a waiting take removes from stock: the weight shown on the cards, or pieces x unit weight when no weight was seen
  const takeQty=(p,t)=>t.g&&p.unit==='kg'?r2(t.g/1000):t.g&&p.unit==='g'?t.g:pieceQty(p,t.n);
  function pendTick(){
   const D=S.watch.det;
   for(const t of D.pend.due(Date.now())){
    const p=fruitProduct(t.name),q=p?takeQty(p,t):0;
    if(!p||!(q>0))notify('warn',L('Not deducted','Tidak ditolak'),L(`Set the weight of one ${t.name} to deduct stock automatically.`,`Tetapkan berat sebiji ${t.name} untuk tolak stok secara automatik.`));
    else if(q>p.qty)notify('bad',L('Not deducted','Tidak ditolak'),L(`${pn(p)}: only ${fq(p.qty)} ${U(p.unit)} in stock.`,`${pn(p)}: hanya ${fq(p.qty)} ${U(p.unit)} dalam stok.`));
    else{p.qty=r2(p.qty-q);S.use[p.id]+=q;addMove(p,'usage',q);dbw(()=>DB.usage(p,q,true));S.pulse=p.id;
     notify('ok',L('Stock deducted','Stok ditolak'),L(`${t.n} ${t.name}: ${fqx(q)} ${U(p.unit)} of ${pn(p)} taken, seen by Live Watch.`,`${t.n} ${t.name}: ${fqx(q)} ${U(p.unit)} ${pn(p)} diambil, dilihat oleh Live Watch.`))}
   }
   paintPend();if(!D.pend.list().length){clearInterval(D.pt);D.pt=null}
  }
  function autoWatch(evs){
   const D=S.watch.det,now=Date.now();
   for(const e of evs){
    if(e.type==='took'&&fruitProduct(e.name))D.pend.take(e.name,e.n,now,e.g);
    else if(e.type==='out'){for(const [name,n] of Object.entries(e.gone||{}))if(fruitProduct(name))D.pend.take(name,n,now,takenGrams(D.seen[name]||[],[]))}
    else if(e.type==='added')D.pend.back(e.name,e.n);
   }
   if(D.pend.list().length&&!D.pt)D.pt=setInterval(pendTick,1000);
   paintPend();
  }
  function onDet(t){
   const D=S.watch.det;
   if(t.err){stopDetect();D.err=t.err;return refresh()}
   const st=stage.querySelector('#lw-stat');
   if(st)st.textContent=`${D.d.backend} · ${t.fps.toFixed(1)} fps`;
   const evs=D.shelf.feed(countBy(t.boxes));
   // spoiled fruit: counted like the shelf (3 readings in a row), and reported when the number goes up
   const was=D.rot.steady||{};D.rot.feed(countBy(t.boxes.filter(b=>b.state==='spoiled')));
   const rot=Object.entries(D.rot.steady||{}).filter(([n,v])=>v>(was[n]||0)).map(([name,v])=>({type:'spoiled',name,n:v}));
   D.chk.feed(countBy(t.boxes.filter(b=>b.state==='check')));
   for(const e of evs)if(e.type==='took')e.g=takenGrams(D.seen[e.name]||[],centres(t.boxes,e.name));
   for(const [name,n] of Object.entries(D.shelf.steady||{})){const b=t.boxes.filter(x=>x.name===name);if(!D.ref[name]&&n&&b.length===n)D.ref[name]=midArea(b)}
   autoWatch(evs);
   for(const [name,n] of Object.entries(D.shelf.steady||{}))if(centres(t.boxes,name).length===n)D.seen[name]=centres(t.boxes,name);
   D.cards=D.judge?weigh(sweetFruits(D.shelf.steady,D.rot.steady,D.chk.steady),t.boxes,D.ref,D.cards):[];
   const sw=stage.querySelector('#lw-sweet');
   if(sw){const h=sweetHtml(D.cards,L);if(h!==D.swh||!sw.firstChild)sw.innerHTML=D.swh=h}
   for(const e of [...evs,...rot])D.log.unshift({...e,at:Date.now()});D.log.length=Math.min(D.log.length,8);
   const lg=stage.querySelector('#lw-log'),ct=stage.querySelector('#lw-counts'),bn=stage.querySelector('#lw-banner');
   if(lg)lg.innerHTML=logHtml(D,L);
   if(ct)ct.innerHTML=countsHtml(D.shelf.steady,L,D.rot.steady);
   if(bn)bn.innerHTML=bannerHtml(alertNow(D.log,10000,Date.now()),L);
   sendShelf();
  }
  /* tell the viewers (phone) what the shelf looks like: when it changes, and every 4 s so a viewer that joins late catches up */
  function sendShelf(){
   const W=S.watch,D=W.det;if(!W.link||!W.link.shelf)return;
   const p={steady:D.shelf.steady,rot:D.rot.steady,cards:D.cards,log:D.log,now:Date.now()},j=JSON.stringify([p.steady,p.rot,p.cards,p.log]);
   if(j===W.sent.j&&p.now-W.sent.t<4000)return;
   W.sent={j,t:p.now};W.link.shelf(p);
  }
  /* phone: repaint the tiles when the camera sends something, and every 3 s so an old alert clears and a silent camera shows as waiting */
  function paintView(){
   const W=S.watch,a=stage.querySelector('#lw-tiles'),b=stage.querySelector('#lw-last');
   const sw=stage.querySelector('#lw-sweet');if(sw)sw.innerHTML=viewSweetHtml(W.rs,L);if(a)a.innerHTML=tilesHtml(W.rs,L);if(b)b.innerHTML=lastHtml(W.rs,L);
  }
  async function toggleDetect(){
   const D=S.watch.det;
   if(D.on){stopDetect();return refresh()}
   D.loading=true;D.err='';refresh();
   try{D.d=D.d||await createDetector({model:D.model});
    // counting still works if the freshness model cannot load
    if(!D.judge){try{D.judge=await createJudge()}catch(e){notify('warn',L('Freshness is off','Kesegaran tidak aktif'),String(e&&e.message||e))}}
    const det={detect:async(v,o)=>{let boxes=await D.d.detect(v,o);if(D.judge)boxes=await D.judge(v,boxes);return boxes.map(b=>({...b,g:grams(b.name,b,D.ref[b.name])}))}};D.on=true;D.log=[];D.stop=startLoop(det,()=>({video:stage.querySelector('#lw-cam'),canvas:stage.querySelector('#lw-det')}),onDet,{conf:0.35,iou:0.5,only:SHELF})}
   catch(e){D.err=L('Could not start detection: ','Tidak dapat mulakan pengesanan: ')+String(e&&e.message||e)}
   D.loading=false;refresh();
  }
  /* a phone (or any screen) that shows the camera of another device */
  function viewWatch(){
   const W=S.watch;stopWatch();W.err='';
   try{W.link=viewerSide(DB.watchChannel(),s=>{W.remote=s;refresh()},undefined,p=>{W.rs={...p,got:Date.now()};paintView()});W.tick=setInterval(paintView,3000)}catch(e){W.err=String(e&&e.message||e)}
   refresh();
  }
  async function startWatch(id){
   const W=S.watch;stopWatch();W.err='';
   try{W.stream=await openCamera(id);W.id=W.stream.getVideoTracks()[0].getSettings().deviceId||id||'';W.devs=await listCameras();W.wake=await keepAwake()}
   catch(e){stopWatch();W.err=cameraError(e,L)}
   if(W.stream)try{W.link=cameraSide(DB.watchChannel(),()=>W.stream)}catch(e){W.err=L('The camera works here, but other screens cannot see it: ','Kamera berfungsi di sini, tetapi skrin lain tidak dapat melihatnya: ')+String(e&&e.message||e)}
   refresh();
  }
  async function startCam(){
   const F=S.fresh;
   try{
    F.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'environment',width:{ideal:1280}},audio:false});
    if(F.shot){URL.revokeObjectURL(F.shot);F.shot=null}
    F.res=null;refresh();
   }catch(e){
    stopCam();
    panel({state:L('Camera unavailable','Kamera tidak tersedia'),tone:'warn',
     title:L('The browser could not open a camera.','Pelayar tidak dapat buka kamera.'),
     body:L('Allow camera access, or choose a photo from this computer.','Benarkan akses kamera, atau pilih gambar dari komputer ini.'),
     actions:[{label:L('Choose a photo','Pilih gambar'),kind:'primary',fn:()=>photoInput.click()}],ttl:12000});
   }
  }
  function snap(){
   const F=S.fresh,v=stage.querySelector('#ss-cam');
   if(!v||!v.videoWidth)return;
   const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;
   c.getContext('2d').drawImage(v,0,0);
   stopCam(); // turns the camera light off
   c.toBlob(b=>{if(b)runScan(new File([b],'photo.jpg',{type:'image/jpeg'}))},'image/jpeg',0.92);
  }
  function scan(auto){
   const F=S.fresh;
   if(!aiConfigured()&&!S.live){
    panel({state:L('Coming soon','Akan datang'),tone:'warn',title:L('Freshness model not connected yet.','Model kesegaran belum disambung.'),body:L('The AI service address is not set.','Alamat servis AI belum ditetapkan.'),actions:[{label:L('Set address','Tetapkan alamat'),kind:'ok',fn:()=>aiSettings()}],persist:true});
    return;
   }
   if(F.scanning)return;
   if(auto){ // a browser only opens the camera after a real tap, not after a voice command
    panel({state:L('Ready','Sedia'),tone:'ok',title:L('Tap Scan to take the photo.','Tekan Imbas untuk ambil gambar.'),ttl:6000});
    return;
   }
   if(F.stream)return snap();
   const phone=window.matchMedia&&window.matchMedia('(pointer: coarse)').matches;
   if(phone||!(navigator.mediaDevices&&navigator.mediaDevices.getUserMedia))return photoInput.click();
   startCam();
  }

  /* detail sheet for a jar */

  function speakBrief(){
   const low=P.filter(p=>p.qty<=p.reorder);
   const txt=L(`${greet()}, ${who()}. ${low.length?low.map(p=>`${pn(p)} is almost out, ${eta(p)} left.`).join(' '):'Stock levels are healthy.'} Cost today is ${Math.round(costToday())} ringgit.`,
    `${greet()}, ${who()}. ${low.length?low.map(p=>`${pn(p)} hampir habis, cukup ${eta(p)}.`).join(' '):'Stok semua baik.'} Kos hari ini ${Math.round(costToday())} ringgit.`);
   S.speakNext=false;say(txt);
   panel({state:L('Daily briefing','Ringkasan harian'),title:txt,ttl:12000});
  }

  /* ---- language, events ---- */
  function applyStatic(){
   document.documentElement.lang=S.lang==='ms'?'ms':'en';
   $('#t-lang').innerHTML=ic('mic',16)+`<span>${S.lang==='ms'?'BM':'EN'}</span>`;
   $('#t-lang').title=L('Language for screen and microphone','Bahasa skrin dan mikrofon');
   $('#brand').setAttribute('aria-label',L('Home','Utama'));
   $('#orb').setAttribute('aria-label',L('Speak','Cakap'));$('#b-menu').setAttribute('aria-label','Menu');$('#b-type').setAttribute('aria-label',L('Type a command','Taip arahan'));
   $('#cmd-input').placeholder=L('e.g. open product stock','cth: buka stok produk');
   $('#cmd-input').setAttribute('aria-label',L('Command','Arahan'));
   $('#cmd button[type=submit]').textContent=L('Send','Hantar');
  }
  function setLang(l){
   if(S.lang===l)return;S.lang=l;S.draft=null;Push.refresh(l);try{rec&&rec.abort()}catch(e){}if(rc){rc.cancel();rc=null}
   applyStatic();hidePanel();closeCmd();render(false);startHints();
  }
  /* slide the Activity week strip to change week, or the calendar to change month */
  let slide=null;
  track(document,'pointerdown',e=>{const el=e.target.closest('#stage .au-strip,#stage .au-cal');slide=el&&{x:e.clientX,y:e.clientY,week:el.classList.contains('au-strip')}});
  track(document,'pointerup',e=>{const g=slide,A=S.auditV;slide=null;if(!g||!A)return;const dx=e.clientX-g.x;
   if(Math.abs(dx)<50||Math.abs(dx)<Math.abs(e.clientY-g.y))return;
   const dir=dx<0?1:-1;
   if(g.week){const today=new Date(),d=fromKey(A.date);
    if(dir>0&&range('week',d)[1]>today)return; // nothing after this week
    d.setDate(d.getDate()+7*dir);A.date=dayKey(d>today?today:d);A.limit=30;loadAudit(false);refresh()}
   else{const b=$(`#stage [data-amonth="${dir}"]`);if(!b||b.disabled)return;b.click()}
   const el=$(g.week?'#stage .au-strip':'#stage .au-cal');
   if(el&&el.animate&&!matchMedia('(prefers-reduced-motion: reduce)').matches)el.animate([{transform:`translateX(${dir*48}px)`,opacity:.2},{transform:'none',opacity:1}],{duration:200,easing:'ease-out'})});
  track(document,'click',e=>{
   const t=e.target;let b;
   if(b=t.closest('#stage [data-say]'))return speakSim(b.dataset.say);
   if(b=t.closest('#stage [data-go]'))return go(b.dataset.go);
   if(b=t.closest('#stage [data-filter]')){S.filter=b.dataset.filter;return refresh()}
   if(t.closest('#stage [data-acal]')){const A=S.auditV;if(A)A.cal=!A.cal;return refresh()}
   if(b=t.closest('#stage [data-afilter]')){if(S.auditV)S.auditV.filter=b.dataset.afilter;return refresh()}
   if(b=t.closest('#stage [data-aperiod],#stage [data-adate],#stage [data-amonth],#stage [data-alimit]')){const A=S.auditV;if(!A)return;
    if(b.dataset.alimit)A.limit=(A.limit||30)+30;
    else{A.limit=30;
     if(b.dataset.aperiod)A.period=b.dataset.aperiod;
     else if(b.dataset.adate){A.date=b.dataset.adate;A.cal=false}
     else{const d=fromKey(A.date),n=new Date(d.getFullYear(),d.getMonth()+Number(b.dataset.amonth)+1,0),now=new Date();A.date=dayKey(n>now?now:n)}
     loadAudit(false)}
    return refresh()}
   if(b=t.closest('#stage [data-reorder]')){const p=prod(b.dataset.reorder);if(p)speakSim(orderSay(p));return}
   if(b=t.closest('#stage [data-jar]'))return openDetail(b.dataset.jar);
   if(b=t.closest('#stage [data-tasks-all]')){S.tasksAll=!S.tasksAll;refresh();return}
   if(b=t.closest('#stage [data-task]')){const k=S.tasks.find(x=>x.id===b.dataset.task);if(!k)return;k.done=!k.done;refresh();return dbw(()=>DB.completeTask(k.id,k.done))}
   if(b=t.closest('#stage [data-tile]'))return startDraft(b.dataset.tile,null,null,null,'');
   if(b=t.closest('#stage [data-stockin]')){const r=S.fresh.res;if(!r||!r.weight)return;const it=findItem(norm(r.fruit||''));
    return startDraft('receive',it,Math.round(r.weight.grams)/1000,'kg',L(`Photo: about ${r.weight.grams} g ${r.fruit||''}`,`Gambar: lebih kurang ${r.weight.grams} g ${r.fruit||''}`))}
   if(b=t.closest('#stage [data-waste]')){const r=S.fresh.res;if(!r||!r.weight)return;const it=findItem(norm(r.fruit||''));
    return scanWasteFlow(r,it)}
   if(b=t.closest('#stage [data-stock-g],#stage [data-waste-g]')){const r=S.fresh.res,waste=b.dataset.wasteG!==undefined,fruit=b.dataset.wasteG||b.dataset.stockG;
    const fs=((r&&r.fruits)||[]).filter(x=>x.fruit===fruit&&x.state===(waste?'rotten':'fresh'));if(!fs.length)return;
    const grams=fs.reduce((a,x)=>a+x.g,0),n=fs.reduce((a,x)=>a+x.n,0),it=findItem(norm(fruit));
    // the scan record saved for waste describes this group only, not the whole photo
    if(waste)return scanWasteFlow({...r,fruit,bad:true,needs:false,conf:Math.min(...fs.map(x=>x.conf)),row:fs[0].row,weight:{grams,count:n}},it);
    return startDraft('receive',it,Math.round(grams)/1000,'kg',L(`Photo: about ${grams} g ${fruit}`,`Gambar: lebih kurang ${grams} g ${fruit}`))}
   if(b=t.closest('#stage [data-pieces]')){const F=S.fresh,r=F.res,w=r&&r.weight;if(!w)return;
    r.weight=scaleWeight(w,w.count+Number(b.dataset.pieces));
    if(F.target)r.target=targetCheck(r.weight.grams,F.target.kg*1000,r.weight.each.g);
    return refresh()}
   if(b=t.closest('#stage [data-target-off]')){S.fresh.target=null;S.fresh.expect='';return refresh()}
   if(b=t.closest('#stage [data-scan]'))return scan();
   if(b=t.closest('#stage [data-upload]')){stopCam();return photoInput.click()}
   if(b=t.closest('#stage [data-cam-off]')){stopCam();return refresh()}
   if(b=t.closest('#stage [data-lw-role]')){stopWatch();S.watch.err='';S.watch.role=b.dataset.lwRole;return refresh()}
   if(b=t.closest('#stage [data-lw-det]'))return toggleDetect();
   if(b=t.closest('#stage [data-lw-view]'))return viewWatch();
   if(b=t.closest('#stage [data-lw-on]'))return startWatch(S.watch.id);
   if(b=t.closest('#stage [data-lw-off]')){stopWatch();return refresh()}
   if(b=t.closest('#stage [data-lw-dev]'))return startWatch(b.dataset.lwDev);
   if(b=t.closest('#stage [data-clear]')){stopCam();const F=S.fresh;if(F.shot){URL.revokeObjectURL(F.shot);F.shot=null}F.res=null;return refresh()}
   if(b=t.closest('#stage [data-retake]')){S.fresh.res=null;return scan()}
   if(b=t.closest('#stage [data-decide]')){const ok=b.dataset.decide==='ok';log(L('(button)','(butang)'),ok?L('Approve','Lulus'):L('Reject','Tolak'),L('Done','Dilaksana'));return decide(ok)}
   if(b=t.closest('#stage [data-speak]'))return speakBrief();
  });
  $('#brand').onclick=()=>go('home');
  $('#t-lang').onclick=()=>setLang(S.lang==='ms'?'en':'ms');
  $('#b-menu').innerHTML=ic('grid',22);$('#b-type').innerHTML=ic('kbd',22);$('#orb').querySelector('.mic').innerHTML=ic('mic',30);
  track(document,'keydown',e=>{
   if(e.key==='Escape'){closeMenu();closeCmd();hidePanel()}
   if(/INPUT|TEXTAREA/.test(document.activeElement.tagName))return;
   if(e.code==='Space'&&!e.target.closest('button')){e.preventDefault();$('#orb').click()}
   if(e.key==='/'){e.preventDefault();openCmd()}
  });
  track(window,'resize',renderPetals);


  /* ================= v2: product layer ================= */
  let live=[];
  const later=(fn,ms)=>{const id=setTimeout(fn,ms);live.push(id);return id};
  const clearLive=()=>{live.forEach(clearTimeout);live=[]};
  const dateStr=off=>new Date(Date.now()+off*864e5).toLocaleDateString(S.lang==='ms'?'ms-MY':'en-GB',{day:'2-digit',month:'short'});

  /* notifications + toasts */
  function updateBell(){
   const n=S.notes.filter(x=>!x.read).length;
   $('#t-bell').innerHTML=ic('bell',16)+(n?`<u>${n}</u>`:'');
   $('#t-bell').setAttribute('aria-label',L('Notifications','Notifikasi'));
  }

  function showNotes(){
   if(S.live){const ids=S.notes.filter(n=>n.aid&&!n.read).map(n=>n.aid);if(ids.length)DB.ackAlerts(ids).catch(()=>{})}
   S.notes.forEach(n=>n.read=true);updateBell();
   const rows=S.notes.length?S.notes.slice(0,8).map(n=>`<div><i class="${n.tone}"></i><span><b>${esc(n.title)}</b>${esc(n.body)}</span><time>${hhmm(n.t)}</time></div>`).join(''):`<p class="p-body">${L('Nothing yet. SmartStock will alert you about low stock, expiry and orders.','Belum ada. SmartStock akan beri amaran stok rendah, luput dan order.')}</p>`;
   panel({state:L('Notifications','Notifikasi'),title:L('What needs your attention','Apa yang perlukan perhatian'),html:`<div class="nl">${rows}</div>`,persist:true});
  }
  $('#t-bell').onclick=showNotes;

  /* tooltip (charts, sparkline) */
  const tip=$('#tip');
  let tipT;
  const moveTip=e=>{
   const t=e.target.closest&&e.target.closest('[data-tip]');
   if(!t){tip.classList.remove('on');return}
   tip.textContent=t.dataset.tip;tip.classList.add('on');
   tip.style.left=Math.max(8,Math.min(innerWidth-tip.offsetWidth-8,e.clientX+12))+'px';tip.style.top=Math.max(8,e.clientY-38)+'px';
  };
  track(document,'pointermove',moveTip);
  /* analytics chart: crosshair and readout follow the pointer (mouse or finger) without redrawing */
  const anScrub=e=>{
   const svg=e.target.closest&&e.target.closest('#stage .an-main');if(!svg)return;
   const d=svg.dataset,W=+d.w,pl=+d.pl,cw=+d.cw,pt=+d.pt,ph=+d.ph,mx=+d.max,n=+d.n,m=d.m;
   const vals=d.vals.split(',').map(Number),prev=d.prev?d.prev.split(',').map(Number):null,labs=d.labs.split('|');
   const r=svg.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*W;
   const i=clamp(Math.round((x-pl)/cw*(vals.length-1)),0,vals.length-1),px=pl+i*cw/(vals.length-1),py=pt+(1-vals[i]/mx)*ph;
   const cx=svg.querySelector('.an-cx'),cd=svg.querySelector('.an-cd');cx.setAttribute('x1',px);cx.setAttribute('x2',px);cx.setAttribute('opacity',.5);cd.setAttribute('cx',px);cd.setAttribute('cy',py);cd.setAttribute('opacity',1);
   const f=v=>m==='usage'?Math.round(v)+' '+L('units','unit'):rm0(v),fc=i>=n,avg=vals.slice(0,n).reduce((a,b)=>a+b,0)/n,dv=Math.round((vals[i]/avg-1)*100);
   $('#an-read').innerHTML=`<b>${f(vals[i])}</b><span>${labs[i]}${fc?' · '+L('forecast, an estimate','ramalan, anggaran'):''}</span><span class="pill ${dv>10?'warn':''}">${dv>=0?'+':''}${dv}% ${L('vs average','dari purata')}</span>${prev&&i<n?`<span class="pill">${L('previous','sebelum')} ${f(prev[i])}</span>`:''}`;
  };
  track(document,'input',e=>{const r=e.target.closest&&e.target.closest('#pl-day');if(r){clearInterval(plTm);S.pl.playing=false;S.pl.day=+r.value;plPatch()}});
  track(document,'pointermove',anScrub);track(document,'pointerdown',anScrub);
  track(document,'pointerdown',e=>{if(e.pointerType!=='touch')return;moveTip(e);clearTimeout(tipT);tipT=setTimeout(()=>tip.classList.remove('on'),2600)}); // no hover on a phone, so a tap shows it

  /* movements and history */
  function addMove(p,type,q){S.moves.unshift({p:p.id,type,q,t:hhmm(new Date()),who:who()})}
  const hist=p=>series('usage',14,{cat:p.id});
  const dayStr=iso=>new Date(iso+'T00:00:00').toLocaleDateString(S.lang==='ms'?'ms-MY':'en-GB',{day:'2-digit',month:'short'});

  /* drawer */
  function openDetail(id){S.drawer=id;drawDrawer();$('#drawer').classList.add('open');hidePanel()}
  function closeDrawer(){S.drawer=null;$('#drawer').classList.remove('open')}

  $('#drawer').addEventListener('click',e=>{
   if(e.target.closest('[data-dclose]'))return closeDrawer();
   const b=e.target.closest('[data-dsay]');if(b)speakSim(b.dataset.dsay);
  });

  /* purchase order tracking */
  const STEPS=()=>[L('Approved','Dilulus'),L('Sent','Dihantar'),L('Confirmed','Disahkan'),L('Delivered','Tiba')];
  function newPO(r){
   if(S.live){const q=prod(r.item);dbw(()=>DB.createPO(q,r.qty));notify('ok',L('Order placed','Order dibuat'),L(`${fq(r.qty)} ${U(q.unit)} ${pn(q).toLowerCase()} to ${r.supplier||q.sup}.`,`${fq(r.qty)} ${U(q.unit)} ${pn(q).toLowerCase()} kepada ${r.supplier||q.sup}.`));return}
   const p=prod(r.item),po={no:1042+S.orders.length,item:p.id,qty:r.qty,sup:r.supplier||p.sup,step:1,done:false};S.orders.unshift(po);
   notify('ok',L(`PO #${po.no} sent`,`PO #${po.no} dihantar`),L(`${fq(po.qty)} ${U(p.unit)} ${pn(p).toLowerCase()} to ${po.sup}.`,`${fq(po.qty)} ${U(p.unit)} ${pn(p).toLowerCase()} kepada ${po.sup}.`));
   later(()=>{po.step=2;notify('ok',L(`${po.sup} confirmed`,`${po.sup} sahkan`),L('Delivery tomorrow, 8 am.','Penghantaran esok, 8 pagi.'));if(S.scene==='ops')refresh()},7000);
   later(()=>{po.step=3;notify('warn',L(`PO #${po.no} delivered`,`PO #${po.no} tiba`),L(`Say "${L('Receive','Terima')} ${fq(po.qty)} ${uw(p.unit)} ${pn(p).toLowerCase()}".`,`Sebut "${L('Receive','Terima')} ${fq(po.qty)} ${uw(p.unit)} ${pn(p).toLowerCase()}".`));if(S.scene==='ops')refresh()},16000);
  }
  function receivePO(p){const po=S.orders.find(o=>o.item===p.id&&o.step===3&&!o.done);if(po){po.done=true;notify('ok',L(`PO #${po.no} received`,`PO #${po.no} diterima`),L('Stock updated and batch recorded.','Stok dikemas kini dan kelompok direkod.'))}}
  /* compact pipeline board: one column per step with a count and the newest orders as small chips; tap a chip for details */
  function orderTracking(){
   const st=STEPS(),cols=st.map(()=>[]);
   S.orders.forEach((o,i)=>cols[o.done?3:Math.min(o.step,3)].push([o,i]));
   return `<div class="pboard" role="list" aria-label="${L('Order progress','Kemajuan order')}">${st.map((name,c)=>{const l=cols[c];
    return `<div class="pcol ${l.length?'on':''}" role="listitem"><div class="pcol-h"><span>${name}</span><b>${l.length}</b></div>${l.slice(0,2).map(([o,i])=>{const p=prod(o.item);return `<button class="pchip" data-po="${i}" aria-label="PO ${o.no} ${esc(pn(p))}">${esc(pn(p))}</button>`}).join('')}${l.length>2?`<small>+${l.length-2}</small>`:''}</div>`}).join('')}</div>`;
  }
  function poSheet(o){
   if(!o)return;const p=prod(o.item),st=STEPS(),cur=o.done?3:o.step,acts=[];
   if(!o.done&&isMgr()){
    if(S.live){acts.push({label:L('Receive stock','Terima stok'),kind:'ok',fn:()=>{hidePanel();ppAct('recvpo:'+o.poId)}},{label:L('Cancel order','Batal order'),fn:()=>{hidePanel();ppAct('cancelpo:'+o.poId)}})}
    else if(o.step===3)acts.push({label:L('Receive stock','Terima stok'),kind:'ok',fn:()=>{hidePanel();speakSim(`${L('Receive','Terima')} ${fq(o.qty)} ${uw(p.unit)} ${pn(p).toLowerCase()}`)}});
   }
   panel({state:`PO #${o.no}`,title:`${fq(o.qty)} ${U(p.unit)} ${pn(p)}`,body:o.done?`${o.sup} · ${L('Received','Diterima')}`:o.due?`${o.sup} · ${L('expected','dijangka')} ${dayStr(o.due)}`:o.sup,persist:true,
    html:`<div class="steps">${st.map((s,i)=>`<div class="st ${i<=cur?'on':''}"><i></i>${s}</div>`).join('')}</div>`,actions:acts});
  }
  track(document,'click',e=>{const b=e.target.closest('[data-po]');if(b)poSheet(S.orders[+b.dataset.po])});

  /* real daily numbers (database function daily_metrics): metric = cost | usage | waste | stock,
     n days ending today, shift = days further back (for the 'previous period' line), cat = one product id */
  function series(metric,n,o={}){
   const dl=S.daily,today=dl?dl.today:new Date().toLocaleDateString('en-CA'),by={};
   for(const r of (dl?dl.rows:[])){if(o.cat&&r.p!==o.cat)continue;const a=by[r.d]||(by[r.d]={uq:0,uc:0,wc:0,nc:0});a.uq+=r.uq;a.uc+=r.uc;a.wc+=r.wc;a.nc+=r.nc}
   const shift=o.shift||0,val={};
   if(metric==='stock'){/* stock value at the end of each day, rolled back from the value now */
    let v=o.cat?(prod(o.cat)?prod(o.cat).qty*prod(o.cat).cost:0):stockValue();
    for(let k=0;k<n+shift+1;k++){const key=DB.addDays(today,-k);val[key]=v;v-=by[key]?by[key].nc:0}
   }
   const out=[];
   for(let i=n-1;i>=0;i--){const key=DB.addDays(today,-(i+shift)),a=by[key]||{uq:0,uc:0,wc:0};
    out.push(metric==='stock'?Math.max(0,val[key]):metric==='cost'?a.uc:metric==='usage'?a.uq:a.wc)}
   return out;
  }
  const seriesN=n=>series('cost',n);


  /* rules: these settings change how the system behaves. Saved to the database (owner only); local only in the offline demo */
  const RKEY={lowAlert:'low_alert',expAlert:'expiry_alert',anomaly:'flag_anomaly',confirm:'confirm_voice',limit:'waste_approval_limit',adminFinance:'admin_can_see_finance',pushTaken:'push_taken',pushLow:'push_low',pushApproval:'push_approval',
   expDays:'expiring_soon_days',autonomy:'autonomy',autoLimit:'auto_order_limit',autoCap:'auto_order_daily_cap'};
  function setRule(patch){
   const before={};Object.keys(patch).forEach(k=>{before[k]=S.rules[k]});Object.assign(S.rules,patch);
   if(!S.live)return refresh();
   const db={};Object.keys(patch).forEach(k=>{db[RKEY[k]]=patch[k]});
   const save=()=>Object.keys(db)[0].startsWith('push_')?Push.setRule(...Object.entries(db)[0]):DB.updateSettings(db);
   return dbw(()=>save().catch(err=>{Object.assign(S.rules,before);throw err}));
  }
  function pickAutonomy(v){
   if(v===S.rules.autonomy)return;
   if(v!=='auto')return setRule({autonomy:v});
   const R=S.rules;
   panel({state:L('Auto-order','Auto-order'),title:L('Let SmartStock place orders?','Benarkan SmartStock buat order?'),persist:true,
    body:L(`SmartStock will place purchase orders by itself when each order is RM ${R.autoLimit} or less and the day's total stays within RM ${R.autoCap}. Drafts already waiting inside those limits are ordered now. Bigger orders still wait for your approval. You can change this any time.`,
      `SmartStock akan membuat pesanan sendiri bila setiap order RM ${R.autoLimit} atau kurang dan jumlah sehari tidak melebihi RM ${R.autoCap}. Draf yang sedang menunggu dalam had ini akan dipesan sekarang. Order lebih besar tetap menunggu kelulusan anda. Anda boleh tukar bila-bila masa.`),
    actions:[{label:L('Cancel','Batal'),fn:hidePanel},{label:L('Turn on auto-order','Hidupkan auto-order'),kind:'ok',fn:()=>{hidePanel();setRule({autonomy:'auto'})}}]});
  }






  track(document,'click',e=>{
   let b;
   if(S.pl.picked&&!e.target.closest('#stage .pl-tile')){S.pl.picked=false;plPatch()}
   if(b=e.target.closest('#stage [data-range]')){S.range=+b.dataset.range;refresh()}
   if(b=e.target.closest('#stage [data-pl]')){plAct(b.dataset.pl,b.dataset.id,b)}
   if(b=e.target.closest('#stage [data-an-go]')){S.an.metric=b.dataset.anGo;go('analytics')}
   if(b=e.target.closest('#stage [data-an-metric]')){S.an.metric=b.dataset.anMetric;refresh()}
   if(b=e.target.closest('#stage [data-an-range]')){S.an.range=+b.dataset.anRange;refresh()}
   if(b=e.target.closest('#stage [data-an-toggle]')){const k=b.dataset.anToggle;S.an[k]=!S.an[k];refresh()}
   if(b=e.target.closest('#stage [data-an-cat]')){const c=b.dataset.anCat;S.an.cat=S.an.cat===c?null:c;refresh()}
   if(b=e.target.closest('#stage [data-rule]')){const k=b.dataset.rule;b.setAttribute('aria-checked',!S.rules[k]);setRule({[k]:!S.rules[k]})}
   if(b=e.target.closest('#stage [data-autonomy]'))pickAutonomy(b.dataset.autonomy);
   if(b=e.target.closest('#stage [data-ai-set]'))aiSettings();
  });
  /* sliders move the number while dragging and save when released */
  const SLIDERS={limit:'limit',autolimit:'autoLimit',autocap:'autoCap'};
  track(document,'input',e=>{const k=SLIDERS[e.target.id];if(k){const v=$('#'+e.target.id+'-v');if(v)v.textContent='RM '+e.target.value}});
  track(document,'change',e=>{const id=e.target.id,k=SLIDERS[id];if(k)setRule({[k]:+e.target.value});else if(id==='expdays')setRule({expDays:+e.target.value})});

  /* login, account, chrome */

  function enter(role,want){
   S.role=role;S.scene=want&&want!=='login'&&allowed(want)?want:'home';if(opts.onNavigate)opts.onNavigate(S.scene,true);if(S.scene==='audit'&&S.live)loadAudit(true);S.filter='all';S.draft=null;S.user=role;$('#login').hidden=true;
   render(true);startHints();applyChrome();clearLive();
  }
  track(document,'click',e=>{
   let b;
   if(b=e.target.closest('[data-enter]'))enter(b.dataset.enter);
   if(b=e.target.closest('[data-llang]'))setLang(S.lang==='ms'?'en':'ms');
  });
  $('#t-user').onclick=()=>go('profile');
  const logout=async()=>{await Push.off().catch(()=>{});S.push=S.pushSaved=undefined;clearLive();closeDrawer();hidePanel();closeCmd();closeMenu();S.user=null;DB.signOut();clearData();renderLogin();$('#login').hidden=false;if(opts.onNavigate)opts.onNavigate('login')};
  function applyChrome(){
   $('#biz').textContent=S.me&&S.me.company?S.me.company:'SmartStock';
   const av=S.photos&&S.photos.avatar;$('#t-user').innerHTML=av?`<img src="${esc(av)}" alt="">`:esc(who()[0]||'');$('#t-user').title=who()+' · '+roleName(S.role);
   $('#t-user').style.background=S.role==='owner'?'var(--accent)':S.role==='admin'?'#AF52DE':'var(--ok)';
   updateBell();
  }
  const _applyStatic=applyStatic;applyStatic=()=>{_applyStatic();applyChrome()};
  const _setLang=setLang;setLang=l=>{_setLang(l);renderLogin();if(S.drawer)drawDrawer()};
  const _go=go;go=s=>{closeDrawer();_go(s)};
  track(document,'keydown',e=>{if(e.key==='Escape')closeDrawer()});


  /* ================= Apple ecosystem layer ================= */
  const ringMetrics=p=>{const cover=p.qty/p.avg;return [
   {k:'stock',v:clamp(p.qty/p.cap*100,3,100),crit:p.qty<=p.reorder,label:L('Stock','Stok'),val:`${fq(p.qty)} ${U(p.unit)}`},
   {k:'fresh',v:p.exp>=14?100:clamp(p.exp/14*100,3,100),crit:p.exp<=3,label:L('Freshness','Kesegaran'),val:p.exp>=14?L('Good','Baik'):`${p.exp} ${L('days','hari')}`},
   {k:'cover',v:clamp(cover/5*100,3,100),crit:cover<1,label:L('Cover','Tempoh'),val:eta(p)}]};
  function ringSet(vals,s,sw,delay=0){
   const c=s/2;
   return `<svg class="ringsvg" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true">`+vals.map((r,i)=>{
    const rad=c-sw/2-1-i*(sw+3),cr=r.crit?' c-crit':'';
    return `<circle class="t c-${r.k}${cr}" cx="${c}" cy="${c}" r="${rad}" stroke-width="${sw}" pathLength="100" stroke-dasharray="100 0"/><circle class="p c-${r.k}${cr}" cx="${c}" cy="${c}" r="${rad}" stroke-width="${sw}" pathLength="100" stroke-dasharray="${r.v.toFixed(1)} 100" style="animation-delay:${delay+i*130}ms"/>`}).join('')+'</svg>';
  }
  const itemTone=p=>p.qty<=p.reorder?'bad':p.exp<=3?'warn':'ok';

  /* stock: one Activity-style ring set per item */


  /* home: widgets */





  /* inspector sheet with big rings */
  function drawDrawer(){
   const p=prod(S.drawer);if(!p)return;
   const low=p.qty<=p.reorder,tone=itemTone(p),n=pn(p).toLowerCase(),m=ringMetrics(p);
   const h=hist(p),mx=Math.max(...h,.01)*1.15,W=420,H=90,bw=22,gap=(W-bw*14)/13;
   const bars=h.map((v,i)=>{const bh=v/mx*H,x=i*(bw+gap),d=i===13?L('Today','Hari ini'):dateStr(i-13);return `<rect x="${x}" y="${H-bh}" width="${bw}" height="${bh}" rx="7" fill="${i===13?'var(--accent)':'var(--accent-soft)'}" data-tip="${d}: ${fq(v)} ${U(p.unit)}"/>`}).join('');
   const ay=H-p.avg/mx*H;
   const soonDay=DB.addDays(new Date().toLocaleDateString('en-CA'),S.rules.expDays||3);
   const bt=(p.batches||[]).map(b=>`<tr><td>${esc(b.id)}${b.sup?`<small style="display:block;color:var(--ink-2)">${esc(b.sup)}</small>`:''}</td><td>${dayStr(b.rec)}</td><td>${b.exp?`<span class="pill ${b.exp<=soonDay?'warn':''}">${dayStr(b.exp)}</span>`:'-'}</td><td style="text-align:right">${fq(b.qty)} ${U(p.unit)}${canFin()&&b.cost!=null?`<small style="display:block;color:var(--ink-2)">${rm(b.cost)}/${U(p.unit)}</small>`:''}</td></tr>`).join('');
   const mv=S.moves.filter(x=>x.p===p.id).slice(0,5).map(x=>`<div><i class="${x.type==='receive'?'up':'dn'}">${ic(x.type==='receive'?'up':'down',15)}</i><span>${{usage:L('Used','Digunakan'),receive:L('Received','Diterima'),waste:L('Wasted','Dibuang')}[x.type]} ${fq(x.q)} ${U(p.unit)}<br><small>${esc(x.who)}</small></span><small>${esc(x.t)}</small></div>`).join('')||`<p class="p-body">${L('No movements yet.','Belum ada pergerakan.')}</p>`;
   const act=[{l:L(`Use 1 ${U(p.unit)}`,`Guna 1 ${U(p.unit)}`),s:`${L('Use','Guna')} 1 ${uw(p.unit)} ${n}`},{l:L(`Receive 10 ${U(p.unit)}`,`Terima 10 ${U(p.unit)}`),s:`${L('Receive','Terima')} 10 ${uw(p.unit)} ${n}`},...(S.role==='admin'?[{l:`Order ${suggest(p)} ${U(p.unit)}`,s:orderSay(p)}]:[])];
   $('#drawer').innerHTML=`<div class="dr-top"><div><span class="pill ${tone}">${low?L('Low stock','Stok rendah'):p.exp<=3?L('Expiring soon','Hampir luput'):L('Healthy','Baik')}</span><h2>${pn(p)}</h2></div><button class="p-x" data-dclose="1" aria-label="${L('Close','Tutup')}">${ic('x',16)}</button></div>
   <div class="dr-hero"><div class="dr-big"><b>${fq(p.qty)}</b><small>${U(p.unit)}${p.reorder?' · '+L(`reorder at ${fq(p.reorder)}`,`susun semula pada ${fq(p.reorder)}`):''}</small></div><span class="lvbar lg ${tone}"><i style="--w:${clamp(p.qty/p.cap*100,3,100).toFixed(1)}%"></i><u style="left:${clamp(p.reorder/p.cap*100,0,100).toFixed(1)}%"></u></span>
    <div class="dr-leg">${m.slice(1).map(r=>`<div><b${r.crit?' style="color:var(--r-crit)"':''}>${r.val}</b>${r.label}</div>`).join('')}</div></div>
   <div class="facts" style="margin-top:16px"><div><b>${esc(p.sup)}</b><span>${L('supplier','pembekal')}</span></div><div><b>${p.shelf?`${p.shelf} ${L('days','hari')}`:'-'}</b><span>${L('shelf life','hayat simpanan')}</span></div><div><b>${p.price?`${rm(p.price)}/${U(p.unit)}`:'-'}</b><span>${L('selling price','harga jualan')}</span></div>${canFin()?`<div><b>${p.cost?`${rm(p.cost)}/${U(p.unit)}`:'-'}</b><span>${L('unit cost','kos seunit')}</span></div><div><b>${p.cost?rm(p.qty*p.cost):'-'}</b><span>${L('value','nilai')}</span></div>`:''}</div>
   <div class="dr-h">${L('Usage, last 14 days','Penggunaan, 14 hari lalu')}</div>
   ${h.some(v=>v>0)?`<svg class="spark" viewBox="0 0 ${W} ${H}" role="img" aria-label="${L('Usage chart','Carta penggunaan')}"><line x1="0" x2="${W}" y1="${ay}" y2="${ay}" stroke="var(--ink-2)" stroke-dasharray="3 5" opacity=".6"/>${bars}</svg>`:`<p class="meta">${L('No usage recorded yet.','Belum ada penggunaan direkod.')}</p>`}
   <div class="dr-h">${L('Batches','Kelompok')}</div><div class="tblwrap"><table class="tbl"><thead><tr><th>${L('Batch','Kelompok')}</th><th>${L('Received','Diterima')}</th><th>${L('Expires','Luput')}</th><th style="text-align:right">${L('Qty','Kuantiti')}</th></tr></thead><tbody>${bt||`<tr><td colspan="4">${L('No stock in hand.','Tiada stok.')}</td></tr>`}</tbody></table></div>
   <div class="dr-h">${L('Recent movements','Pergerakan terkini')}</div><div class="mv">${mv}</div>
   <div class="dr-h">${L('Say or tap','Sebut atau tekan')}</div><div class="p-chips" style="margin-top:0">${act.map(a=>`<button class="chip" data-dsay="${esc(a.s)}">${esc(a.l)}</button>`).join('')}</div>`;
  }

  /* dock (replaces the sidebar) with macOS-style magnification */
  const DKG={home:['#5AC8FA','#007AFF'],analytics:['#FF8AD8','#E5359B'],stock:['#FFB340','#FF7A00'],cost:['#4CD964','#1FAE4B'],fresh:['#5EE0D0','#14A7B8'],watch:['#FFD60A','#FF9F0A'],ops:['#FF6B5E','#E5243B'],people:['#C98BF5','#8B3FD1'],audit:['#7D8CFF','#4A4FD6'],rules:['#A8A8B0','#6B6B73']};
  function renderPetals(){
   const di=$('#dockitems'),keep=di.scrollLeft;
   di.innerHTML=navList().map(([id,en,ms,icon])=>{const g=DKG[id],b=id==='ops'&&pending().length?`<u>${pending().length}</u>`:'';
    return `<button class="dk ${S.scene===id?'on':''}" data-nav="${id}" data-label="${L(en,ms)}" aria-label="${L(en,ms)}" style="background:linear-gradient(160deg,${g[0]},${g[1]})">${ic(icon,26)}${b}</button>`}).join('');
   di.scrollLeft=keep;
   const on=di.querySelector('.on');
   if(on&&di.scrollWidth>di.clientWidth){const dr=di.getBoundingClientRect(),or=on.getBoundingClientRect();if(or.left<dr.left+8||or.right>dr.right-8)di.scrollLeft+=or.left-dr.left-(dr.width-or.width)/2}
  }
  $('#dockitems').addEventListener('click',e=>{const b=e.target.closest('[data-nav]');if(!b)return;b.classList.remove('bounce');void b.offsetWidth;b.classList.add('bounce');go(b.dataset.nav)});
  const dockEl=$('.dock'),dockBtns=()=>$$('.dk,#orb',dockEl);
  dockEl.addEventListener('pointermove',e=>{if(e.pointerType==='touch')return;
   dockBtns().forEach(el=>{const r=el.getBoundingClientRect(),d=e.clientX-(r.left+r.width/2),s=1+.66*Math.exp(-(d*d)/(2*58*58));el.style.scale=s.toFixed(3);el.style.translate=`0 ${(-(s-1)*8).toFixed(1)}px`})});
  dockEl.addEventListener('pointerleave',()=>dockBtns().forEach(el=>{el.style.scale='';el.style.translate=''}));

  /* dynamic island: voice states + live alerts */
  function setOrb(s){$('#orb').dataset.state=s;const i=$('#island');i.dataset.state=s;if(s!=='idle')i.dataset.mode=''}
  const islQ=[];let islBusy=false;
  function pumpIsland(){
   if(islBusy||!islQ.length)return;
   const i=$('#island');if(i.dataset.state!=='idle'){setTimeout(pumpIsland,900);return}
   islBusy=true;const n=islQ.shift();
   $('#isl-ic').className=n.tone;$('#isl-ic').innerHTML=ic(n.tone==='ok'?'check':'alert',16);$('#isl-t').textContent=n.title;$('#isl-b').textContent=n.body;
   i.dataset.mode='note';
   setTimeout(()=>{if(i.dataset.mode==='note')i.dataset.mode='';islBusy=false;setTimeout(pumpIsland,450)},4800);
  }
  function notify(tone,title,body){S.notes.unshift({tone,title,body,t:new Date(),read:false});updateBell();islQ.push({tone,title,body});pumpIsland()}
  $('#island').onclick=()=>{if($('#island').dataset.state==='idle')cmdEl.classList.contains('show')?closeCmd():openCmd()};

  /* segmented controls: sliding thumb */
  function syncSegs(){
   $$('.seg').forEach(sg=>{let th=sg.querySelector('.thumb');if(!th){th=document.createElement('i');th.className='thumb';sg.prepend(th)}
    const b=sg.querySelector('[aria-pressed=true]');if(!b||!b.offsetWidth){th.style.width='0px';return}
    th.style.width=b.offsetWidth+'px';th.style.transform=`translateX(${b.offsetLeft-2}px)`});
  }
  new MutationObserver(()=>requestAnimationFrame(syncSegs)).observe(root,{subtree:true,attributes:true,attributeFilter:['aria-pressed'],childList:true});
  track(window,'resize',syncSegs);

  /* specular light, 3D tilt, cost scrubbing, haptics */
  track(document,'pointermove',e=>{
   const el=e.target.closest&&e.target.closest('.w,.tile,.rcard,.po,.sup');
   if(el&&e.pointerType!=='touch'){const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    el.style.setProperty('--mx',(x*100).toFixed(0)+'%');el.style.setProperty('--my',(y*100).toFixed(0)+'%');
    }
   const bn=$('#bn');if(bn){if(!bn.dataset.orig)bn.dataset.orig=bn.textContent;
    const rc=e.target.closest&&e.target.closest('.chart rect[data-tip]');const m=rc&&rc.dataset.tip.match(/RM [\d,]+/);bn.textContent=m?m[0]:bn.dataset.orig}
  });
  track(document,'click',e=>{if(e.target.closest('button')){try{navigator.vibrate&&navigator.vibrate(6)}catch(x){}}},true);

  /* "Continue with Google": shown only once the Supabase project has the Google provider switched on */
  const googleBtn=()=>S.googleOn?`<div class="lg-sep"><span>${L('or','atau')}</span></div><button class="lg-ggl" type="button" data-google="1"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.6 5.9c4.4-4.1 7-10.1 7-17.6z"/><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.3 0 11.7-2.1 15.6-5.7l-7.6-5.9c-2.1 1.4-4.8 2.3-8 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z"/></svg><span>${L('Continue with Google','Teruskan dengan Google')}</span></button>`:'';
  track(document,'click',e=>{
   const b=e.target.closest('#login [data-google]');if(!b)return;
   b.disabled=true;DB.signInWithGoogle().catch(x=>{b.disabled=false;const m=$('#lg-err');if(m)m.textContent=L('Could not start Google sign-in: ','Tidak dapat mulakan log masuk Google: ')+String(x&&x.message||x)});
  });

  /* sign-in: one lock-screen style form. The role comes from the account that signs in (Supabase Auth). */
  function renderLogin(){
   if(S.authMode==='register'||S.authMode==='setup')return renderAuthAlt();
   const keep=$('#lg-user')?{u:$('#lg-user').value,p:$('#lg-pass').value,f:document.activeElement&&document.activeElement.id}:null;
   $('#login').innerHTML=`<form class="lg-card" id="lg-form" novalidate>
     <i class="lg-av"><svg width="44" height="44" viewBox="0 0 28 28" aria-hidden="true"><circle cx="14" cy="14" r="11" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-dasharray="52 100" stroke-linecap="round" transform="rotate(-90 14 14)"/><circle cx="14" cy="14" r="6" fill="none" stroke="#FF3D8B" stroke-width="3" stroke-dasharray="26 100" stroke-linecap="round" transform="rotate(-90 14 14)"/></svg></i>
     <h2 class="lg-title">${L('Sign in to SmartStock','Log masuk ke SmartStock')}</h2>
     <p class="lg-sub">SmartStock Intelligence</p>
     <label class="lg-f"><span>${L('Username or email','Nama pengguna atau e-mel')}</span><input id="lg-user" name="username" autocomplete="username" enterkeyhint="next" autocapitalize="none" spellcheck="false"></label>
     <label class="lg-f"><span>${L('Password','Kata laluan')}</span><div class="lg-pw"><input id="lg-pass" name="password" type="password" autocomplete="current-password" enterkeyhint="go"><button type="button" class="lg-eye" data-lpw="1" aria-pressed="false">${L('Show','Tunjuk')}</button></div></label>
     <p class="lg-err" id="lg-err" role="alert"></p>
     <button class="lg-go" type="submit">${L('Sign in','Log masuk')}</button>
     ${googleBtn()}
     ${DB.dataReady?`<button class="lg-link" type="button" data-auth="register">${L('New company? Create an account','Syarikat baru? Cipta akaun')}</button>`:`<p class="lg-err" role="alert">${L('Supabase is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY, then rebuild.','Supabase belum dikonfigurasi. Tetapkan VITE_SUPABASE_URL dan VITE_SUPABASE_PUBLISHABLE_KEY, kemudian bina semula.')}</p>`}
     ${S.authMsg?`<p class="lg-hint" role="status">${esc(S.authMsg)}</p>`:''}
    </form>
    <div class="lg-foot"><button class="tbtn" data-llang="1">${ic('mic',16)}<span>${S.lang==='ms'?'Bahasa Melayu':'English'}</span></button></div>`;
   if(keep){$('#lg-user').value=keep.u;$('#lg-pass').value=keep.p}
   const f=keep&&keep.f&&$('#'+keep.f);
   if(f)f.focus({preventScroll:true});
   else if(!$('#login').hidden)setTimeout(()=>{const i=$('#lg-user');if(i)i.focus({preventScroll:true})},60);
  }
  track(document,'click',e=>{
   const b=e.target.closest('#login [data-lpw]');if(!b)return;
   const i=$('#lg-pass'),on=i.type==='password';i.type=on?'text':'password';b.setAttribute('aria-pressed',on);b.textContent=on?L('Hide','Sembunyi'):L('Show','Tunjuk');
  });
  track(document,'submit',e=>{
   const form=e.target;if(!form||form.id!=='lg-form')return;
   e.preventDefault();
   const u=$('#lg-user').value.trim().toLowerCase(),p=$('#lg-pass').value,err=$('#lg-err');
   const fail=msg=>{err.textContent=msg;form.classList.remove('shake');void form.offsetWidth;form.classList.add('shake');const i=$('#lg-pass');i.value='';i.focus()};
   if(!u||!p){fail(L('Enter your username and password.','Masukkan nama pengguna dan kata laluan.'));return}
   if(!DB.dataReady){fail(L('Supabase is not configured.','Supabase belum dikonfigurasi.'));return}
   err.textContent='';
   const btn=form.querySelector('.lg-go');btn.disabled=true;btn.textContent=L('Signing in…','Log masuk…');
   DB.signIn(u,p).then(()=>DB.loadAll()).then(d=>{applyData(d);enter(d.me.role);setTimeout(renderLogin,1000)})
    .catch(e=>{if(e&&e.code==='NO_COMPANY'){S.authMode='setup';S.setupTab='create';renderLogin();return}
     DB.signOut();const m=String(e&&e.message||'');btn.disabled=false;btn.textContent=L('Sign in','Log masuk');
     fail(/no company/i.test(m)?L('This account has no company yet.','Akaun ini belum ada syarikat.'):/invalid login/i.test(m)?L('Wrong username or password.','Nama pengguna atau kata laluan salah.'):L('Could not sign in: ','Gagal log masuk: ')+m)});
  });


  /* register (step 1) and company setup (step 2: create a company or join with an invite code) */
  function renderAuthAlt(){
   const setup=S.authMode==='setup',tab=S.setupTab||'create';
   const f=(id,label,type,ph)=>`<label class="lg-f"><span>${label}</span><input id="${id}" type="${type||'text'}" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="${esc(ph||'')}"></label>`;
   const body=!setup?`<h2 class="lg-title">${L('Create your account','Cipta akaun anda')}</h2><p class="lg-sub">${L('Step 1 of 2: your login','Langkah 1 daripada 2: log masuk anda')}</p>`
      +f('rg-email',L('Email','E-mel'),'email','you@company.com')+f('rg-pass',L('Password (6 or more characters)','Kata laluan (6 aksara atau lebih)'),'password')
     :`<h2 class="lg-title">${L('Set up your company','Sediakan syarikat anda')}</h2><p class="lg-sub">${L('Step 2 of 2','Langkah 2 daripada 2')}</p>
      <div class="lg-tabs"><button type="button" class="lg-tab" data-stab="create" aria-pressed="${tab==='create'}">${L('New company','Syarikat baru')}</button><button type="button" class="lg-tab" data-stab="join" aria-pressed="${tab==='join'}">${L('Join with code','Sertai dengan kod')}</button></div>`
      +(tab==='create'?f('su-company',L('Company name','Nama syarikat'),'text','Kedai Buah Segar')+f('su-reg',L('Registration number (optional)','No. pendaftaran (pilihan)'),'text','')
        :f('su-code',L('Invite code','Kod jemputan'),'text','A1B2C3D4'))+f('su-name',L('Your name','Nama anda'),'text','');
   $('#login').innerHTML=`<form class="lg-card" id="${setup?'su-form':'rg-form'}" novalidate>${body}<p class="lg-err" id="lg-err" role="alert"></p>
     <button class="lg-go" type="submit">${setup?(tab==='create'?L('Create company','Cipta syarikat'):L('Join company','Sertai syarikat')):L('Continue','Teruskan')}</button>
     ${setup?'':googleBtn()}
     <button class="lg-link" type="button" data-auth="${setup?'out':'login'}">${setup?L('Sign out','Log keluar'):L('Back to sign in','Kembali ke log masuk')}</button></form>
    <div class="lg-foot"><button class="tbtn" data-llang="1">${ic('mic',16)}<span>${S.lang==='ms'?'Bahasa Melayu':'English'}</span></button></div>`;
   setTimeout(()=>{const i=$('#login input');if(i)i.focus({preventScroll:true})},60);
  }
  const finishLogin=()=>DB.loadAll().then(d=>{applyData(d);S.authMode=null;S.authMsg='';enter(d.me.role);setTimeout(renderLogin,1000)});
  track(document,'click',e=>{
   let b;
   if(b=e.target.closest('#login [data-auth]')){const a=b.dataset.auth;S.authMsg='';
    if(a==='out'){DB.signOut();S.authMode=null}else S.authMode=a==='register'?'register':null;renderLogin()}
   if(b=e.target.closest('#login [data-stab]')){S.setupTab=b.dataset.stab;renderLogin()}
  });
  track(document,'submit',e=>{
   const form=e.target;if(!form||(form.id!=='rg-form'&&form.id!=='su-form'))return;e.preventDefault();
   const err=$('#lg-err'),btn=form.querySelector('.lg-go'),label=btn.textContent,v=id=>($('#'+id)?$('#'+id).value.trim():'');
   const fail=m=>{err.textContent=m;btn.disabled=false;btn.textContent=label};
   const busy=()=>{err.textContent='';btn.disabled=true;btn.textContent='…'};
   if(form.id==='rg-form'){
    const em=v('rg-email'),pw=$('#rg-pass').value;
    if(!/^\S+@\S+\.\S+$/.test(em))return fail(L('Enter a valid email.','Masukkan e-mel yang sah.'));
    if(pw.length<6)return fail(L('Password needs 6 or more characters.','Kata laluan perlu 6 aksara atau lebih.'));
    busy();
    DB.signUp(em,pw).then(d=>{
     if(d.session){S.authMode='setup';S.setupTab='create'}
     else{S.authMode=null;S.authMsg=L('Account created. Open the email we sent to confirm it, then sign in.','Akaun dicipta. Buka e-mel pengesahan, kemudian log masuk.')}
     renderLogin()}).catch(x=>fail(String(x&&x.message||x)));
    return;
   }
   const tab=S.setupTab||'create',nm=v('su-name');
   if(tab==='create'&&!v('su-company'))return fail(L('Enter your company name.','Masukkan nama syarikat.'));
   if(tab==='join'&&!v('su-code'))return fail(L('Enter the invite code.','Masukkan kod jemputan.'));
   if(!nm)return fail(L('Enter your name.','Masukkan nama anda.'));
   busy();
   (tab==='create'?DB.createCompany(v('su-company'),v('su-reg'),nm):DB.joinCompany(v('su-code'),nm)).then(finishLogin).catch(x=>fail(String(x&&x.message||x)));
  });

  const _enter=enter;enter=(role,want)=>{const l=$('#login');l.classList.add('leave');setTimeout(()=>{l.classList.remove('leave');_enter(role,want)},600)};




  /* ---- profile page: photo, cover, name, language, log out ---- */
  const pickInput=document.createElement('input');pickInput.type='file';pickInput.accept='image/*';
  let pickKind='avatar';
  const PHOTO={avatar:[320,320],cover:[1200,400]};
  pickInput.onchange=()=>{const f=pickInput.files&&pickInput.files[0];pickInput.value='';if(f)savePhoto(pickKind,f)};
  /* crop the middle to the right shape and shrink, so the upload is small */
  function shrink(file,[w,h]){
   return new Promise((res,rej)=>{const url=URL.createObjectURL(file),img=new Image();
    img.onload=()=>{const s=Math.max(w/img.width,h/img.height),c=document.createElement('canvas');c.width=w;c.height=h;
     c.getContext('2d').drawImage(img,(w-img.width*s)/2,(h-img.height*s)/2,img.width*s,img.height*s);URL.revokeObjectURL(url);res(c.toDataURL('image/jpeg',0.82))};
    img.onerror=()=>{URL.revokeObjectURL(url);rej(new Error(L('That file is not a picture.','Fail itu bukan gambar.')))};img.src=url});
  }
  const photosReady=()=>{if(S.live&&S.photos)return true;
   panel({state:L('Photos','Gambar'),tone:'warn',title:S.live?L('Photos are not set up yet.','Gambar belum disediakan.'):L('This needs a signed-in account.','Ini perlukan akaun yang log masuk.'),body:S.live?'SQL 0020':'',ttl:6000});return false};
  function savePhoto(kind,file){
   panel({state:L('Photos','Gambar'),title:L('Saving the photo…','Menyimpan gambar…'),persist:true});
   ppDone(shrink(file,PHOTO[kind]).then(data=>DB.setPhoto(kind,data,S.photos[kind+'Path'])),L('Photo saved','Gambar disimpan'));
  }
  function pickPhoto(kind){if(!photosReady())return;pickKind=kind;pickInput.click()}
  /* another person's profile: the owner sees anyone, an admin sees staff */
  const canSee=m=>!!m&&!!S.me&&m.id!==S.me.id&&(isOwner()||(isMgr()&&m.role==='staff'));
  function openMember(id){const m=(S.team||[]).find(x=>x.id===id);if(!canSee(m))return deny();hidePanel();go('profile');S.viewId=id;refresh()}
  function editName(){
   if(!S.live)return photosReady();
   const user=S.photos?`<label for="fm-user">Username</label><input id="fm-user" value="${esc(S.photos.username)}" maxlength="20" autocapitalize="none" autocorrect="off" spellcheck="false" placeholder="aina.99">`:'';
   fmPanel({state:L('Profile','Profil'),title:user?L('Your name and username','Nama dan username'):L('Your name','Nama anda'),html:`<label for="fm-name">${L('Full name','Nama penuh')}</label><input id="fm-name" value="${esc(who())}" maxlength="60" autocomplete="name">${user}`,
    cta:L('Save','Simpan'),check:v=>!v.name?L('Type your name.','Taip nama anda.'):v.user&&!/^[a-z0-9_.]{3,20}$/.test(v.user.toLowerCase())?L('Username: 3 to 20 letters, numbers, dot or underscore.','Username: 3 hingga 20 huruf, nombor, titik atau _.'):'',
    run:v=>DB.setNames(v.name,v.user===undefined?undefined:v.user.toLowerCase()),done:L('Profile saved','Profil disimpan')});
  }
  /* notifications on this phone (push.js) */
  function syncPush(){return Push.state().then(s=>{if(s===S.push)return;S.push=s;if(S.scene==='profile')refresh()})}
  async function setPush(want){
    if(S.pushBusy!==undefined)return;
    const show=()=>{if(S.scene==='profile')refresh()};
    S.pushBusy=want;show();
    try{if(want)await Push.on(S.lang);else await Push.off();
      notify('ok',want?L('Notifications are on.','Notifikasi dihidupkan.'):L('Notifications are off.','Notifikasi dimatikan.'),'')}
    catch(e){notify('warn',e.message==='blocked'?L('Your phone blocked notifications. Allow them in Settings.','Telefon anda sekat notifikasi. Benarkan dalam Settings.'):L('Could not turn notifications on. Try again.','Tak dapat hidupkan notifikasi. Cuba lagi.'),'')}
    await syncPush();S.pushBusy=undefined;show();
  }
  const askLogout=said=>ask({state:L('Log out','Log keluar'),said,title:L('Log out now?','Log keluar sekarang?'),yes:L('Log out','Log keluar')},logout);
  track(document,'click',e=>{
   const b=e.target.closest('#stage [data-pf]');if(!b)return;
   const a=b.dataset.pf;
   if(a==='tab-act'||a==='tab-set'){S.pfTab=a.slice(4);refresh()}
   else if(a==='avatar'||a==='cover')pickPhoto(a);
   else if(a==='name')editName();
   else if(a==='lang'){setLang(S.lang==='ms'?'en':'ms');refresh()}
   else if(a.startsWith('see:'))openMember(a.slice(4));
   else if(a==='back')go('profile');
   else if(a==='logout')askLogout();
   else if(a==='push')setPush(S.push!=='on'); // ignored while one is already running
   else if(a==='pushtest')ppDone(Push.test(),L('Test sent','Ujian dihantar'));
   else if(a==='rmphoto'&&photosReady())ask({state:L('Photos','Gambar'),tone:'warn',title:L('Remove your photo and cover?','Buang gambar profil dan cover?'),yes:L('Remove','Buang')},
    ()=>ppDone(Promise.all(['avatar','cover'].filter(k=>S.photos[k+'Path']).map(k=>DB.setPhoto(k,null,S.photos[k+'Path']))),L('Photos removed','Gambar dibuang')));
  });

  /* ---- register scenes (src/smartstock/scenes/*.js) ---- */
  const api={
    get S(){return S},
    get L(){return L},
    get sayHint(){return sayHint},
    get aiOn(){return aiConfigured()||S.live},
    get targetMessage(){return targetMessage},
    get aiBase(){return aiBase()},
    get examples(){return examples},
    get ic(){return ic},
    get ringSet(){return ringSet},
    get P(){return P},
    get costToday(){return costToday},
    get costAvg(){return costAvg},
    get pending(){return pending},
    get isOwner(){return isOwner},get isMgr(){return isMgr},get canFin(){return canFin},get who(){return who},get roleName(){return roleName},
    get clamp(){return clamp},
    get seriesN(){return seriesN},
    get series(){return series},
    get pn(){return pn},
    get eta(){return eta},
    get esc(){return esc},
    get orderSay(){return orderSay},
    get suggest(){return suggest},
    get taskText(){return taskText},
    get runDays(){return runDays},
    get aiTag(){return aiTag},
    get U(){return U},
    get fq(){return fq},
    get greet(){return greet},
    get rm0(){return rm0},
    get ringMetrics(){return ringMetrics},
    get itemTone(){return itemTone},
    get stockValue(){return stockValue},
    get sh(){return sh},
    get dateStr(){return dateStr},
    get reqTitle(){return reqTitle},
    get byName(){return byName},
    get dayStr(){return dayStr},
    get canSee(){return canSee},
    get reqReason(){return reqReason},
    get orderTracking(){return orderTracking}
  };
  for(const m of Object.values(sceneModules))Object.assign(SCENES,m.default(api));

  /* ---- device size and on-screen keyboard ----
   * data-device on #ss-root is phone (up to 640px), tablet (up to 1024px) or desktop. The layout itself is CSS media queries
   * in voice.css; this attribute just names the current mode (handy when testing). --kb is the height the phone keyboard covers. */
  const mqPhone=matchMedia('(max-width:640px)'),mqTablet=matchMedia('(max-width:1024px)');
  const setDevice=()=>{root.dataset.device=mqPhone.matches?'phone':mqTablet.matches?'tablet':'desktop'};
  setDevice();track(mqPhone,'change',setDevice);track(mqTablet,'change',setDevice);
  const vv=window.visualViewport;
  function syncKeyboard(){const kb=vv?Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)):0;root.style.setProperty('--kb',kb+'px');root.classList.toggle('kb-open',kb>120)}
  if(vv){track(vv,'resize',syncKeyboard);track(vv,'scroll',syncKeyboard)}

  /* ---- boot ---- */
  if(opts.scene&&opts.scene!=='login')S.scene=opts.scene;
  renderLogin();$('#login').hidden=!!S.user;applyStatic();
  if(DB.dataReady){
   const q=new URLSearchParams(location.hash.replace(/^#/,'')+'&'+location.search.replace(/^\?/,'')),oe=q.get('error_description');
   if(oe){S.authMsg=L('Sign-in was not completed: ','Log masuk tidak selesai: ')+oe.replace(/\+/g,' ');history.replaceState(null,'',location.pathname)}
   if(/[?&]new=1/.test(location.search)&&!S.user){S.authMode='register';renderLogin()}
   DB.providers().then(p=>{S.googleOn=!!p.google;if(!S.user)renderLogin()}).catch(()=>{});
  }
  if(DB.dataReady&&!S.user)DB.currentUser().then(u=>u&&!S.user?DB.loadAll().then(d=>{if(S.user)return;applyData(d);enter(d.me.role,opts.scene)}):0).catch(e=>{if(e&&e.code==='NO_COMPANY'&&!S.user){S.authMode='setup';S.setupTab='create';renderLogin()}});

  render(true);startHints();syncSegs();
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(syncSegs);
  return {
    show(scene) {
      if (scene === 'login') { clearLive(); closeDrawer(); hidePanel(); S.user = null; renderLogin(); $('#login').hidden = false; return; }
      if (!S.user) return;
      if (S.scene !== scene) { go(scene); if (opts.onNavigate) opts.onNavigate(S.scene, true); }
    },
    destroy() {
      offs.forEach((f) => f());
      clearLive(); clearInterval(hintTimer); stopCam(); stopWatch();
      try { rec && rec.abort(); } catch (e) { /* mic not running */ }
      if (rc) { rc.cancel(); rc = null; }
      root.remove();
    },
  };
}
