// Fallback chain + recipe target check, with fakes for the AI service and the Worker. Run: node src/smartstock/test/visionFlow.test.mjs
import { smartScan, targetCheck, targetMessage, fromBackup, askBackup, scaleWeight, scanRow, shopWeights, isMixed, fitFrame } from '../visionFlow.js';
import { toScanResult } from '../aiClient.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const L=(en)=>en;
const svc=(items,weight=null)=>({items,weight,elapsed_ms:5});
const item=(o)=>({fruit:'banana',freshness:'fresh',stage:'fresh',confidence:0.95,needs_confirmation:false,reason:null,bbox:{x1:0},inspection_row:{a:1},...o});
const claude={found:true,fruit:'banana',stage:'rotten',confidence:0.9,count:4,grams_each:120,reason:'Black skin.'};
let backupCalls=0;
const deps=(own,b=claude,conf=true)=>({aiConfigured:()=>conf,inspectPhoto:async()=>{if(own instanceof Error)throw own;return own},askBackup:async()=>{backupCalls++;return b}});

let r=await smartScan('f',{deps:deps(svc([item({fruit:'orange'}),item({fruit:'orange',freshness:'rotten',needs_confirmation:true})],{count:2,grams:300}))});
ok(r.source==='model'&&isMixed(r.fruits)&&backupCalls===0&&r.fruits.map(f=>f.state).join()==='fresh,check','mixed photo: per-fruit answer kept, backup not allowed to replace it');
shopWeights(r,()=>210);
ok(r.fruits.every(f=>f.g===210)&&r.weight.grams===300,'mixed photo: each row uses the shop piece weight');
r=shopWeights({fruit:'apple',fruits:[],weight:{count:4,grams:720,low_g:560,high_g:920}},()=>137.5);
ok(r.weight.grams===550&&r.weight.count===4,'one kind: total re-weighed with the shop piece weight');
const v=fitFrame(1600,900,[[300,300,200,200],[1100,300,200,200]]);
ok(v.cover&&v.w===1200&&v.x===200&&v.x<=300&&v.x+v.w>=1300,'wide photo: fills the frame and keeps every box in view');
ok(!fitFrame(1600,900,[[0,300,200,200],[1400,300,200,200]]).cover,'boxes too far apart: show the whole photo');
r=await smartScan('f',{deps:deps(svc([item()],{count:3,grams:360}))});
ok(r.source==='model'&&!r.needs&&r.weight.grams===360&&backupCalls===0,'1. confident model answer: used as is, Claude not called');

r=await smartScan('f',{expectedFruit:'banana',deps:deps(svc([item({needs_confirmation:true,reason:'low confidence'})]))});
ok(r.source==='claude'&&r.stage==='rotten'&&r.weight.grams===480&&r.model.stage==='fresh','2. "check needed" -> Claude answers, model guess kept for comparison');

r=await smartScan('f',{deps:deps(svc([item({bbox:null})]))});
ok(r.source==='claude'&&r.fruit==='banana','2. no fruit detected -> Claude');

const down=Object.assign(new Error('network'),{kind:'network'});
r=await smartScan('f',{deps:deps(down)});
ok(r.source==='claude','2. our service down -> Claude');

r=await smartScan('f',{deps:deps(down,null)});
ok(r.source==='manual'&&r.manual&&r.why==='network','3. service down and Claude down -> manual entry');

r=await smartScan('f',{deps:deps(null,null,false)});
ok(r.source==='manual'&&r.why==='not_configured','3. no service address and no Claude -> manual entry');

r=await smartScan('f',{deps:deps(svc([item({needs_confirmation:true,reason:'semi'})]),null)});
ok(r.source==='model'&&r.needs,'Claude down but model has a guess -> keep guess, still check needed');

r=await smartScan('f',{deps:deps(svc([item({bbox:null})]),{found:false,stage:null,count:0,confidence:0.9})});
ok(r.source==='claude'&&r.none,'Claude looked and saw no fruit -> "no fruit" (retake)');

const fb=fromBackup({...claude,fruit:'apple',confidence:0.95,stage:'fresh'},'banana');
ok(fb.needs&&fb.reason.includes('you said banana'),'Claude sees a different fruit than the worker said -> check needed');
ok(fromBackup({...claude,confidence:0.5}).needs,'unsure Claude answer -> check needed');
ok(toScanResult(svc([])).needsBackup===true,'empty service answer flags backup');

ok((await askBackup('f',{deps:{accessToken:async()=>''}}))===null,'not signed in -> no Claude call');

// recipe target: 500 g of banana, about 120 g each
const t=(g)=>targetCheck(g,500,120);
ok(t(500).status==='ok'&&t(455).status==='ok'&&t(545).status==='ok','450-550 g is OK');
ok(t(430).status==='add'&&t(430).diffGrams===70&&t(430).pieces===1,'430 g (86%) -> add ~70 g, about 1 banana');
ok(t(300).status==='add_far'&&t(300).pieces===2,'300 g (60%) -> well short, ~2 bananas');
ok(t(580).status==='remove'&&t(700).status==='remove_far','580 g -> a little over, 700 g -> well over');
ok(targetCheck(100,0)===null,'no target -> null');
ok(targetMessage(t(430),'banana',L)==='Add about 70 g more (about 1 banana).','message: add');
ok(targetMessage(t(700),'banana',L).startsWith('Too much: take out about 200 g'),'message: remove');

// worker corrects the piece count: 3 bananas seen, 7 really there
const w3 = { count: 3, grams: 360, low_g: 270, high_g: 480 };
const w7 = scaleWeight(w3, 7);
ok(w7.count === 7 && w7.grams === 840 && w7.low_g === 630 && w7.high_g === 1120, 'count 3 -> 7 scales weight and range');
let w = w3; for (let i = 0; i < 40; i++) w = scaleWeight(w, w.count + 1); for (let i = 0; i < 40; i++) w = scaleWeight(w, w.count - 1);
ok(w.count === 3 && w.grams === 360 && w.low_g === 270, '40 x + then 40 x - comes back to the start (no rounding drift)');
ok(scaleWeight(w3, 0).count === 1 && scaleWeight(w3, -2).grams === 120, 'never below one piece');

// the row saved to inspections: the table only allows fresh / spoiled
const base = { fruit: 'banana', bad: true, conf: 91, source: 'model', needs: false, weight: { count: 3, grams: 359.6 }, row: { model_version: 'freshness_v4' } };
const ids = { companyId: 7, userId: 'u1', productId: 3 };
let sr = scanRow(base, ids);
ok(sr.freshness_label === 'spoiled' && sr.confidence_score === 0.91 && sr.weight_g === 360 && sr.piece_count === 3, 'scan row: rotten is saved as spoiled, 91% as 0.91, grams rounded');
ok(sr.company_id === 7 && sr.user_id === 'u1' && sr.product_id === 3 && sr.model_version === 'freshness_v4' && sr.confirmation_status === 'auto_accepted' && sr.source === 'model', 'scan row: ids, model version, status and source');
sr = scanRow({ ...base, bad: false, needs: true, source: 'claude', row: null, weight: null }, ids);
ok(sr.freshness_label === 'fresh' && sr.confirmation_status === 'needs_review' && sr.model_version === 'claude-backup' && sr.weight_g === null && sr.piece_count === null, 'scan row: fresh, check-needed Claude answer without weight');
ok(scanRow({ ...base, source: 'weird' }, ids).source === null, 'scan row: unknown source is not saved (table check would refuse it)');
