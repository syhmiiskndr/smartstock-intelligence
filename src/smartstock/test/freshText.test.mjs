// Run: node src/smartstock/test/freshText.test.mjs
import { shortReason } from '../freshText.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const L=(en)=>en;
ok(shortReason('67% of this box looks different from the verdict - a pile or mixed fruit? photograph a few fruit at a time',L)==='Unclear photo. Try one fruit at a time.','tile disagreement becomes one short line');
ok(shortReason("'fresh' only 82% sure - please check for rot",L)==='Not sure it is fresh. Check for rot.','low "fresh" confidence');
ok(shortReason('semi-fresh - use soon, please confirm',L)==='Use soon. Please confirm.','semi-fresh');
ok(shortReason('you said apple, the backup check sees orange',L)==='This looks like a different fruit.','fruit mismatch');
ok(shortReason('something new',L)==='something new'&&shortReason('',L)==='','unknown and empty reasons pass through');
const M=(en,ms)=>ms; ok(shortReason('x looks different from the verdict',M)==='Gambar kurang jelas. Cuba satu buah setiap kali.','Malay');
