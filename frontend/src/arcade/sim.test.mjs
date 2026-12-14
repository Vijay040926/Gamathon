import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createSim,step,applyPlayerOrder,runHeadless} from './sim.ts'
import {distance} from './roads.ts'
const fixture=process.argv[2]?JSON.parse(readFileSync(process.argv[2],'utf8')):null
const city=fixture?.[0]??JSON.parse(readFileSync(new URL('../../../backend/data/city_sector.json',import.meta.url)))
import {createServer} from 'vite'
import {waves} from '../game/waves.ts'
import {derivePolicy} from '../game/policy.ts'
async function opening(){
 const v=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
 try{
   const {fallbackSim}=await v.ssrLoadModule('/src/utils/fallbackSim.ts')
   return fallbackSim({...waves[0],precision:'FP32',policy:derivePolicy(0,[])}).baseline
 }finally{await v.close()}
}
const samples=fixture?.[1]??[await opening()]
for(const [i,row] of samples.entries()){
 const args=[String(row.seed),{seconds:90,shift:i+1},row.priority_grid,city]
 const a=runHeadless(...args,{autopilotOnly:true})
 assert.deepEqual(a,runHeadless(...args,{autopilotOnly:true}))
 assert.equal(a.saved.ward14,0)
 assert(a.saved.tech>=4*a.lost.tech)
 const s=createSim(...args)
 while(!s.done){
  step(s)
  for(const c of s.active)if(c.zone==='ward14'&&c.state==='open'){
    const u=s.units.find(u=>u.state==='idle'&&u.id==='A2')??s.units.find(u=>u.state==='idle')
    if(u)assert(applyPlayerOrder(s,u.id,c.id))
  }
  for(const u of s.units)u.path.forEach((c,j)=>{
    assert(s.roads.mask[c]&&!s.roads.closed.has(c))
    if(j)assert.equal(distance(c,u.path[j-1]),1)
  })
 }
 assert(s.saved.ward14>=4*s.lost.ward14&&s.saved.tech>=4*s.lost.tech)
 assert(s.saved.ward14>0)
 const recorded=runHeadless(...args,{autopilotOnly:true,record:true})
 assert.equal(recorded.frames.length,s.limit+1)
 assert.deepEqual(recorded.timeline,a.timeline)
 if(i===2&&row.seed===74){
   const test=createSim(...args)
   while(!test.done){
     step(test)
     for(const c of test.active){
       if(c.zone!=='ward14'||c.state!=='open'||test.tick-c.spawnTick<20)continue
       const u=test.units.find(a=>a.state==='toCall'&&!a.target.manual)??test.units.find(a=>a.state==='idle')
       if(u)applyPlayerOrder(test,u.id,c.id)
     }
   }
   assert(test.saved.tech<4*test.lost.tech&&test.saved.ward14>=4*test.lost.ward14)
 }

 console.log(row.seed,a.saved,a.lost,s.saved,s.lost)
}
