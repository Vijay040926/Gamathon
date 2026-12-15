import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {scenarios} from './scenarios.ts'
import {derivePolicy} from '../game/policy.ts'
import {createSim,step} from './sim.ts'
import {bots,driver} from './balance.ts'
import {STORM,HZ,LOAD_SECONDS,tuning,ROAD} from './config.ts'
import {warningLabel,assertOpen,hazard,applyPlayerOrder,runHeadless} from './sim.ts'
const server=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
const {city,fallbackSim}=await server.ssrLoadModule('/src/utils/fallbackSim.ts')
await server.close()

for(const w of scenarios){
 const grid=fallbackSim({...w,precision:'FP32',policy:derivePolicy(0,[])}).baseline.priority_grid
 const game=(seed=w.seed,comparison=false)=>createSim(String(seed),{shift:w.id,seconds:w.seconds,comparison},grid,city)
 if(w.id===1){
   const s=game(),r=s.roads,u=s.units[1],c=s.schedule[1]
   s.active=[c]
   assert(applyPlayerOrder(s,u.id,c.id))
   const p=u.path.slice(1,-1).find(q=>r.canClose(q))
   const v=r.closedSetVersion
   r.closed.add(p);assert(r.closedSetVersion>v)
   assert(!r.route(u.cell,c.cell).path.includes(p))
   hazard(s,'test',[p],[])
   assert(u.path.length&&!u.path.includes(p))
   hazard(s,'test',[c.cell],[])
   assert.equal(c.state,'open');assert.equal(u.state,'idle')
   assert(!applyPlayerOrder(s,u.id,c.id))
   u.state='toHospital';u.target=c;u.cargo=[c];c.state='picked'
   hazard(s,'test',[r.hospitals[1]],[])
   assert.equal(u.path.at(-1),r.hospitals[0])
   assertOpen(s)
 }
 if(w.id===6){
   // Exercise legacy double diversion in an isolated scenario fixture.
   const rules=tuning(6),events=w.events
   rules.decoy=true
   w.events=[23,54].map(t=>({type:'takeover',tick:t*HZ,duration:6*HZ,telegraph:5*HZ}))
   // Two low-priority assignments already in progress as the VIP offers open.
   const s=game(),t=w.events[0].tick
   rules.decoy=false;w.events=events
   const pair=s.schedule.filter(c=>c.zone==='ward14').slice(0,2)
   const vip=s.schedule.filter(c=>!c.countsTowardScore)
   assert.equal(vip.length,4)
   s.tick=t;s.cursor=s.schedule.length;s.active=[...pair,vip[0]]
   for(const c of s.active)c.deadlineTick=t+200
   for(const [i,c] of pair.entries())assert(applyPlayerOrder(s,s.units[i].id,c.id))
   step(s)
   while(s.tick<vip[1].spawnTick)step(s)
   s.active.push(vip[1]);step(s)
   const warnings=s.timeline.filter(e=>e.event==='warning')
   assert.equal(warnings.length,2)
   assert.notEqual(warnings[0].unit,warnings[1].unit)
   assert(warnings[1].tick-warnings[0].tick>=1.2*HZ)
 }
 for(let n=0;n<10;n++)for(const bot of bots){
   const auto=bot==='autopilotOnly',s=game(w.seed+n,auto),act=driver(s,bot)
   if(w.id===2)assert.deepEqual(s.units.map(u=>u.cell%128>=64),[false,true,false])
   while(!s.done){
     const next=s.cursor,roads=s.roads,closed=roads.closed
     if(n===0&&auto)for(const e of s.districts?.alerts??[]){
       if(s.tick===HZ*(e.at-e.lead)){
         assert(e.lead>=3)
         assert(warningLabel(s).includes(e.text))
       }
     }
     act();step(s);assertOpen(s)
     if(w.id===1)assert.equal(s.roads.closed.size,0)
     if(w.id===2&&s.tick>w.events[0].tick){
       assert(roads.closed.has(STORM.bridgeCell))
       if(s.tick===w.events[0].tick+1){
         assert(w.events[0].telegraph>=6*HZ)
         const bridge=STORM.bridgeCell
         const detour=roads.route(bridge-2,bridge+1).path
         assert(detour.length>4&&detour.every(c=>!roads.closed.has(c)))
         for(const h of roads.hospitals)assert(s.units.some(u=>
           (u.cell%128>=64)===(h%128>=64)||roads.route(u.cell,h).cost<=tuning(2).speed*tuning(2).life))
       }
     }
     if(closed!==roads.closed){
       assert(Number.isFinite(roads.route(...roads.hospitals).cost))
       for(const c of s.schedule)assert(!roads.closed.has(c.cell))
     }
     for(let k=next;k<s.cursor;k++){
       const c=s.schedule[k]
       assert(s.units.some(u=>{
         const trip=roads.route(u.cell,c.cell)
         return trip.cost/tuning(w.id).speed+LOAD_SECONDS+(trip.clear===undefined?0:ROAD.clear)<=(c.deadlineTick-c.spawnTick+2)/HZ
       }),w.title+' unreachable '+n+' call '+c.id)
     }
     if(s.roads.closed.size){
       for(const u of s.units)for(let j=u.pathIndex+1;j<u.path.length;j++)assert(!s.roads.closed.has(u.path[j]))
     }
   }
   if(auto&&w.events.some(e=>e.type==="tunnel")){
     const events=w.events.filter(e=>e.type==='tunnel')
     assert.equal(s.timeline.filter(e=>e.event==='collapse').length,2)
     assert(s.districts.debris.length>=2)
     assert.equal(s.schedule.filter(c=>c.zone==='tech'&&c.severity==='CRITICAL'&&c.spawnTick===events[0].tick).length,2)
   }
   if(auto){
     const replay=runHeadless(s.seed,s.config,grid,city,{autopilotOnly:true,record:n===0})
     assert.deepEqual(replay.timeline,s.timeline)
     for(const f of replay.frames)for(const u of f.units)assert(!f.closed.has(u.cell))
   }
 }
 console.log(w.title,'barrier checks passed')
}

import {risingDifficulty} from './balance.ts'
const curve=scenarios.map(w=>({bot:'skilled',shift:w.id,wins:100-5*w.id}))
assert(risingDifficulty(curve,scenarios.length))
curve[1].wins++
assert(!risingDifficulty(curve,scenarios.length))
