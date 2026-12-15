import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createSim,HZ} from './sim.ts'
import {BOT,livesFor,tuning,SHIFT_SECONDS,LOAD_SECONDS} from './config.ts'
import {scenarios} from './scenarios.ts'
const waves=[scenarios[0],scenarios[1],scenarios[4]]
import {createServer} from 'vite'
import {derivePolicy} from '../game/policy.ts'
const server=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
const city=JSON.parse(readFileSync(new URL('../../../backend/data/city_sector.json',import.meta.url)))
const grids=[]
try{
  const {fallbackSim}=await server.ssrLoadModule('/src/utils/fallbackSim.ts')
  for(const w of waves)grids.push(fallbackSim({...w,precision:'FP32',policy:derivePolicy(0,[])}).baseline.priority_grid)
}finally{await server.close()}
import {bots,measure} from './balance.ts'
const table=bots.map(bot=>measure(city,grids[0],1,waves[0].seed,bot))
if(process.env.WARD_BALANCE){
  for(const [i,w] of waves.entries())for(const bot of bots){
    const check={parkedWins:0}
    const row=measure(city,grids[i],[1,2,5][i],w.seed,bot,3,30,check)
    console.log(JSON.stringify({...row,...check}))
    assert(row.calls<=waves[i].spawnRamp.length)
    if(bot==='autopilotOnly')assert.equal(row.wins,0)
  }
}
import {createHash} from 'node:crypto'
assert.equal(createHash('sha256').update(JSON.stringify(table.slice(0,3))).digest('hex'),'6018175d7d74b0d963bbbbd94b7d7235340a5128062570357109f220d31116f1')
function game(i=0,n=0){
  return createSim(String(waves[i].seed+n),{seconds:SHIFT_SECONDS,shift:[1,2,5][i]},grids[i],city)
}
for(let i=0;i<waves.length;i++)for(let n=0;n<BOT.seeds;n++){
  const s=game(i,n)
  for(const c of s.schedule){
    assert(s.units.some(u=>Math.ceil(s.roads.route(u.cell,c.cell).cost*HZ/tuning([1,2,5][i]).speed)+LOAD_SECONDS*HZ<=c.deadlineTick-c.spawnTick))
  }
}

import {applyPlayerOrder,step,validChain} from './sim.ts'
import {UNLOAD_SECONDS} from './config.ts'
{
  const s=game(2),[a,b]=s.units,[p,q]=s.schedule
  s.cursor=2;s.active=[p,q]
  p.severity=q.severity='STANDARD'
  assert(!validChain(a,[p,p]))
  assert(validChain(a,[p,q]))
  q.severity='CRITICAL'
  assert(!applyPlayerOrder(s,a.id,p.id,q.id))
  assert.equal(p.state,'open')
  q.severity='STANDARD'
  p.cell=q.cell=a.cell
  assert(applyPlayerOrder(s,a.id,p.id,q.id))
  for(let i=0;i<2*(1+HZ*LOAD_SECONDS);i++)step(s)
  assert.equal(a.cargo.length,2)
  assert(!applyPlayerOrder(s,a.id,p.id))
  b.cell=a.cell;b.state='toHospital';b.path=[a.cell]
  const patient={...p,id:-1}
  b.target=patient;b.cargo=[patient];s.active.push(patient)
  step(s)
  assert.equal(a.state,'unloading')
  assert.equal(b.state,'queued')
  assert.equal(s.saved.tech,0)
  for(let i=0;i<HZ*UNLOAD_SECONDS;i++)step(s)
  assert.equal(s.saved.tech+s.saved.ward14,2)
  assert.equal(b.state,bedsFor(5)[0]>=3?'unloading':'queued')
}

// No manual return order should be necessary after either pickup pattern.
for(const paired of [false,true]){
  const s=game(),u=s.units[1],[,p,q]=s.schedule
  s.active=[p,q];s.cursor=s.schedule.length
  assert(applyPlayerOrder(s,u.id,p.id,paired?q.id:undefined))
  while(!s.done&&u.state!=='toHospital')step(s)
  assert.equal(u.cargo.length,paired?2:1)
  const nearest=s.roads.hospitals.map(h=>s.roads.route(u.cell,h)).sort((a,b)=>a.cost-b.cost)[0]
  assert.equal(u.path.at(-1),nearest.path.at(-1))
  while(!s.done&&u.state!=='idle')step(s)
  assert.equal(s.saved.ward14,paired?2:1)
  assert.equal(s.beds.flat().length,0)
}

