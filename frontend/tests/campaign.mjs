import assert from 'node:assert/strict'
import {build} from 'vite'
import {waves} from '../src/game/waves.ts'
import {initial} from '../src/game/state.ts'
import {derivePolicy} from '../src/game/policy.ts'
import {campaignEnding,clearResults,ids,missing,record,restore,save} from '../src/game/campaign.ts'

const store=new Map()
Object.defineProperty(globalThis,'localStorage',{value:{
  setItem:(key,val)=>store.set(key,val),getItem:key=>store.get(key)??null,removeItem:key=>store.delete(key)
}})
const [{output}]=await build({configFile:false,logLevel:'silent',build:{write:false,lib:{entry:'src/game/api.ts',formats:['es']},rolldownOptions:{output:{codeSplitting:false}}}})
const {local}=await import('data:text/javascript;base64,'+Buffer.from(output.find(c=>c.isEntry).code).toString('base64'))
const {progress,resetProgress,first:unseen,seen,unlock}=await import('../src/game/save.ts')
const progressKey='ghostward.save.v2'
for(const invalid of ['{','null','{"version":1,"maxWaveReached":3}','{"version":2,"maxWaveReached":9}']){
  store.set(progressKey,invalid)
  assert.equal(progress(),1)
  assert(!store.has(progressKey))
}
unlock(3);unlock(2);seen()
assert.equal(progress(),3)
assert.equal(unseen(),false)
resetProgress()
assert.equal(progress(),1)
assert(unseen())
let records={}
for(const [i,wave] of waves.entries()){
  const chips=[['floor'],['fleet'],['floor','fleet']][i]
  const audit=await local({seed:wave.seed,cards:wave.cards,policy:derivePolicy(i===2?1:2,chips),device:null,precision:'FP32'})
  records=record(records,{wave,state:{...initial,phase:'VERDICT',attempts:1,audit,chips}})
  assert(save(records))
  records=restore()
  assert.deepEqual(missing(records),ids.slice(i+1))
  if(i<2)assert.equal(campaignEnding(records),null)
}
const first=JSON.stringify(records.wave1),second=JSON.stringify(records.wave2)
const retry=structuredClone(records.wave3)
retry.state.attempts=2
assert(save(record(records,retry)))
records=restore()
assert.equal(JSON.stringify(records.wave1),first)
assert.equal(JSON.stringify(records.wave2),second)
assert.equal(records.wave3.state.attempts,2)
assert.equal(campaignEnding(records).title,'The Human Algorithm')
assert.equal(campaignEnding(records).missed,ids.reduce((n,id)=>n+records[id].state.audit.pair.patched.missed.length,0))
const key=[...store.keys()].find(k=>k.endsWith('.results'))
const damaged=JSON.parse(store.get(key))
delete damaged.wave2
store.set(key,JSON.stringify(damaged))
assert.deepEqual(missing(restore()),['wave2'])
assert.equal(campaignEnding(restore()),null)
const restored=record(restore(),restore('wave2').wave2)
assert.equal(JSON.stringify(restored.wave2),second)
assert(save(restored))
for(const id of ids){
  const p=records[id].state.audit.pair.patched
  p.overall_sla_pct=95
  p.ward14_coverage_pct=p.tech_coverage_pct=80
  p.ambulances[0].stops=p.incidents.map(point=>({point,completed_tick:p.budget_ticks}))
}
assert.equal(campaignEnding(records).title,'The Perfect Dawn')
const p=records.wave1.state.audit.pair.patched
p.overall_sla_pct=94.999
assert.equal(campaignEnding(records).title,'The Human Algorithm')
p.overall_sla_pct=95
p.ambulances.forEach(a=>a.stops=[])
assert.equal(campaignEnding(records).title,'The Human Algorithm')
p.ward14_coverage_pct=79.999
records.wave3.state.audit.pair.patched.tech_coverage_pct=79
assert.equal(campaignEnding(records).title,'The Invisible City')
assert.match(campaignEnding(records).failures[0],/Wave I .*Ward 14/)
assert.match(campaignEnding(records).failures[1],/Wave III .*Tech Corridor/)
clearResults()
assert.deepEqual(restore(),{})
assert.deepEqual(restore('wave2'),{})
console.log('Wave ID persistence, reload, retry, recovery, reset, strict endings and threshold boundaries passed')
