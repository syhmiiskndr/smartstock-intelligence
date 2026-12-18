// Run: node src/smartstock/test/detector.test.mjs
import { letterbox, decode, countBy, MODELS, FRUIT } from '../detector.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const near=(a,b,e=0.6)=>Math.abs(a-b)<=e;
// 1280x720 picture at max 640: 640x360, padded to 640x384, 12 px grey above and below
const lb=letterbox(1280,720,640);
ok(lb.nw===640&&lb.nh===360&&lb.W===640&&lb.H===384&&lb.padX===0&&lb.padY===12&&lb.scale===0.5,'letterbox 16:9 gives 640x384 with 12 px padding');
// a fake model output: 3 anchors, 3 classes (4 + 3 rows)
const n=3,rows=7,out=new Float32Array(rows*n);
const set=(i,cx,cy,w,h,cls,s)=>{out[i]=cx;out[n+i]=cy;out[2*n+i]=w;out[3*n+i]=h;out[(4+cls)*n+i]=s};
set(0,320,200,100,80,1,0.9);  // class 1 box
set(1,324,202,100,80,1,0.7);  // same object seen twice: must merge
set(2,100,100,40,40,2,0.2);   // too weak
const b=decode(out,[1,rows,n],lb,{conf:0.35,iou:0.5,names:['a','b','c']});
ok(b.length===1&&b[0].name==='b','duplicate boxes merge and weak boxes are dropped');
ok(near(b[0].x1,540)&&near(b[0].x2,740)&&near(b[0].y1,(200-40-12)/0.5)&&near(b[0].y2,(200+40-12)/0.5),'box maps back to the 1280x720 picture');
set(1,500,200,100,80,1,0.7);  // a different object of the same class
const c=decode(out,[1,rows,n],lb,{conf:0.35,iou:0.5,names:['a','b','c']});
ok(c.length===2&&countBy(c).b===2,'two separate objects of one class are both kept and counted');
set(1,324,202,100,80,0,0.7);  // overlapping but another class
ok(decode(out,[1,rows,n],lb,{conf:0.35,iou:0.5,names:['a','b','c']}).length===2,'overlapping boxes of different classes both stay');
// the fruit model has a fixed 640x640 input: pad to exactly that, not to a multiple of 32
const fx=letterbox(1280,720,640,true);
ok(fx.W===640&&fx.H===640&&fx.padX===0&&fx.padY===140&&fx.nh===360&&fx.scale===0.5,'fixed-input letterbox pads a 16:9 picture to 640x640');
const fr=decode(Object.assign(new Float32Array(10*1),{[0]:320,[1]:320,[2]:100,[3]:100,[4+1]:0.9}),[1,10,1],fx,{names:MODELS.fruit.names});
ok(fr.length===1&&fr[0].name==='banana'&&FRUIT.has(fr[0].name),'fruit model class 1 is banana and counts as fruit');
ok(MODELS.fruit.names.length===6&&MODELS.fruit.names.every((n)=>FRUIT.has(n))&&MODELS.coco.names.length===80,'both models list their classes');
