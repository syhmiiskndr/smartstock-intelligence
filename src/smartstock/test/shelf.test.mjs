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
