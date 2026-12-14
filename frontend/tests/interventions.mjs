import assert from 'node:assert/strict'
import {build} from 'vite'
import {waves} from '../src/game/waves.ts'
import {initial,reducer,scenario,spent} from '../src/game/state.ts'
import {routePlanner} from '../src/render/command.ts'
import {score} from '../src/game/scoring.ts'

const [{output}]=await build({configFile:false,logLevel:'silent',build:{write:false,lib:{entry:'tests/fixture.mjs',formats:['es']},rolldownOptions:{output:{codeSplitting:false}}}})
const {run,forecast}=await import('data:text/javascript;base64,'+Buffer.from(output.find(c=>c.isEntry).code).toString('base64'))
const live=process.argv.includes('--live')
const realFetch=fetch
globalThis.fetch=(url,opts)=>{
 assert.equal(new URL(url).origin,'http://127.0.0.1:8000')
 if(!live)throw Error('offline')
 return realFetch(url,opts)
}
const wave=waves[2]
let s={...initial,phase:'OVERRIDE'}
const send=a=>{s=reducer(s,a)}
const config=()=>scenario(wave,s,null,'FP32')
const audit=await run(config())
s.audit=audit
assert.equal(Boolean(audit.health),live)
assert.equal(audit.pair.baseline.observed_mask[0][30],0)
send({type:'restore'})
for(let i=0;i<3;i++)send({type:'forecast'})
assert.equal(s.forecasts,2)
const [x,y]=audit.pair.baseline.incidents.find(([x])=>x>=64)
const path=routePlanner(audit.city,audit.pair.baseline)(1,[x,y])
send({type:'order',unit:1,point:[x,y]})
assert.equal(spent(s),20)
const futures=await forecast(audit,config(),s)
assert.equal(futures.length,3)
for(const f of futures){
 assert.equal(f.local,!live)
 send({type:'commit',loadout:f.loadout})
 assert.equal(f.ic_cost,spent(s))
 const {pair:{patched:p}}=await run(config(),audit)
 assert.equal(p.observed_mask[0][30],255)
 assert.deepEqual(f.trajectories,p.ambulances)
 assert.deepEqual(p.ambulances[0].path.slice(0,path.length),path)
 assert.equal(f.predicted_ward14_pct,p.ward14_coverage_pct)
 assert.equal(f.predicted_tech_pct,p.tech_coverage_pct)
 assert.equal(f.missed_calls,p.missed.length)
}
send({type:'commit',loadout:futures[1].loadout})
assert.equal(spent(s),100)
send({type:'order',unit:2,point:[63,72]})
assert.match(s.feedback,/Insufficient/)
assert.equal(s.orders.length,1)
send({type:'order',unit:1})
assert.equal(spent(s),95)
send({type:'restore'})
assert.equal(spent(s),80)
for(const f of futures){
 send({type:'commit',loadout:f.loadout})
 const p=(await run({seed:2029,cards:waves[0].cards,device:null,precision:'FP32',policy:config().policy})).pair.patched
 if(f.candidate_id==='C')assert(!score(p).win)
 console.log('05:55',f.label,score(p).win,p.tech_coverage_pct,p.ward14_coverage_pct)
}
console.log(live?'Live':'Static','forecast parity, path, sensors, credits and refunds passed')
