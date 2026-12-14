import {score} from '../src/game/scoring.ts'
import {Radar} from '../src/render/recon.ts'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { acts } from '../src/game/acts.ts'
import { initial, reducer, scenario, policy, spent } from '../src/game/state.ts'
import { ReplayEngine, SharedClock, counts } from '../src/engine/replay.ts'
import { radioFeed } from '../src/game/radio.ts'

// Bundle the real request module in memory, including Vite's offline raw assets.
const [{output}]=await build({
  configFile:false,logLevel:'error',
  build:{write:false,minify:false,lib:{entry:'src/game/api.ts',formats:['es']},
    rolldownOptions:{output:{codeSplitting:false}}}
})
const moduleURL='data:text/javascript;base64,'+Buffer.from(output.find(c=>c.isEntry).code).toString('base64')
const {run}=await import(moduleURL)
const online=process.argv.includes('--live')
const nativeFetch=globalThis.fetch
const posts=[]
globalThis.fetch=(url,opts)=>{
  assert.equal(new URL(url).origin,'http://127.0.0.1:8000')
  if(opts.body) posts.push(JSON.parse(opts.body))
  if(!online) return Promise.reject(new TypeError('Test offline'))
  return nativeFetch(url,opts)
}
for(const act of acts){
  let s={...initial,slots:act.slots,seconds:act.duration}
  const send=a=>{s=reducer(s,a)}
  const load=async()=>{
    const config=scenario(act,s,null,'FP32')
    const compare=s.phase==='LOCKED'
    const audit=await run(config,s.audit,compare)
    assert.equal(Boolean(audit.health),online)
    if(online) {
      assert.deepEqual(posts.at(compare?-2:-1),{...config,device:audit.health.default_device})
      assert(audit.timings.FP32>0)
      if(compare)assert(audit.timings.INT8>0)
      assert.equal(audit.timings.FP32,audit.pair.patched.inference_ms)
    } else assert.equal(audit.timings,undefined)
    assert.deepEqual(Object.keys(config.policy).sort(),['gis_weight_dampener','highway_sla_reserve','unmapped_priority_floor'])
    send({type:'loaded',audit})
  }
  await load()
  send({type:'start'})
  assert.equal(s.phase,'RECON')
  const baseline=s.audit.pair.baseline
  const rx=[]
  const clock=new ReplayEngine(baseline)
  clock.subscribe(radioFeed(act.radio,line=>rx.push(line)))
  clock.play()
  while(clock.playing)clock.advance(16)
  assert.equal(rx.length,act.radio.length)
  assert.equal(rx.filter(l=>l.on==='incident-timed-out').length,1)
  const ward=baseline.incidents.flatMap(([x],id)=>x>=64?[id]:[])
  console.log('Ward incidents',ward.length)
  send({type:'finish',now:0})
  assert.equal(s.phase,'RECON')
  const radar=new Radar(baseline,clock)
  const cam=new Camera()
  cam.resize(900,560)
  assert.equal(radar.rings.length,Math.min(10,ward.length))
  const hit=tick=>radar.hit(cam,tick,{logged:s.evidence,log:id=>send({type:'log',id})})
  hit(0)
  assert.equal(s.evidenceCount,0)
  for(const ring of radar.rings.slice(0,3)){
    const p=cam.project(ring.x,ring.y)
    radar.move({offsetX:p.x,offsetY:p.y,pointerType:'touch'})
    hit(0)
  }
  assert.equal(s.evidenceCount,Math.min(ward.length,3))
  if(ward.length<3)send({type:'timer',seconds:0})
  send({type:'finish',now:1000})
  assert.equal(s.phase,'OVERRIDE')
  send({type:'pin',index:0,point:[42,55]})
  assert.equal(s.pins[0],null)
  async function fail(reason){
    const before=policy(s)
    send({type:'lock'})
    await load()
    assert.equal(score(s.audit.pair.patched).misses[0].message,'AUDIT FAILED: '+reason)
    send({type:'finish'})
    assert.equal(s.phase,'OVERRIDE')
    assert.deepEqual(policy(s),before)
  }
  await fail('BLIND SPOT')
  const roads=s.audit.city.road_mask
  for(let y=0;y<128&&!s.pins[1];y++)for(let x=64;x<128&&!s.pins[1];x++)
    if(intersection(roads,x,y))send({type:'pin',index:s.pins[0]?1:0,point:[x,y]})
  if(act.number==='II'){
    assert(baseline.blocked_edges.some(([a,b])=>a[0]===63&&b[0]===64&&a[1]===72))
    await fail('OVER-CORRECTION')
    send({type:'bridge'})
    assert.equal(spent(s),55)
  }
  if(act.number==='III'){
    assert.equal(s.audit.pair.baseline.observed_mask[0][31],0)
    send({type:'drone',point:[90,70]})
    assert.equal(spent(s),50)
    const scan=await run(scenario(act,s,null,'FP32'),s.audit)
    assert.equal(Boolean(scan.health),online)
    assert.equal(scan.pair.baseline.observed_mask[17][22],255)
    assert.equal(scan.pair.baseline.observed_mask[0][31],0)
    send({type:'drone'})
    assert.equal(spent(s),30)
    send({type:'restore'})
    send({type:'pin',index:1,point:null})
  }
  for(const id of act.number==='II'?['fleet']:['floor','fleet'])send({type:'chip',id})
  assert(s.chips.length<=act.slots)
  send({type:'lock',now:2000})
  assert.equal(s.phase,'LOCKED')
  await load()
  assert.equal(s.phase,'REPLAY')
  const patched=s.audit.pair.patched
  if(act.number==='II')assert.equal(patched.blocked_edges.length,0)
  assert.deepEqual(baseline.incidents,patched.incidents)
  const replay=new ReplayEngine(patched)
  replay.play()
  const shared=new SharedClock(replay)
  shared.frame(0)
  assert.equal(shared.frame(1000),25)
  assert.equal(shared.frame(1000),25)
  shared.seek(125)
  assert.equal(shared.frame(2000),125)
  shared.toggle()
  assert.equal(shared.frame(2500),125)
  for(let now=2516;replay.playing;now+=16) {
    const left=shared.frame(now)
    assert.equal(left,shared.frame(now))
  }
  for(const r of [baseline,patched]) {
    const live=counts(r)
    assert.equal(live[r.budget_ticks],r.incidents.length-r.missed.length)
    for(let t=0;t<=r.budget_ticks;t++)
      assert.equal(live[t],r.ambulances.flatMap(a=>a.stops).filter(stop=>stop.completed_tick<=t).length)
  }
  send({type:'finish',now:30000})
  assert.equal(s.phase,'VERDICT')
  assert.equal(score(patched).win,true)
  assert.equal(s.attempts,act.number==='II'?3:2)
  console.log(s.audit.timings)
  assert(online?patched.inference_ms>0:patched.inference_ms===null)
  console.log(act.title,patched.device,patched.precision,patched.inference_ms,'ms',baseline.missed.length,'->',patched.missed.length,'missed',patched.tech_coverage_pct,patched.ward14_coverage_pct)
}

