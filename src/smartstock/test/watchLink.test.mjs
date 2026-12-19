// Signalling between the camera and a viewer, with a fake channel pair and fake connections. Run: node src/smartstock/test/watchLink.test.mjs
import { cameraSide, viewerSide } from '../watchLink.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const tick=()=>new Promise(r=>setTimeout(r,5));
function pair(){ // two ends of one channel: what one sends, the other receives
  const a={f:{}},b={f:{}},mk=(me,other)=>({ready:Promise.resolve(),on:(e,fn)=>{me.f[e]=fn},send:(e,p)=>{setTimeout(()=>other.f[e]&&other.f[e](JSON.parse(JSON.stringify(p))),0)},close:()=>{}});
  return [mk(a,b),mk(b,a)];
}
const made=[];
class FakePC{
  constructor(){this.tracks=[];this.remoteDescription=null;this.added=[];this.state='new';made.push(this)}
  addTrack(t){this.tracks.push(t)}
  async createOffer(){return{type:'offer',sdp:'o'}} async createAnswer(){return{type:'answer',sdp:'a'}}
  async setLocalDescription(d){this.localDescription=d;setTimeout(()=>this.onicecandidate&&this.onicecandidate({candidate:{c:this.tracks.length?'cam':'view'}}),0)}
  async setRemoteDescription(d){this.remoteDescription=d}
  async addIceCandidate(c){this.added.push(c)}
  close(){this.closed=true}
}
const stream={getTracks:()=>[{k:'video'}]};
const [camChan,viewChan]=pair();
const got=[];
const cam=cameraSide(camChan,()=>stream,FakePC);
const view=viewerSide(viewChan,(s)=>got.push(s),FakePC);
await tick();await tick();await tick();
const cpc=made.filter(p=>p.tracks.length).at(-1),vpc=made.filter(p=>!p.tracks.length).at(-1);
ok(cpc&&vpc,'a viewer asking for the camera makes a connection on each side');
ok(cpc.tracks.length===1,'the camera adds its video to the connection');
ok(cpc.remoteDescription&&cpc.remoteDescription.type==='answer','the camera receives the viewer answer');
ok(vpc.remoteDescription&&vpc.remoteDescription.type==='offer','the viewer receives the camera offer');
ok(cpc.added.length>=1&&vpc.added.length>=1,'both sides get the other side candidate once the description is set');
vpc.ontrack({streams:['STREAM']});
ok(got.at(-1)==='STREAM','the viewer gets the video stream');
camChan.send('bye',{});await tick();
ok(got.at(-1)===null,'when the camera stops, the viewer clears the picture');
view.close();cam.close();
ok(vpc.closed,'closing the viewer closes its connection');
// the camera's shelf state reaches the viewer
const [c2,v2]=pair();const seen=[];
const cam2=cameraSide(c2,()=>stream,FakePC);viewerSide(v2,()=>{},FakePC,(s)=>seen.push(s));
cam2.shelf({steady:{apple:1}});await tick();
ok(seen.length===0,'nothing is sent before the channel is ready');
await tick();cam2.shelf({steady:{apple:2},now:1});await tick();
ok(seen.length===1&&seen[0].steady.apple===2,'the viewer receives the camera shelf state');
