// Run: node src/smartstock/test/shelf.test.mjs
import { makeShelf, eventText } from '../shelf.js';
import { decode, letterbox } from '../detector.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const feed=(s,counts,times=3)=>{let ev=[];for(let i=0;i<times;i++)ev=ev.concat(s.feed(counts));return ev};
let s=makeShelf();
ok(feed(s,{apple:2,orange:2}).length===0&&s.steady.apple===2&&s.steady.orange===2,'first steady reading is the baseline, no event');
ok(s.feed({apple:1,orange:2}).length===0&&s.feed({apple:2,orange:2}).length===0,'one or two odd frames change nothing');
let e=feed(s,{apple:1,orange:2});
ok(e.length===1&&e[0].type==='took'&&e[0].name==='apple'&&e[0].n===1,'steady drop of one apple = someone took stock');
e=feed(s,{apple:1,orange:0});
ok(e.length===1&&e[0].type==='took'&&e[0].name==='orange'&&e[0].n===2,'two oranges gone = took 2');
e=feed(s,{apple:0,orange:0});
ok(e.length===1&&e[0].type==='out','all gone = out of stock (only that event)');
e=feed(s,{apple:3,orange:0});
ok(e.length===1&&e[0].type==='added'&&e[0].n===3,'fruit back = stock added');
s=makeShelf();feed(s,{apple:0,orange:0});
ok(feed(s,{apple:0,orange:0}).length===0,'an empty shelf from the start is not an alert');
s.reset();ok(s.steady===null,'reset forgets the baseline');
ok(eventText({type:'took',name:'apple',n:2},(en,ms)=>ms)==='Ada orang ambil 2 epal','Malay text');
// detector: only look for the kept classes
const lb=letterbox(640,640,640,true),n=1,out=new Float32Array(6*n);
out[0]=320;out[1]=320;out[2]=100;out[3]=100;out[4]=0.9;out[5]=0.5;  // class 0 "cup" scores higher than class 1 "orange"
const names=['cup','orange'];
ok(decode(out,[1,6,n],lb,{names})[0].name==='cup'&&decode(out,[1,6,n],lb,{names,only:new Set(['orange'])})[0].name==='orange','only ignores other classes, even stronger ones');
// phone tiles and camera overlay helpers
import { tilesHtml, alertNow, countsHtml, bannerHtml, lastHtml } from '../shelf.js';
const L=(en)=>en;
const log=[{type:'took',name:'apple',n:1,at:1000},{type:'added',name:'apple',n:2,at:500}];
ok(alertNow(log,10000,5000)&&alertNow(log,10000,5000).type==='took','alertNow finds a recent alert');
ok(alertNow(log,10000,20000)===null&&alertNow([log[1]],10000,600)===null,'an old alert, or only "added", is not an alert');
const rs={steady:{apple:1,orange:2},log,now:5000,got:100000};
let h=tilesHtml(rs,L,100500);
ok(h.includes('<b>1</b><span>Apples</span>')&&h.includes('<b>2</b><span>Oranges</span>')&&h.includes('bad'),'phone tiles show counts and a fresh alert');
ok(tilesHtml({...rs,now:40000},L,100500).includes('good'),'when the camera reports 30+ s after the alert, the status is all good again');
ok(tilesHtml(rs,L,100000+16000).includes('wait'),'no message for 15 s shows "no data"');
ok(tilesHtml(null,L).includes('wait'),'before anything arrives it shows "no data"');
const evil=tilesHtml({steady:{apple:'<img>'},log:[{type:'took',name:'<script>',n:'x',at:1}],now:1,got:1},L,2);
ok(!evil.includes('<script>')&&!evil.includes('<img>'),'text from the network is escaped');
ok(countsHtml({apple:2,orange:1},L).includes('Apples 2')&&bannerHtml(null,L)===''&&bannerHtml(log[0],L).includes('Someone took 1 apple'),'overlay counts and banner');
ok(lastHtml(null,L)===''&&lastHtml(rs,L).includes('Someone took 1 apple'),'last event line');

