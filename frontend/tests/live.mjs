import assert from 'node:assert/strict'
import {build} from 'vite'
import {waves} from '../src/game/waves.ts'
import {score} from '../src/game/scoring.ts'
import {setTimeout as sleep} from 'node:timers/promises'
const [{output}]=await build({configFile:false,logLevel:'silent',build:{write:false,lib:{entry:'src/game/storm.ts',formats:['es']},rolldownOptions:{output:{codeSplitting:false}}}})
const {Storm,payload}=await import('data:text/javascript;base64,'+Buffer.from(output.find(c=>c.isEntry).code).toString('base64'))
const online=process.argv.includes('--live')
const native=fetch
let posts=0
globalThis.window=globalThis
Object.defineProperty(globalThis,'localStorage',{value:undefined})
globalThis.fetch=(url,opts)=>{
 assert.equal(new URL(url).origin,'http://127.0.0.1:8000')
 if(!online)throw Error('offline')
 if(opts.body){
   posts++
   assert.deepEqual(Object.keys(JSON.parse(opts.body)).sort(),['cards','device','policy','precision','seed'])
 }
 return native(url,opts)
}
const [{output:bundle}]=await build({configFile:false,logLevel:'silent',build:{write:false,lib:{entry:'src/game/api.ts',formats:['es']},rolldownOptions:{output:{codeSplitting:false}}}})
const {run}=await import('data:text/javascript;base64,'+Buffer.from(bundle.find(c=>c.isEntry).code).toString('base64'))
for(const wave of waves){
 const base=await run(payload(wave),undefined,true)
 assert.equal(Boolean(base.health),online)
 const scenario=base.pair.baseline
 console.log(wave.title,'unpatched',scenario.ward14_coverage_pct,scenario.tech_coverage_pct)
 assert.match(score(scenario).misses[0].message,/BLIND SPOT/)
 const trial=new Storm(wave,base)
 const stop=trial.start(()=>{},()=>{})
 trial.field.engine.advance(75001);trial.tick()
 assert.equal(trial.lost,scenario.missed.length)
 stop()
 const chips=wave.number==='III'?['fleet']:[]
 const pins=wave.number==='I'?0:1
 const s=new Storm(wave,base)
 const off=s.start(()=>{},()=>{})
 const e=s.field.engine
 e.advance(7500);s.tick();s.field.positions()
 const before=structuredClone(s.field.units)
 const current=e.currentTick
 s.camera.resize(1280,720)
 const urgent=s.field.focus(s.evidence)
 s.field.x=s.camera.left+s.camera.scale*urgent.x
 s.field.y=s.camera.top+s.camera.scale*urgent.y
 s.field.tap(s.camera,id=>s.log(id),s.evidence)
 assert.equal(s.evidence.length,1)
 for(let i=1;i<3;i++)s.log(s.field.focus(s.evidence).id)
 assert.equal(s.loggedCalls.size,3)
 const roads=base.city.road_mask
 let k=0
 for(let y=0;y<128&&k<pins;y++)for(let x=64;x<128&&k<pins;x++)if(roads[y][x])s.beacon(k++,[x,y])
 for(const chip of chips)s.chip(chip)
 if(online){
   for(let i=0;i<120&&s.pending;i++)await sleep(100)
   assert.equal(s.pulse,1)
   assert.equal(s.pending,false)
   s.field.positions()
   assert.equal(e.currentTick,current)
   s.field.units.forEach((u,i)=>{assert.equal(u.x,before[i].x);assert.equal(u.y,before[i].y)})
   e.advance(1100);s.tick();s.field.positions()
   assert(s.audit.timings.FP32>0&&s.audit.timings.INT8>0)
 }else assert(s.pending)
 e.advance(75000);s.tick()
 for(let i=0;i<100&&s.pending;i++)await sleep(50)
 const result=score(s.audit.pair.patched)
 console.log('plan',pins,chips,result.ward,result.tech,result.win)
 assert(result.win)
 if(wave.number==='II'){
   const over=await run(payload(wave,[s.pins[0],s.pins[0]]),base)
   assert.match(score(over.pair.patched).misses[0].message,/OVER-CORRECTION/)
 }
 off()
}
console.log('Storm tests passed. Local POST count',posts)
