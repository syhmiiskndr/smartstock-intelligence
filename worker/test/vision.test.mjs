// Tests /api/vision (Claude backup) with a fake Anthropic API and fake Supabase sign-in. Run: node worker/test/vision.test.mjs
import worker from '../index.js';
import { parseVision, cleanVisionRequest } from '../vision.js';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
let api={status:200,calls:0,body:null,reply:{fruit_found:true,fruit:'Banana',stage:'semi',confidence:0.8,count:6,grams_each:120,reason:'Brown spots, sell soon.'},stop:'end_turn'};
globalThis.fetch=async(u,o)=>{
  u=String(u);
  if(u.includes('/auth/v1/user'))return new Response('{}',{status:200});
  if(u.includes('api.anthropic.com')){api.calls++;api.body=JSON.parse(o.body);api.headers=o.headers;
    if(api.status!==200)return new Response(JSON.stringify({type:'error',error:{type:'overloaded_error',message:'x'}}),{status:api.status,headers:{'content-type':'application/json'}});
    return new Response(JSON.stringify({id:'m',type:'message',role:'assistant',model:'claude-opus-5-5',stop_reason:api.stop,content:[{type:'text',text:JSON.stringify(api.reply)}],usage:{input_tokens:1,output_tokens:1}}),{status:200,headers:{'content-type':'application/json'}});}
  throw new Error('unexpected fetch '+u);
};
const env={SUPABASE_URL:'https://x.supabase.co',ANTHROPIC_API_KEY:'sk-test',ASSETS:{fetch:async()=>new Response('asset')}};
const img='/9j/'+'A'.repeat(400);
const call=(body,e=env,h={authorization:'Bearer t',apikey:'k'})=>worker.fetch(new Request('https://a.b/api/vision',{method:'POST',headers:{'content-type':'application/json',...h},body:JSON.stringify(body)}),e);

let r=await call({image:img,expected_fruit:'banana',lang:'ms'});let j=await r.json();
ok(r.status===200&&j.result.found&&j.result.fruit==='banana'&&j.result.stage==='semi'&&j.result.count===6&&j.result.grams_each===120,'good answer passes through, fruit lowercased');
ok(api.body.model==='claude-opus-5-5'&&api.body.output_config.format.type==='json_schema'&&api.body.messages[0].content[0].source.data===img,'model, JSON format and photo sent');
ok(api.body.messages[0].content[1].text.includes('banana')&&api.body.messages[0].content[1].text.includes('Malay'),'named fruit and language in the prompt');
ok(api.body.fallbacks==='default','refusal fallback enabled');
const c0=api.calls;r=await call({image:img},env,{});ok(r.status===401&&api.calls===c0,'needs sign-in, Claude not called');
r=await call({image:img},{...env,ANTHROPIC_API_KEY:''});ok(r.status===503,'no key -> 503 (app goes to manual)');
r=await call({image:'short'});ok(r.status===400,'tiny image rejected');
r=await call({image:'A'.repeat(2_000_001)});ok(r.status===400,'huge image rejected');
r=await call({image:'<script>'.repeat(50)});ok(r.status===400,'non-base64 rejected');
api.status=529;r=await call({image:img});ok(r.status===502,'Claude down -> 502 (app goes to manual)');api.status=200;
api.stop='refusal';r=await call({image:img});ok(r.status===502,'refusal -> 502');api.stop='end_turn';
api.reply={fruit_found:false,fruit:'',stage:'fresh',confidence:0.9,count:0,grams_each:0,reason:'No fruit.'};j=await (await call({image:img})).json();
ok(j.result.found===false&&j.result.stage===null&&j.result.count===0,'no fruit -> found false');
ok(parseVision('not json')===null,'bad JSON -> null');
ok(parseVision({fruit_found:true,fruit:'apple',stage:'weird',confidence:7,count:-2,grams_each:99999,reason:'x'}).stage===null,'bad stage dropped');
const pv=parseVision({fruit_found:true,fruit:'apple',stage:'fresh',confidence:7,count:-2,grams_each:99999,reason:'x'});
ok(pv.confidence===1&&pv.count===0&&pv.grams_each===0,'confidence clamped, silly count/weight dropped');
ok(cleanVisionRequest({image:'data:image/jpeg;base64,'+img}).image===img,'data: prefix stripped');
