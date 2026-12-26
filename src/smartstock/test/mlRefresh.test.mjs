// Run: node src/smartstock/test/mlRefresh.test.mjs  (bundles data.js with stub clients, then drives refreshMlForecast)
import { build } from 'esbuild';
import { pathToFileURL } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)process.exitCode=1};
const stubs={'../lib/supabaseClient':'export const supabase=new Proxy({},{get:(_,k)=>globalThis.__sb[k]});export const supabaseConfigured=true;export const writes={};','./aiClient.js':'export const aiConfigured=()=>globalThis.__aiOn;export const forecastDemand=(h)=>globalThis.__fd(h);'};
const out=join(mkdtempSync(join(tmpdir(),'mlr-')),'data.mjs');
await build({entryPoints:['src/smartstock/data.js'],bundle:true,format:'esm',platform:'node',outfile:out,logLevel:'silent',
  plugins:[{name:'stub',setup(b){b.onResolve({filter:/^(\.\.\/lib\/supabaseClient|\.\/aiClient\.js)$/},a=>/data\.js$/.test(a.importer)||a.path.includes('supabaseClient')?{path:a.path,namespace:'stub'}:undefined);b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:stubs[a.path],loader:'js'}))}}]});
const { refreshMlForecast } = await import(pathToFileURL(out).href);
const calls=[];
const mk=(count,{saveErr}={})=>({from:()=>({select:()=>({eq:async()=>({count,error:null})})}),
  rpc:async(n)=>{calls.push(n);return n==='forecast_history'?{data:{today:'x',products:[{product_id:1}]}}:n==='save_demand_predictions'?{error:saveErr||null}:{}}});
globalThis.__aiOn=true;globalThis.__fd=async()=>({model_version:'catboost-v1',predictions:[{product_id:1,days:[1]}]});
globalThis.window=new EventTarget();
// 1) today's rows already stored: nothing to do
globalThis.__sb=mk(3);ok(await refreshMlForecast('u1')===false&&calls.length===0&&!(globalThis.__ssMl&&globalThis.__ssMl.why),'predictions already stored: no AI call and no error');
// 2) table empty: runs the whole chain
globalThis.__sb=mk(0);const r2=await refreshMlForecast('u2');ok(r2===true&&calls.join()==='forecast_history,save_demand_predictions,generate_forecasts','table empty: history, forecast, save, generate');
// 3) same user again this page: not repeated
calls.length=0;ok(await refreshMlForecast('u2')===false&&calls.length===0,'done this page: not repeated');
// 4) a failure is reported and not retried at once
globalThis.__sb=mk(0,{saveErr:{message:'denied'}});ok(await refreshMlForecast('u3')===false&&/save_demand_predictions: denied/.test(globalThis.__ssMl.why),'save error: reason kept for Analytics');
calls.length=0;ok(await refreshMlForecast('u3')===false&&calls.length===0,'after a failure: no retry within 2 minutes');
// 5) no AI address
globalThis.__aiOn=false;ok(await refreshMlForecast('u4')===false&&/no AI service address/.test(globalThis.__ssMl.why),'no address: says so');
