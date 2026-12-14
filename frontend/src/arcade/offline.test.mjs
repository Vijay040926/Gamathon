import {guard} from './guard.mjs'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {createElement} from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {waves} from '../game/waves.ts'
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
  const {Recording}=await load('arcade/recording.ts')
  const {snapshot}=await load('arcade/sim.ts')
  const {ArcadeReplay}=await load('game/SplitReplay.tsx')
  const {Session}=await load('arcade/session.ts')
  const {compare}=await load('arcade/report.ts')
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
        assert(early.livesLost<4)
        step(early)
      }
      assert(early.aborted&&early.tick<early.limit)
      assert.equal(early.livesLost,4)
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
    while(!s.done){act();step(s);if(i===0)game.frames.push(snapshot(s))}
    const comparison=compare(game,1)
    const {report,frames}=comparison
    if(i===0){
      const clock=new Recording(game,frames,comparison.timeline)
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
    if(i===0)assert.equal(report.stats.seconds,0)
    else assert(report.stats.seconds>0)
    reports.push(report)
  }
  await pointerChecks(load,await run({...waves[0],precision:'FP32',policy:derivePolicy(0,[])}))
  const card=renderToStaticMarkup(createElement(ArcadeSigned,{reports,restart(){}}))
  assert(card.includes('Telemetry unavailable (offline fallback)'))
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
  for(const action of ['chain','tap','hold','invalid']){
    const cam=new Camera(),layers=Array.from({length:4},brush),top=layers[3].canvas
    const s=createSim('129',{seconds:SHIFT_SECONDS,shift:action==='hold'?3:1},audit.pair.baseline.priority_grid,audit.city)
    const [p,q]=s.schedule,u=s.units[1]
    s.active=[p,q];s.cursor=2
    p.severity=action==='invalid'?'CRITICAL':'STANDARD';q.severity='STANDARD'
    const unmount=mount(new View(s,1),layers,cam,audit.pair.baseline,{},{})
    const point=cell=>{
      const pos=cam.project(x(cell)+.5,y(cell)+.5)
      return {offsetX:pos.x,offsetY:pos.y,pointerId:1}
    }
    const home=point(u.cell)
    top.onpointerdown(home)
    if(action==='chain')assert.equal(localStorage.getItem('ghostward.arcade.v3.guide'),'done')
    if(action==='tap')top.onpointerup(home)
    if(action==='tap')top.onpointerdown(point(q.cell))
    else top.onpointermove(point(q.cell))
    if(action==='chain'||action==='invalid')top.onpointermove(point(p.cell))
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
