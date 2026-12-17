// Run: node src/smartstock/test/liveWatch.test.mjs
import { constraints, cameraError } from '../liveWatch.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const L=(en)=>en;
ok(constraints('abc').video.deviceId.exact==='abc','a chosen camera is requested exactly');
ok(!('deviceId' in constraints('').video),'no camera chosen asks for any camera');
ok(constraints().audio===false,'audio is never requested');
ok(/blocked/.test(cameraError({name:'NotAllowedError'},L)),'blocked camera explains how to allow it');
ok(/No camera/.test(cameraError({name:'NotFoundError'},L)),'missing camera says to plug it in');
ok(/busy/.test(cameraError({name:'NotReadableError'},L)),'busy camera says so');
ok(/could not open/.test(cameraError(new Error('x'),L)),'unknown error gets a plain message');