import {lock} from './sim.ts'
const opening=tuning(5)
function warning(carry=false){
  const s=game(2),[offer,p]=s.schedule,u=s.units[1]
  s.tick=opening.firstHijack*HZ;s.cursor=s.schedule.length;s.active=[p,offer]
  for(const c of s.active){c.deadlineTick+=s.tick-c.spawnTick;c.spawnTick=s.tick}
  assert(applyPlayerOrder(s,u.id,p.id))
  if(carry)u.cargo.push({...p,state:'picked'})
  step(s)
  return {s,u,p,offer}
}
{
  const {s,u,p,offer}=warning()
  assert(u.warning)
  while(s.tick<(opening.firstHijack+opening.warning)*HZ)step(s)
  assert.equal(u.target,p)
  step(s)
  assert.equal(s.suffered,1);assert.equal(p.state,'open');assert.equal(u.target,offer)
  const a=warning()
  assert(lock(a.s,a.u));assert(!a.u.warning);assert.equal(a.s.countered,1)
  assert(!warning(true).u.warning)
  const b=warning()
  assert(applyPlayerOrder(b.s,b.u.id,b.p.id));assert.equal(b.s.countered,1)
}

{
  const {s,u,offer}=warning()
  offer.state='assigned';step(s);assert(!u.warning)
  const a=warning()
  a.s.grid=grids[0].map(row=>row.slice())
  const cell=a.p.cell
  a.s.grid[cell>>9][(cell%128)>>2]=a.s.grid[a.offer.cell>>9][(a.offer.cell%128)>>2]
  step(a.s);assert(!a.u.warning)
}

import {visible,reveal} from './sim.ts'
import {x,y} from './roads.ts'
import {XRAY_DRAIN_PER_SEC,XRAY_UNLOCK} from './config.ts'
{
  const s=game(1),[tech,ward]=s.schedule
  s.patches=[{cell:ward.cell,start:0,radius:8}]
  assert(!visible(s,ward));assert(visible(s,tech))
  assert(visible(s,ward,{x:x(ward.cell),y:y(ward.cell)}))
  reveal(s,true);assert(visible(s,ward))
  for(let t=0;t<Math.ceil(100*HZ/XRAY_DRAIN_PER_SEC);t++)step(s)
  assert(s.locked&&!s.lens)
  reveal(s,true);assert(!s.lens)
  while(s.battery<XRAY_UNLOCK){assert(s.locked);step(s)}
  assert(!s.locked)
}

import {waiting} from './sim.ts'
import {STORM,TRAINING,ENDLESS} from './config.ts'
{
  const one=game(),act=driver(one,'skilled')
  while(!one.done){act();step(one)}
  assert.equal(createHash('sha256').update(JSON.stringify(one)).digest('hex'),'7ce9535a7610a837bf507284464bb9f2714dc28a6fc3f718c5728d195e00ca21')
}
import {driver} from './balance.ts'
{
  const tutorial=createSim('129',{seconds:TRAINING.seconds,shift:0,tutorial:true},grids[0],city)
  while(!waiting(tutorial)&&!tutorial.done)step(tutorial)
  assert(waiting(tutorial))
  assert(applyPlayerOrder(tutorial,'A2',tutorial.schedule[1].id))
  while(!tutorial.done)step(tutorial)
  assert.equal(tutorial.tick,HZ*TRAINING.seconds)
  const endless=createSim('74',{seconds:SHIFT_SECONDS,endless:true,shift:8},grids[2],city)
  while(!endless.done)step(endless)
  assert.equal(endless.livesLost,ENDLESS.losses)
  for(let i=0;i<3;i++){
    const s=game(i),act=driver(s,'skilled')
    while(!s.done){
      const before=s.cursor
      act();step(s)
      for(let k=before;k<s.cursor;k++){
        const p=s.schedule[k]
        assert(s.units.some(u=>s.roads.route(u.cell,p.cell).cost/tuning([1,2,5][i]).speed+LOAD_SECONDS<=(p.deadlineTick-p.spawnTick+2)/HZ))
      }
      if(i===1&&s.tick===STORM.bridge*HZ+1)assert(s.roads.closed.has(STORM.bridgeCell))
      if(i===2)assert.equal(s.offline,-1)
      if(i===1&&s.tick>STORM.bridge*HZ)assert(s.roads.closed.has(STORM.bridgeCell))
      if(i===2&&s.timeline.at(-1)?.tick===s.tick-1){
        const event=s.timeline.at(-1).event
        if(event==='submerged'){
          assert(s.temporary.closed.length>0)
          assert(s.temporary.closed.every(p=>s.roads.closed.has(p)))
          const wire=s.roads.wire
          assert([wire-1,wire+1,wire-128,wire+128].some(p=>s.roads.wet.has(p)))
          assert(s.roads.canClose(wire))
        }
        if(event==='drain')assert.equal(s.temporary.closed.length+s.temporary.wet.length,0)
        assert(Number.isFinite(s.roads.route(...s.roads.hospitals).cost))
      }
    }
    assert(s.saved.tech>=4*s.lost.tech&&s.saved.ward14>=4*s.lost.ward14)
    if(i===2)for(const event of ['wave','drain','cascade','surgeWarning'])assert.equal(s.timeline.filter(e=>e.event===event).length,3)
    assert.equal(s.offline,-1)
    if(i)assert(s.roads.closed.size&&s.roads.wet.size)
    else assert.equal(s.roads.closed.size,0)
    for(const z of ['tech','ward14'])assert.equal(s.spawned[z],s.saved[z]+s.lost[z])
  }
}