// auto-deduct waiting list (15 s)
{
  const { makePending } = await import('../shelf.js');
  const p = makePending(15000);
  p.take('orange', 1, 0);
  ok(p.due(14999).length === 0 && p.list().length === 1, 'a take is not deducted before 15 s');
  p.back('orange', 1);
  ok(p.list().length === 0 && p.due(99999).length === 0, 'putting the fruit back inside 15 s cancels the deduction');
  p.take('apple', 2, 0); p.back('apple', 1);
  const d = p.due(15000);
  ok(d.length === 1 && d[0].name === 'apple' && d[0].n === 1, 'one of two apples returned: only one is deducted after 15 s');
  p.take('apple', 1, 0); p.back('orange', 1);
  ok(p.due(15000).length === 1, 'returning a different fruit does not cancel');
  const s2 = makeShelf();
  const f = (c) => { let ev = []; for (let i = 0; i < 3; i++) ev = ev.concat(s2.feed(c)); return ev };
  f({ apple: 1, orange: 1 });
  const out = f({ apple: 0, orange: 0 });
  ok(out.length === 1 && out[0].type === 'out' && out[0].gone.apple === 1 && out[0].gone.orange === 1, "'out' says which fruit left, so a cleared shelf is also deducted");
}
{
  const { pendHtml } = await import('../shelf.js');
  const L = (en) => en;
  const h = pendHtml([{ name: 'orange', n: 1, due: 15000, note: '-0.21 kg' }, { name: 'apple', n: 2, due: 15000 }], 0, L);
  ok(h.includes('1 orange ·') && h.includes('2 apples ·') && h.includes('-0.21 kg'), 'pending pill: singular for one, plural for two, shows 2 decimals');
}

// freshness on the shelf
import { readFileSync } from 'node:fs';
import { cropSquare, verdict } from '../watchFresh.js';
import { tilesHtml as tiles2, countsHtml as counts2 } from '../shelf.js';
const P=(f,r)=>[0,0,f,0,0,r];
ok(verdict(P(.05,.95),'orange')==='spoiled'&&verdict(P(.35,.65),'orange')==='check'&&verdict(P(.9,.1),'orange')==='fresh','spoiled only when the model clearly leans that way');
const sq=cropSquare({x1:0,y1:10,x2:100,y2:210},640,480);
ok(sq.x>=0&&Math.abs(sq.s-108)<1e-9,'crop: padded box, centre square, inside the picture');
ok(counts2({apple:1,orange:2},L,{orange:1}).includes('Oranges 2, 1 spoiled')&&tiles2({steady:{orange:2},rot:{orange:1},log:[],now:1,got:1},L,1).includes('1 spoiled'),'spoiled count shows on camera and phone');
ok(eventText({type:'spoiled',name:'orange',n:1},L)==='1 orange looks spoiled','spoiled event text');
ok(readFileSync('public/models/freshness_cls.onnx').equals(readFileSync('ai/service/models/freshness_cls.onnx')),'browser and server use the same freshness model');
ok(!counts2({apple:0,orange:2},L).includes('Apples')&&!tiles2({steady:{apple:0,orange:2},log:[],now:1,got:1},L,1).includes('Apples'),'a fruit that left the shelf is not listed');
ok(counts2({apple:0,orange:0},L).includes('No fruit')&&tiles2({steady:{apple:0,orange:0},log:[],now:1,got:1},L,1).includes('No fruit'),'empty shelf says so');

