// Run after npm run build using node tests/replay.mjs. No server required.
import assert from 'node:assert/strict'
import { build } from 'vite'
import { ReplayEngine } from '../src/engine/replay.ts'
import { Camera } from '../src/render/projection.ts'
// The production chunk shares A* with the browser entry. Bundle just the
// simulator for Node so loading it never starts React or requires a DOM.
const [{output}]=await build({
  configFile:false,logLevel:'silent',
  build:{write:false,lib:{entry:'src/utils/fallbackSim.ts',formats:['es']}}
})
const fallback=await import('data:text/javascript;base64,'+Buffer.from(output.find(c=>c.isEntry).code).toString('base64'))
const scenario={seed:999,cards:['monsoon_cloudburst','unmapped_alleyway'],policy:{unmapped_priority_floor:.65,gis_weight_dampener:.8,highway_sla_reserve:.4}}
const pair=fallback.fallbackSim(scenario)
for(const data of [pair.baseline,pair.patched]) {
  const replay=new ReplayEngine(data,25), events=[]
  const unsubscribe=replay.subscribe(e=>events.push(e))
  replay.play()
  assert.equal(events.length,3)
  replay.advance(1000);assert.equal(replay.currentTick,25)
  replay.pause();replay.advance(1000);assert.equal(replay.currentTick,25)
  replay.setSpeed(2);replay.play();replay.advance(1000);assert.equal(replay.currentTick,75)
  replay.advance(20000)
  assert.equal(replay.currentTick,data.budget_ticks)
  assert.deepEqual(events,replay.events)
  assert.equal(events.filter(e=>e.type==='incident-timed-out').length,data.missed.length)
  assert.equal(events.filter(e=>e.type==='incident-served').length,data.incidents.length-data.missed.length)
  assert(!replay.playing)
  const count=events.length
  replay.seek(0);replay.play()
  for(let i=0;i<1000;i++)replay.advance(10)
  assert.deepEqual(events.slice(count),replay.events)
  unsubscribe()
  for(const {route,steps} of replay.tracks){
    assert.equal(steps[data.budget_ticks],route.path.length-1)
    assert.equal(steps[0],0)
    for(let k=1;k<steps.length;k++) assert(steps[k]===steps[k-1]||steps[k]===steps[k-1]+1)
    for(const stop of route.stops) {
      for(let t=stop.completed_tick-data.service_ticks;t<=stop.completed_tick;t++) assert.deepEqual(route.path[steps[t]],stop.point)
    }
  }
  console.log('Stops per unit',data.ambulances.map(a=>a.stops.length),'timed out',data.missed.length)
}
assert(pair.baseline.ambulances.every(a=>a.stops.length && a.stops.every(s=>s.point[0]<64)))
assert(pair.baseline.missed.every(p=>p[0]>=64))
const c=new Camera()
c.resize(900,690)
for(const factor of [1,1.5,2,20,.01]){
  c.zoomAt(345,317,factor)
  c.pan(-34,21)
  assert(c.zoom>=1 && c.zoom<=5)
  for(let x=0;x<128;x++)for(let y=0;y<128;y++){
    const p=c.project(x,y,3)
    const q=c.inverse(p.x,p.y,3)
    assert(Math.abs(x-q.x)<1e-8 && Math.abs(y-q.y)<1e-8)
  }
}
console.log('Replay and projection checks passed')

for(const [width,height,top,bottom] of [[1280,720,112,164],[1920,1080,110,160],[390,844,146,184],[820,420,100,140]]){
  const camera=new Camera()
  camera.resize(width,height,top,bottom)
  for(const [x,y] of [[0,0],[128,0],[0,128],[128,128]]){
    camera.reset()
    const start=camera.project(x,y)
    assert(start.x>=0&&start.x<=width&&start.y>=top&&start.y<=height-bottom)
    for(const zoom of [1,1.25,2,3,4,5]){
      camera.zoomAt(width/2,height/2,zoom/camera.zoom)
      const p=camera.project(x,y)
      camera.pan(width/2-p.x,(height+top-bottom)/2-p.y)
      const corner=camera.project(x,y)
      assert(corner.x>0&&corner.x<width&&corner.y>top&&corner.y<height-bottom)
      const grid=camera.inverse(corner.x,corner.y)
      assert(Math.abs(grid.x-x)<1e-8&&Math.abs(grid.y-y)<1e-8)
    }
  }
}
console.log('HUD clearance and corner picking passed at six zoom levels')