for(const [i,[count,low,high,speed]] of [[8,32,32,22.5*1.35],[10,28,28,22.5*1.3],[18,22,22,22.5*1.15]].entries()){
  const s=game(i),rules=tuning([1,2,5][i])
  assert.equal(livesFor([1,2,5][i]),[5,5,4][i])
  assert.equal(rules.speed,speed)
  if(i===1){assert.equal(rules.cooldown,14);assert.equal(rules.warning,4)}
  assert.equal(s.schedule.filter(c=>c.countsTowardScore).length,count)
  for(const c of s.schedule){
    if(!c.countsTowardScore)continue
    const life=(c.deadlineTick-c.spawnTick)/HZ
    assert(life>=low&&life<=high)
  }
  if(i===0){
    assert.deepEqual(s.schedule.slice(1,3).map(c=>[c.zone,c.severity]),[['ward14','STANDARD'],['ward14','STANDARD']])
    assert.equal(s.schedule.length,8)
    const idle=game()
    while(!idle.done){
      step(idle)
      assert(idle.active.length<=2)
      assert.equal(idle.roads.tree,-1);assert.equal(idle.roads.wire,-1)
      for(const c of idle.active)assert.equal(c.deadlineTick-c.spawnTick,32*HZ)
    }
    assert(idle.schedule.some((c,j)=>c.spawnTick>rules.spawns[j]*HZ))
  }
  const act=driver(s,'skilled')
  while(!s.done){act();step(s)}
  const warnings=s.timeline.filter(e=>e.event==='warning')
  assert(warnings.length<=rules.hijackLimit)
  for(const [j,e] of warnings.entries()){
    assert(e.tick>=rules.firstHijack*HZ)
    if(j)assert(e.tick-warnings[j-1].tick>=rules.cooldown*HZ)
  }
  console.log('Shift',s.config.shift,'warning times (s)',warnings.map(e=>e.tick/HZ))
  assert.equal(s.cursor,s.schedule.length)
}

{
 tuning(5).decoy=true
 const s=game(2),vip=s.schedule.find(c=>!c.countsTowardScore)
 assert(vip)
 tuning(5).decoy=false
 assert(game(1).schedule.every(c=>c.countsTowardScore))
 s.config.comparison=true
 while(!s.done)step(s)
 assert(s.timeline.some(e=>e.event==='vip'&&e.id===vip.id&&e.priority===s.grid[vip.cell>>9][(vip.cell%128)>>2]))
 assert.equal(s.livesLost,s.lost.tech+s.lost.ward14)
 assert.equal(s.spawned.tech+s.spawned.ward14,s.cursor-1)
 const a=game(2),act=driver(a,'skilled')
 while(!a.done){act();step(a)}
 assert(a.timeline.some(e=>e.event==='helper'))
 assert.equal(a.roads.helper,-1)
}

import {ROAD,bedsFor} from './config.ts'
{
 const s=game(2),u=s.units[1],p=s.schedule[1]
 s.cursor=s.schedule.length;s.active=[p];p.state='picked'
 u.target=p;u.cargo=[p];u.state='queued';s.beds[1]=Array(bedsFor(5)[1]).fill(ROAD.wait*HZ+2)
 step(s);assert.equal(u.refused,0)
 while(s.tick<=ROAD.wait*HZ)step(s)
 assert.equal(u.state,'toHospital');assert.equal(u.path.at(-1),s.roads.hospitals[0])
 step(s);step(s);assert.equal(s.beds[1].length,0)
}
{
 const s=game(2),u=s.units[1],p=s.schedule[1]
 s.cursor=s.schedule.length;s.active=[p];applyPlayerOrder(s,u.id,p.id)
 const start=u.cell,tree=u.path[1]
 for(const p of [start-1,start+1,start-128,start+128])if(p!==tree)s.roads.closed.add(p)
 s.roads.setTree(tree)
 for(let n=0;n<=ROAD.clear*HZ+1;n++)step(s)
 assert.equal(u.cell,start);assert.equal(s.roads.tree,-1)
 const a=game(2),act=driver(a,'skilled')
 while(a.tick<=ROAD.tree*HZ){act();step(a)}
 assert(a.roads.canClose(a.roads.tree))
}

import {activate} from './sim.ts'
import {POWER,STREAK_COOLDOWN_CUT} from './config.ts'
{
 const s=game(2),u=s.units[1]
 assert(!activate(game(),1,'A1'))
 assert(activate(s,2,u.id));assert(!activate(s,2,u.id))
 const c=s.schedule[1]
 s.patches=[{cell:c.cell,radius:8,start:0}]
 s.ping=c.cell;assert(visible(s,c));s.ping=s.units[0].cell;assert(!visible(s,c))
 assert(activate(s,0,u.id));assert.equal(u.green,POWER.duration[0]*HZ)
 s.streak=2;s.cursor=s.schedule.length;s.active=[c];c.state='picked';u.target=c;u.state='unloading';u.cargo=[c];u.load=1
 step(s);assert.equal(s.ready[0],(POWER.cooldown[0]-STREAK_COOLDOWN_CUT)*HZ)
 assert(s.timeline.some(e=>e.event==='ability'))
}
