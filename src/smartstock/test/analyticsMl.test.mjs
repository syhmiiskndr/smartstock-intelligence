// Run: node src/smartstock/test/analyticsMl.test.mjs
import scene from '../scenes/analytics.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const days=(t,vals)=>Object.fromEntries(vals.map((v,i)=>{const d=new Date(t+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+i);return [d.toISOString().slice(0,10),v]}));
function render(ml,cat,metric='usage',rows=[]){
  const S={live:true,an:{metric,range:30,cmp:false,fc:true,cat},daily:{today:'2026-12-20',rows},vendors:[{name:'V',lead:2}],use:{'1':3},waste:[{n:'Epal',amt:1}],moves:[],log:[]};
  const P=[{id:'1',name:'Epal',en:'Apple',unit:'kg',qty:1,sup:'V',ml,cost:5,avg:3,fc:null}];
  const id=x=>x,api={S,L:(en)=>en,P,pn:p=>p.en,rm0:id,fq:id,U:id,esc:id,ic:()=>'',sh:()=>'',dateStr:()=>'d',costToday:()=>0,costAvg:()=>0,stockValue:()=>0,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),eta:()=>'',runDays:()=>9,aiTag:()=>'',series:()=>Array(30).fill(3)};
  return scene(api).analytics();
}
const week=days('2026-12-20',[3,9,9,9,9,9,9,9]);            // tomorrow on = 9 a day, far from the maths (3 a day)
const html=render({origin:'2026-12-20',byDay:week},'1');
ok(/CatBoost/.test(html),'today\'s predictions: the page says the forecast is from CatBoost');
ok(/about 63 kg this week|about 63 /.test(html),'one item: the week total comes from the predictions (7 x 9 = 63)');
ok(!/CatBoost/.test(render(null,'1')),'no predictions: falls back to the maths, no CatBoost label');
ok(!/CatBoost/.test(render({origin:'2026-12-19',byDay:week},'1')),'predictions from yesterday are ignored');
ok(!/CatBoost/.test(render({origin:'2026-12-20',byDay:days('2026-12-20',[3,9,9])},'1')),'fewer than 7 days of predictions: falls back');
ok(/CatBoost/.test(render({origin:'2026-12-20',byDay:week},null)),'all items: sum of every item\'s predictions is used');
// the reason is shown while the AI forecast is off for a signed-in shop, even if no try was made this load
globalThis.__ssMl={why:'AI service: cannot reach it'};
ok(/AI forecast is off: AI service: cannot reach it/.test(render(null,null)),'failed try: the page says why');
delete globalThis.__ssMl;
ok(/AI forecast is off: no predictions could be read/.test(render(null,null)),'no try this load and nothing readable: says so');
ok(/predictions are not for today yet/.test(render({origin:'2026-12-19',byDay:week},null)),'old predictions: says not for today');
ok(!/AI forecast is off/.test(render({origin:'2026-12-20',byDay:week},null)),'on: no "off" note');
// no items at all (for example right after "Reset demo data") must not crash the page
function renderEmpty(){const S={live:true,an:{metric:'cost',range:30,cmp:false,fc:true,cat:null},daily:{today:'2026-12-20',rows:[]},vendors:[],use:{},waste:[],moves:[],log:[]};
  const id=x=>x,api={S,L:(en)=>en,P:[],pn:p=>p.en,rm0:id,fq:id,U:id,esc:id,ic:()=>'',sh:()=>'',dateStr:()=>'d',costToday:()=>0,costAvg:()=>0,stockValue:()=>0,clamp:(v,a,b)=>Math.max(a,Math.min(b,v)),eta:()=>'',runDays:()=>9,aiTag:()=>'',series:()=>Array(30).fill(3)};
  return scene(api).analytics();}
let threw=null;try{renderEmpty()}catch(e){threw=e}
ok(!threw,'no items: Analytics renders instead of crashing'+(threw?' ('+threw.message+')':''));
// Cost: predicted units x the cost per unit seen in recent usage (5 = RM 10 for 2 units), not the cost of stock on hand
const rows=[{p:'1',d:'2026-12-19',uq:2,uc:10}];
const fcVals=h=>{const m=/data-vals="([^"]*)"/.exec(h);return m?m[1].split(',').map(Number).slice(-7):[]};
const cost=render({origin:'2026-12-20',byDay:week},null,'cost',rows);
ok(/CatBoost/.test(cost),'Cost chart: labelled as the CatBoost forecast');
ok(fcVals(cost).every(v=>Math.abs(v-45)<0.01),'Cost forecast = 9 units x RM 5 a unit = 45 a day (got '+fcVals(cost).join(' ')+')');
ok(!/CatBoost/.test(render(null,null,'cost',rows)),'Cost without predictions: old maths, no CatBoost label');
ok(!/CatBoost/.test(render({origin:'2026-12-20',byDay:week},null,'waste',rows)),'Waste is not forecast by CatBoost');
ok(fcVals(render({origin:'2026-12-20',byDay:week},null,'cost',[])).every(v=>Math.abs(v-45)<0.01),'no usage rows yet: falls back to the item cost (5), still 45 a day');