import { Camera } from '../src/render/projection.ts'
import { intersection, target, dialAngle, trustAt, leverAt } from '../src/game/input.ts'
const camera=new Camera()
for(const [w,h] of [[350,280],[850,520]]){
  camera.resize(w,h)
  for(const zoom of [1,2]){
    camera.zoomAt(w/2,h/2,zoom/camera.zoom)
    camera.pan(-10,7)
    const ward=camera.project(80.5,65.5)
    const tech=camera.project(48.5,65.5)
    assert.deepEqual(target(camera,initial.pins,0,ward.x,ward.y),{valid:true,outside:false,gx:80,gy:65})
    assert(!target(camera,initial.pins,0,tech.x,tech.y).valid)
    assert(!target(camera,[[80,65],null,null],1,ward.x,ward.y).valid)
    assert(target(camera,initial.pins,1,w+1,0).outside)
  }
}
assert.equal(trustAt(dialAngle(-30,30,0,true)),0)
assert.equal(trustAt(dialAngle(30,30,0,true)),100)
assert.equal(trustAt(dialAngle(0,-30,0,true)),50)
assert.equal(trustAt(dialAngle(-1,40,135,false)),100)
assert.deepEqual([0,56,111].map(y=>leverAt(y,112)),[2,1,0])
console.log('Pointer mapping checks passed')