// sweetness cards: a fixed rule over the steady counts
import { sweetFruits, sweetHtml, viewSweetHtml } from '../shelf.js';
const sf = sweetFruits({ apple: 2, orange: 1 }, { apple: 1, orange: 0 }, { apple: 0, orange: 1 });
ok(sf.map((f) => f.name + ':' + f.state).join() === 'apple:fresh,apple:spoiled,orange:check', 'one card per fruit with its state');
ok(sweetFruits({ apple: 1 }, null, {}).length === 0 && sweetFruits({ apple: 1 }, {}, null).length === 0, 'no cards without a settled freshness reading');
const sh = sweetHtml(sf, L);
ok(sh.includes('80%') && sh.includes('20%') && sh.includes('40%') && sh.includes('Not measured'), 'rule values and the estimate note are shown');
ok(sweetHtml([], L) === '' && viewSweetHtml({ steady: { apple: 1 }, rot: {}, chk: {}, got: 0 }, L, 99999) === '', 'nothing when empty or the camera went quiet');

// weight from size
import { grams, midArea, weigh } from '../shelf.js';
const bx = (s, name = 'apple', state = 'fresh') => ({ name, state, x1: 0, y1: 0, x2: s, y2: s });
const ref = midArea([bx(100)]);
ok(grams('apple', bx(100), ref) === 140 && grams('apple', bx(104), ref) > 140 && grams('apple', bx(96), ref) < 140, 'bigger box, heavier estimate');
ok(grams('apple', bx(300), ref) === 160 && grams('orange', bx(10), ref) === 180 && grams('orange', null, 0) === 210, 'stays in range; average without a size');
const wg = weigh([{ name: 'apple', state: 'fresh' }, { name: 'apple', state: 'spoiled' }], [bx(96, 'apple', 'spoiled'), bx(104)], { apple: ref });
ok(wg[0].g > wg[1].g && sweetHtml(wg, L).includes('≈'), 'each card takes the weight of its own box');

// sweetness from colour
import { colourSweet } from '../shelf.js';
import { ripeness } from '../watchFresh.js';
ok(colourSweet('apple', 0) === 74 && colourSweet('apple', 1) === 82 && colourSweet('orange', 0) === 45 && colourSweet('orange', 1) === 60, 'colour moves sweetness inside the fresh range');
const solid = (r, g, b) => Uint8ClampedArray.from({ length: 4 * 64 * 64 }, (_, i) => [r, g, b, 255][i % 4]);
ok(ripeness(solid(230, 133, 5), 64, 'orange') > ripeness(solid(248, 182, 8), 64, 'orange'), 'darker orange reads riper than yellow-orange');
ok(Math.abs(ripeness(solid(200, 40, 40), 64, 'apple') - 0.9) < 1e-9 && ripeness(solid(90, 90, 90), 64, 'apple') === 0, 'apple uses saturation');
const two = [{ name: 'apple', state: 'fresh' }, { name: 'apple', state: 'fresh' }];
const at = (x1, col) => ({ name: 'apple', state: 'fresh', x1, y1: 0, x2: x1 + 100, y2: 100, col });
const c1 = weigh(two, [at(200, 0.9), at(0, 0.3)], {});
ok(c1[0].sweet === 76 && c1[1].sweet === 81 && sweetHtml(c1, L).includes('76%') && sweetHtml(c1, L).includes('81%'), 'two apples differ, left to right');
const c2 = weigh(two, [at(0, 0.36), at(200, 0.5)], {}, c1);
ok(c2[0].sweet === 76 && c2[1].sweet === 78, 'small flicker is ignored, a real change is not');

// deduct what the card showed
import { takenGrams, centres, makePending as pending } from '../shelf.js';
const bb = (x, g, name = 'orange') => ({ name, x1: x, y1: 0, x2: x + 50, y2: 50, g });
const was3 = centres([bb(0, 235), bb(100, 200), bb(200, 135, 'apple')], 'orange');
ok(takenGrams(was3, centres([bb(102, 205)], 'orange')) === 235 && takenGrams(was3, []) === 435, 'the fruit that left gives its own weight');
const pg = pending(15000); pg.take('orange', 2, 0, 435); pg.back('orange', 1);
ok(pg.list()[0].n === 1 && pg.list()[0].g === 218, 'a put-back returns its share of the weight');
