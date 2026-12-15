import {guard} from './guard.mjs'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {scenarios as campaign} from './scenarios.ts'
const waves=campaign.slice(0,3)
import {derivePolicy} from '../game/policy.ts'
import {driver} from './balance.ts'
import {step} from './sim.ts'
import {SHIFT_SECONDS} from './config.ts'

const server=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
try{
  Object.defineProperty(navigator,'onLine',{value:false})
  const data=new Map([['ghostward.save.v2','malformed'],['ghostward.arcade.v1.tutorial','seen']])
  globalThis.localStorage={getItem:k=>data.get(k)??null,removeItem:k=>data.delete(k),setItem:(k,v)=>data.set(k,v)}
  let requests=0
  globalThis.fetch=()=>{requests++;throw Error('No network')}
  const load=file=>server.ssrLoadModule('/src/'+file)
  const {default:Arcade}=await load('arcade/Arcade.tsx')
  assert.match(renderToStaticMarkup(createElement(Arcade)),/START/)
  const {run}=await load('game/api.ts')
  const {Recording,liveRate}=await load('arcade/recording.ts')
  const {snapshot}=await load('arcade/sim.ts')
  const {ArcadeReplay}=await load('game/SplitReplay.tsx')
  const {Session}=await load('arcade/session.ts')
  const {grade,compare}=await load('arcade/report.ts')
  const {default:Deploy}=await load('arcade/Deploy.tsx')
  const {ArcadeSigned}=await load('game/Signed.tsx')
  const {radio}=await load('arcade/radio.ts')
  const {obscured}=await load('arcade/streets.ts')
  const reports=[]
  for(const [i,w] of waves.entries()){
    const a=await run({seed:w.seed,cards:w.cards,precision:'FP32',device:null,policy:derivePolicy(0,[])})
    assert.equal(a.health,null)
    const game=new Session(w,{seconds:SHIFT_SECONDS,shift:i+1},a)
    if(i===0){
      const aborted=new Session(w,{seconds:SHIFT_SECONDS,shift:2},a)
      const early=aborted.sim
      while(!early.done){
        assert(early.livesLost<5)
        step(early)
      }
      assert(early.aborted&&early.tick<early.limit)
      assert.equal(early.livesLost,5)
      const frozen=JSON.stringify(early)
      step(early)
      assert.equal(JSON.stringify(early),frozen)
      const replay=compare(aborted,1)
      assert.equal(replay.frames.length,early.tick+1)
      assert(replay.timeline.every(e=>e.tick<=early.tick))
      const sim=new Session(w,{seconds:SHIFT_SECONDS,shift:2},a).sim
      const caller=sim.schedule[1],transmit=radio(sim)
      sim.timeline.push({id:caller.id,tick:0,event:'override',cell:caller.cell})
      assert(transmit())
      sim.patches=[{cell:caller.cell,start:0,radius:5}]
      assert(obscured(sim,caller.cell%128,caller.cell>>7))
      assert.equal(transmit(),'')
    }
    const s=game.sim,act=driver(s,'skilled')
    while(!s.done){act();step(s);game.frames.push(snapshot(s))}
    const comparison=compare(game,1)
    const {report,frames}=comparison
    {
      const clock=new Recording(game,frames,comparison.timeline)
      assert.equal(liveRate(clock.sides[0],'tech',0),null)
      for(const [i,v] of clock.sides.entries()){
        const tape=i?game.frames:frames
        const mid=tape.find(f=>f.active.some(p=>p.countsTowardScore&&p.zone==='tech')&&
          v.tape.some(e=>e.tick<f.tick&&e.event==='saved'&&s.schedule[e.id].zone==='tech'))
        assert(mid)
        const resolved=v.tape.filter(e=>e.tick<mid.tick&&['saved','lost'].includes(e.event)&&s.schedule[e.id].zone==='tech')
        const pending=mid.active.filter(p=>p.countsTowardScore&&p.zone==='tech')
        assert.equal(liveRate(v,'tech',mid.tick),100*resolved.filter(e=>e.event==='saved').length/(resolved.length+pending.length))
      }
      clock.seek(clock.duration)
      for(const [i,v] of clock.sides.entries()){
        v.frame(5000)
        for(const d of report.districts)assert.equal(liveRate(v,d.zone,s.tick,true),i?d.player:d.ai)
      }
      assert.notEqual(liveRate(clock.sides[0],'ward14',s.tick,true),liveRate(clock.sides[1],'ward14',s.tick,true))
      const before=JSON.stringify(s)
      for(const t of [250,1200,0,60]){
        clock.seek(t)
        for(const [index,v] of clock.sides.entries()){
          v.frame(5000)
          assert.equal(v.sim.tick,t)
          assert.equal(v.sim.active,(index?game.frames:frames)[t].active)
        }
      }
      clock.setSpeed(2);clock.toggle()
      for(const v of clock.sides)v.frame(5500)
      assert.equal(clock.tick,80)
      assert.equal(JSON.stringify(s),before)
      const replay=()=>renderToStaticMarkup(createElement(ArcadeReplay,{game,comparison,finish(){}}))
      assert.match(replay(),/Compare dispatches/)
      game.setQuality(0)
      assert.doesNotMatch(replay(),/Compare dispatches/)
    }
    assert(!s.aborted&&s.tick===s.limit)
    assert.equal(frames.length,s.limit+1)
    assert.equal(report.countered,s.countered)
    assert.equal(report.suffered,s.suffered)
    assert.equal(report.device,null)
    assert.equal(report.districts[0].player,s.saved.ward14*100/s.spawned.ward14)
    assert.equal(report.ledger.flatMap(g=>g.rows).length,s.spawned.tech+s.spawned.ward14)
    assert.equal(report.stats.score,s.points)
    assert.equal(report.stats.abilities,s.timeline.filter(e=>e.event==='ability').length)
    assert.equal(report.stats.seconds,0)
    reports.push(report)
  }
  await pointerChecks(load,await run({...waves[0],precision:'FP32',policy:derivePolicy(0,[])}))
  // Exercise the complete five-shift document, including long lists of missed callers.
  const {scenarios}=await load('arcade/scenarios.ts')
  const all=[]
  for(const w of scenarios){
    const a=await run({seed:w.seed,cards:w.cards,precision:'FP32',device:null,policy:derivePolicy(0,[])})
    const g=new Session(w,{seconds:w.seconds,shift:w.id},a)
    const untouched=JSON.stringify(g.sim)
    g.deploying=g.paused=true
    const card=renderToStaticMarkup(createElement(Deploy,{game:g,retry:false}))
    assert(card.includes('SHIFT '+w.id+' / '+scenarios.length)&&card.includes(w.time)&&card.includes(w.title))
    assert(card.includes(w.difficultyTier.label))
    if(w.newHazard)assert(card.includes(w.newHazard.label))
    g.deploy();assert(!g.paused)
    assert.equal(JSON.stringify(g.sim),untouched)
    const act=driver(g.sim,'skilled')
    const s=g.sim
    assert.equal(s.schedule.filter(c=>c.countsTowardScore).length,w.spawnRamp.length)
    assert.equal(w.triage,w.id>=2)
    if(w.id===2)assert(s.units.find(u=>u.id==='A2').cell%128>=64)
    while(!s.done){
      act()
      step(s);g.frames.push(snapshot(s))
      if(w.id===1){assert(s.active.length<=2);assert(s.beds.every(b=>!b.length))}
    }
    const alerts=s.timeline.filter(e=>e.event==='warning')
    assert(alerts.length<=w.hijack.cap)
    for(let j=1;j<alerts.length;j++)assert(alerts[j].tick-alerts[j-1].tick>=(w.id===6?1.2:w.hijack.frequency)*20)
    const review=compare(g,1)
    assert(!s.aborted&&s.livesLost<w.hearts)
    assert(review.report.districts.every(d=>d.player>=100*w.winThreshold))
    const replay=new Recording(g,review.frames,review.timeline)
    for(const e of w.events){
      if(e.tick>0)assert(e.telegraph>=60)
      for(const tick of [e.tick+1,Math.min(s.limit,e.tick+e.duration+1),Math.max(0,e.tick-1)]){
        replay.seek(tick)
        for(const side of replay.sides){
          side.frame(5000)
          const current=side.sim,r=current.roads
          assert.equal(current.tick,tick)
          assert(r.hospitals.some(h=>h!==current.offline))
          assert(Number.isFinite(r.route(...r.hospitals).cost))
          assert(!current.active.some(c=>r.closed.has(c.cell)))
          if(e.type==='outage')assert.equal(current.offline!==-1,tick===e.tick+1,'hospital at '+tick)
          if(e.type==='tunnel'&&tick>e.tick){
            assert(current.districts.debris.length>0)
            assert(current.districts.debris.every(p=>r.closed.has(p)))
          }
          if(e.type==='sector'){
            assert.equal(current.districts.sector.length>0,tick===e.tick+1,'sector at '+tick)
            for(const p of current.districts.sector)assert(r.closed.has(p))
          }
        }
      }
    }
    all.push(review.report)
  }
  const full=renderToStaticMarkup(createElement(ArcadeSigned,{reports:all,restart(){}}))
  for(const w of scenarios)assert(full.includes(w.title))
  assert(full.includes('Overall grade '+grade(all)))
  assert.equal(full.split('Telemetry unavailable (offline fallback)').length-1,scenarios.length)
  const card=renderToStaticMarkup(createElement(ArcadeSigned,{reports,restart(){}}))
  assert(card.includes('Telemetry unavailable (offline fallback)'))
  assert(card.includes('Overall grade '+grade(reports)))
  for(const report of reports){
    assert(card.includes('Grade '+grade([report])))
    if(grade([report])==='S')assert(report.districts.every(d=>d.player>=90))
  }
  assert.equal(grade([{...reports[0],districts:reports[0].districts.map(d=>({...d,player:89}))}]),'A')
  assert.match(card,/SUTRA-9 alone across 20 seeds/)
  assert.equal(requests,0)
}finally{await server.close()}
// Exercise real canvas input handlers with a no-op paint surface. No FPS claims.
async function pointerChecks(load,audit){
  const {Camera}=await load('render/projection.ts')
  const {mount,View}=await load('arcade/view.ts')
  const {createSim,HZ}=await load('arcade/sim.ts')
  const {HIJACK}=await load('arcade/config.ts')
  const {x,y}=await load('arcade/roads.ts')
  let draw
  const noop=()=>{}
  const canvas=()=>({style:{},parentElement:{style:{removeProperty:noop}},clientWidth:1440,clientHeight:900,
    setPointerCapture:noop,getContext:()=>brush()})
  const brush=()=>new Proxy({canvas:canvas(),measureText:t=>({width:t.length*7}),
    createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),createRadialGradient:()=>({addColorStop:noop})},{get:(o,k)=>o[k]??noop})
  Object.assign(globalThis,{document:{createElement:canvas},devicePixelRatio:1,matchMedia:()=>({matches:false}),
    ResizeObserver:class{observe(){}disconnect(){}},requestAnimationFrame:f=>{draw=f},cancelAnimationFrame:noop})
  await guard(load,audit,{cam:Camera,mount,View,canvas:brush,draw:t=>draw(t)})
  const {Orbit}=await load('render3d/camera.ts')
  for(const perspective of [false,true])for(const action of ['chain','tap','hold','invalid','blocked']){
    const cam=new Camera(),layers=Array.from({length:4},brush),top=layers[3].canvas
    const s=createSim('129',{seconds:SHIFT_SECONDS,shift:action==='hold'?4:1},audit.pair.baseline.priority_grid,audit.city)
    const [p,q]=s.schedule,u=s.units[1]
    s.active=[p,q];s.cursor=2
    p.severity=action==='invalid'?'CRITICAL':'STANDARD';q.severity='STANDARD'
    const view=new View(s,1),orbit=new Orbit()
    orbit.resize(1440,900)
    if(perspective){
      if(action==='chain')localStorage.removeItem('ghostward.arcade.v3.guide')
      view.three=true
      view.stub={render:()=>0,resize(){},dispose(){},gridToScreen:orbit.project.bind(orbit),screenToGrid:orbit.inverse.bind(orbit)}
    }
    const unmount=mount(view,layers,cam,audit.pair.baseline,{},{})
    const point=cell=>{
      const pos=(perspective?orbit:cam).project(x(cell)+.5,y(cell)+.5)
      return {offsetX:pos.x,offsetY:pos.y,pointerId:1}
    }
    const home=point(u.cell)
    const guideLabels=[]
    layers[3].fillText=text=>guideLabels.push(text)
    const start=performance.now()
    draw(start)
    if(action==='chain')assert(guideLabels.includes('Drag to call'))
    if(action==='tap')assert(!guideLabels.includes('Drag to call'))
    top.onpointerdown(home)
    if(action==='chain')assert.equal(localStorage.getItem('ghostward.arcade.v3.guide'),'done')
    if(action==='blocked'){
      s.roads.update([q.cell],[])
      top.onpointermove(point(q.cell));draw(performance.now())
      assert(guideLabels.includes('BLOCKED'))
      top.onpointerup(point(q.cell))
      assert.equal(u.target,undefined);assert.equal(s.overrides,0)
      unmount();continue
    }
    if(action==='tap')top.onpointerup(home)
    if(action==='tap')top.onpointerdown(point(q.cell))
    else top.onpointermove(point(q.cell))
    if(action==='chain'||action==='invalid')top.onpointermove(point(p.cell))
    if(action==='chain'||action==='invalid'){
      const captions=[],rings=[]
      layers[3].fillText=t=>captions.push(t)
      layers[3].arc=(a,b,r)=>rings.push([a,b,r])
      const size=s.roads.cache.size
      draw(performance.now())
      assert.equal(s.roads.cache.size,size,'preview must not write dispatch cache')
      if(action==='chain'){
        assert(captions.some(t=>/^~\d+s/.test(t)))
        assert(captions.includes('1')&&captions.includes('2'))
        assert(rings.some(([a,b,r])=>a===point(p.cell).offsetX&&b===point(p.cell).offsetY&&r>=22))
      }else assert(captions.includes('CAPACITY'))
    }
    top.onpointerup(point(action==='chain'||action==='invalid'?p.cell:q.cell))
    if(action==='invalid')assert.equal(u.target,undefined)
    else assert.equal(u.target,q)
    if(action==='chain')assert.equal(u.second,p)
    if(action==='hold'){
      s.tick=30*HZ;s.cursor=s.schedule.length
      for(const call of s.active)call.deadlineTick+=s.tick
      step(s);assert(u.warning)
      top.onpointerdown(point(u.cell))
      const now=performance.now()
      for(let t=1;t<=HZ*HIJACK.hold+1;t++)draw(now+t*1000/HZ)
      assert.equal(s.countered,1)
    }
    unmount()
  }
}
