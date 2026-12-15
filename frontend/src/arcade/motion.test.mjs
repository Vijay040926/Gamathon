import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {scenarios} from './scenarios.ts'
import {derivePolicy} from '../game/policy.ts'
import {createSim,snapshot,step} from './sim.ts'
import {driver} from './balance.ts'
import {ambulance,pose,traffic} from '../render/vehicleMotion.ts'
const v=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
const {city,fallbackSim}=await v.ssrLoadModule('/src/utils/fallbackSim.ts')
await v.close()
const w=scenarios[0],grid=fallbackSim({...w,precision:'FP32',policy:derivePolicy(0,[])}).baseline.priority_grid
const s=createSim(String(w.seed),{shift:1,seconds:w.seconds},grid,city)
const act=driver(s,'skilled'),frames=[]
while(!s.done){act();step(s);frames.push(snapshot(s))}
const units=s.units.map(pose),cars=traffic(s),positions=new Float64Array(units.length*2)
let degrees=0,crewStep=0,trafficStep=0
const previous=new Map()
for(const frame of frames)for(let n=0;n<3;n++){
  for(const [i,u] of frame.units.entries()){
    const m=units[i]
    ambulance(m,u,n/3,1/60)
    positions[i*2]=m.x;positions[i*2+1]=m.y
  }
  for(const m of [...units,...cars(1/60,24,positions)]){
    if(m.show===false){previous.delete(m);continue}
    assert(Number.isFinite(m.x+m.y+m.angle))
    const past=previous.get(m)
    if(past){
      degrees=Math.max(degrees,Math.abs(m.angle-past.angle)*180/Math.PI)
      const d=Math.hypot(m.x-past.x,m.y-past.y)
      if(m.show)trafficStep=Math.max(trafficStep,d)
      else crewStep=Math.max(crewStep,d)
    }
    previous.set(m,{x:m.x,y:m.y,angle:m.angle})
  }
}
console.log({degrees,crewStep,trafficStep})
assert(degrees<25)
assert(trafficStep<.35)
assert(crewStep<1, "Unexpected full-cell jump")
if(crewStep>.35)console.warn('Ambulance displacement exceeds 0.35 cells/frame at simulation speed')
