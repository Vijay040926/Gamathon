import type {City,Grid} from '../types/api'
import {AI_VISIBILITY_THRESHOLD,choose} from './autopilot.ts'
import {Roads,distance,value,zone,x,y} from './roads.ts'

import {POWER,STREAK_COOLDOWN_CUT,HOSPITAL_BEDS,BED_DRAIN_SECONDS,HAZARD_WIRE_SECONDS,ROAD,VIP,HELP_AT,HELPER_DURATION,livesFor,COMBO,DISPATCH,STORM,TRAINING,ENDLESS,FOG,XRAY_DRAIN_PER_SEC,XRAY_RECHARGE_PER_SEC,XRAY_UNLOCK} from './config.ts'
import {HIJACK,HIJACK_CHECK_SECONDS,HIJACK_MAX_PER_MINUTE,difficulty} from './config.ts'
import {HZ,tuning,LOAD_SECONDS,FEATURES,CAPACITY,UNLOAD_SECONDS,CRITICAL_SHARE,ENDLESS_CRITICAL_FACTOR} from './config.ts'
export {HZ}
export type Config={seconds:number;shift:number;endless?:boolean;tutorial?:boolean;comparison?:boolean}
export type Call={countsTowardScore:boolean;overridden?:boolean;severity:'STANDARD'|'CRITICAL';id:number;cell:number;zone:'tech'|'ward14';spawnTick:number;deadlineTick:number;
 state:'open'|'assigned'|'picked'|'saved'|'lost';manual:boolean}
export type Unit={green:number;tires:number;ordered:number;clearing?:number;refused?:number;warning?:{start:number;offer:Call};immune:number;swerve:number;turnFrom?:number;id:string;cell:number;state:'idle'|'toCall'|'loading'|'toHospital'|'queued'|'unloading';arrival:number;cargo:Call[];second?:Call;target?:Call;
 path:number[];pathIndex:number;load:number;progress:number;px:number;py:number;lastX:number;lastY:number}
export type Sim=ReturnType<typeof createSim>
export function mulberry32(seed:string){
  let a=1779033703
  for(const ch of seed)a=Math.imul(a^ch.charCodeAt(0),3432918353)
  return ()=>{
    a=(a+0x6D2B79F5)|0
    let t=Math.imul(a^a>>>15,1|a)
    t^=t+Math.imul(t^t>>>7,61|t)
    return ((t^t>>>14)>>>0)/4294967296
  }
}
export function createSim(seed:string,config:Config,grid:Grid,city:City){
  const rules=tuning(config.shift)
  const roads=new Roads(city),random=mulberry32(seed)
  const [west,east]=roads.hospitals
  const units:Unit[]=[west,east,west].map((home,i)=>{
    const cell=i===2?roads.cells.find(c=>distance(c,home)===DISPATCH.homeOffset)??home:home
    return {id:'A'+(i+1),cell,green:0,tires:0,ordered:0,immune:0,swerve:-Infinity,cargo:[],arrival:0,state:'idle',path:[cell],pathIndex:0,progress:0,load:0,
      px:x(cell),py:y(cell),lastX:x(cell),lastY:y(cell)}
  })
  const pools=[west,east].map((home,i)=>{
    const all=roads.cells.filter(c=>zone(c)===zone(home)&&distance(c,home)>=DISPATCH.minDistance&&distance(c,home)<DISPATCH.maxDistance&&
      distance(c,STORM.bridgeCell)>DISPATCH.bridgeMargin)
    const eligible=all.filter(c=>(value(grid,c)>=AI_VISIBILITY_THRESHOLD)===(i===0))
    return eligible.length?eligible:all
  })
  const severity=mulberry32(seed+'/severity')
  const schedule:Call[]=[]
  function add(t:number,i:number,life:number){
    const pool=config.endless?pools[i].filter(c=>!roads.closed.has(c)):pools[i]
    let cell=pool[Math.floor(random()*pool.length)]
    for(let tries=0;tries<DISPATCH.attempts;tries++){
      if(!schedule.slice(-DISPATCH.recent).some(c=>distance(c.cell,cell)<DISPATCH.spacing)&&
        (!config.tutorial||schedule.length||roads.route(west,cell).cost<=DISPATCH.trainingRange))break
      cell=pool[Math.floor(random()*pool.length)]
    }
    const elapsed=config.endless?t/ENDLESS.period:t/config.seconds
    const share=FEATURES.hazards?Math.min(ENDLESS.maxCritical,CRITICAL_SHARE+STORM.severityRamp*(elapsed-.5)):CRITICAL_SHARE
    const practice=!config.endless&&config.shift===1&&schedule.length<3
    const critical=FEATURES.multiStop&&!config.tutorial&&!practice&&severity()<share
    if(critical)life=config.endless?life*ENDLESS_CRITICAL_FACTOR:rules.criticalLife
    life=Math.max(life,Math.ceil(roads.route(roads.hospitals[i],cell).cost/tuning(config.shift).speed*HZ)/HZ+LOAD_SECONDS)
    schedule.push({countsTowardScore:true,severity:critical?'CRITICAL':'STANDARD',cell,id:schedule.length,zone:zone(cell),spawnTick:Math.round(t*HZ),
      deadlineTick:Math.round((t+life)*HZ),state:'open',manual:false})
  }
  const limit=config.seconds*HZ
  let next=0
  function extend(){
    const time=next/HZ
    add(time,schedule.length%2,Math.max(ENDLESS.minLife,ENDLESS.life-ENDLESS.lifeRamp*time/ENDLESS.period))
    next+=Math.round(HZ*Math.max(ENDLESS.minGap,ENDLESS.gap-ENDLESS.gapRamp*time/ENDLESS.period))
  }
  if(config.tutorial){
    for(const [t,i,life] of TRAINING.calls)add(t,i,life)
  }else if(config.endless)extend()
  else{
    for(const [i,time] of rules.spawns.entries()){
      // The first two Ward 14 callers can share a ride before hazards begin.
      const district=config.shift===1&&i===2?1:config.shift===1&&i===3?0:i%2
      add(time,district,rules.life)
    }
  }
  const extras=mulberry32(seed+'/neighbours')
  if(FEATURES.decoys&&config.shift!==1&&!config.tutorial&&!config.endless){
    const candidates=pools[0].filter(c=>!schedule.some(p=>p.cell===c)).sort((a,b)=>value(grid,b)-value(grid,a))
    const cell=candidates[0],spawnTick=Math.round((VIP.first+extras()*VIP.jitter)*HZ)
    if(value(grid,cell)>=AI_VISIBILITY_THRESHOLD){
      schedule.push({cell,id:0,spawnTick,deadlineTick:spawnTick+VIP.life*HZ,zone:'tech',manual:false,state:'open',severity:'STANDARD',countsTowardScore:false})
      schedule.sort((a,b)=>a.spawnTick-b.spawnTick).forEach((c,i)=>c.id=i)
    }
  }
  const events=mulberry32(seed+'/weather')
  const timeline:{tick:number;event:string;cell:number;id:number;unit?:string;priority?:number}[]=[]
  return {ready:[0,0,0],ping:-1,pingUntil:0,cut:-Infinity,beds:[[],[]] as number[][],wireUntil:0,extras,helpers:1+Math.floor(extras()*2),helperUntil:0,vipTicks:0,offline:-1,restore:0,spawned:{tech:0,ward14:0},battery:100,locked:false,lens:false,patches:[] as {cell:number;start:number;radius:number}[],
    fog:mulberry32(seed+'/fog'),nextFog:FOG.first[difficulty(config.shift)]*HZ,seed,config,events,roads,grid,city,units,schedule,extend,limit,tick:0,active:[] as Call[],cursor:0,
    saved:{tech:0,ward14:0},lost:{tech:0,ward14:0},points:0,bestStreak:0,aborted:false,livesLost:0,streak:0,overrides:0,suffered:0,countered:0,checks:[] as number[],done:false,timeline}
}
function route(u:Unit,path:number[]){
  u.path=path;u.pathIndex=0;u.progress=0
}
function idle(u:Unit){
  u.warning=undefined;u.cargo=[];u.second=undefined;u.target=undefined;u.state='idle';route(u,[u.cell])
}
export const slots=(c:Call)=>c.severity==='CRITICAL'?CAPACITY:1
export function validChain(u:Unit,calls:Call[]){
  return (u.state==='idle'||u.state==='toCall')&&!u.cargo.length&&calls.length>0&&
    new Set(calls).size===calls.length&&calls.every(c=>c.state==='open')&&
    calls.reduce((n,c)=>n+slots(c),0)<=(FEATURES.multiStop?CAPACITY:1)
}
function assign(s:Sim,u:Unit,c:Call,manual:boolean){
  if(!validChain(u,[c]))return false
  const path=s.roads.route(u.cell,c.cell).path
  if(!path.length)return false
  if(u.second){u.second.state='open';u.second.manual=false;u.second=undefined}
  if(u.target&&!u.target.countsTowardScore)s.timeline.push({event:'cancelVIP',cell:u.cell,tick:s.tick,id:u.target.id})
  if(u.target){u.target.state='open';u.target.manual=false}
  u.ordered=s.tick;u.warning=undefined;route(u,path);u.state='toCall';u.target=c;c.state='assigned';c.manual=manual
  if(manual){s.overrides++;c.overridden=true}
  s.timeline.push({tick:s.tick,unit:u.id,priority:value(s.grid,c.cell),event:manual?'override':!c.countsTowardScore?'vip':'dispatch',cell:c.cell,id:c.id})
  return true
}
export function lock(s:Sim,u:Unit){
  if(!u.warning||s.done||s.tick>u.warning.start+HZ*tuning(s.config.shift).warning)return false
  u.warning=undefined;u.immune=s.tick+HZ*HIJACK.immunity;s.countered++
  s.timeline.push({tick:s.tick,event:'lock',cell:u.cell,id:-1})
  return true
}
function hijacks(s:Sim){
  if(!FEATURES.hijack||s.config.tutorial)return
  const level=difficulty(s.config.shift),rules=tuning(s.config.shift)
  if(!rules.hijacksEnabled||s.tick<rules.firstHijack*HZ)return
  for(const u of s.units){
    const target=u.target
    if(!target?.manual||u.state!=='toCall'||u.cargo.length||value(s.grid,target.cell)>=AI_VISIBILITY_THRESHOLD){
      u.warning=undefined;continue
    }
    const eligible=(c:Call)=>c.state==='open'&&value(s.grid,c.cell)>=Math.max(AI_VISIBILITY_THRESHOLD,value(s.grid,target.cell)+HIJACK.gap)
    if(u.warning){
      const {offer,start}=u.warning
      if(!eligible(offer)){u.warning=undefined;continue}
      const from=u.path[u.pathIndex+1]??u.path[u.pathIndex-1]
      if(s.tick-start>=HZ*rules.warning&&assign(s,u,offer,false)){
        s.suffered++;u.swerve=s.tick;u.turnFrom=from
        s.timeline.push({tick:s.tick,event:'hijacked',cell:u.cell,id:target.id})
      }
      continue
    }
    if(s.tick%(HZ*HIJACK_CHECK_SECONDS)||s.tick<u.immune)continue
    s.checks=s.checks.filter(t=>s.tick-t<60*HZ)
    if(s.checks.length>=HIJACK_MAX_PER_MINUTE[level]||s.tick-(s.checks.at(-1)??-Infinity)<HZ*rules.cooldown)continue
    const offer=s.active.filter(eligible).sort((a,b)=>value(s.grid,b.cell)-value(s.grid,a.cell))[0]
    if(!offer)continue
    s.checks.push(s.tick);u.warning={start:s.tick,offer}
    s.timeline.push({tick:s.tick,event:'warning',cell:u.cell,id:target.id})
  }
}
export function unlocked(s:Sim){return FEATURES.abilities?Math.max(1,Math.min(3,s.config.shift)):0}
export function activate(s:Sim,index:number,id:string){
  const u=s.units.find(a=>a.id===id)
  if(!u||s.done||!Number.isInteger(index)||index<0||index>=unlocked(s)||s.ready[index]>s.tick)return false
  const until=s.tick+POWER.duration[index]*HZ
  if(index===0)u.green=until
  else if(index===1)u.tires=until
  else{s.ping=u.cell;s.pingUntil=until}
  s.ready[index]=s.tick+POWER.cooldown[index]*HZ
  s.timeline.push({event:'ability',id:-1,unit:id,priority:index,cell:u.cell,tick:s.tick})
  return true
}
export function applyPlayerOrder(s:Sim,ambId:string,callId:number,nextId?:number){
  const u=s.units.find(a=>a.id===ambId),c=s.active.find(a=>a.id===callId)
  if(s.done||!u||!c)return false
  if(u.warning&&u.target===c)return lock(s,u)
  const next=s.active.find(a=>a.id===nextId)
  if(nextId!==undefined&&(!next||!validChain(u,[c,next])||!s.roads.route(c.cell,next.cell).path.length))return false
  if(!assign(s,u,c,true))return false
  if(next){u.second=next;next.state='assigned';next.manual=true;next.overridden=true;s.overrides++}
  return true
}
function patients(u:Unit){return u.cargo.filter(c=>c.countsTowardScore).length}
export function reroute(s:Sim,u:Unit){
  if(u.state!=='queued'||u.refused===undefined)return false
  const i=s.roads.hospitals.findIndex((h,i)=>h!==s.offline&&h!==u.cell&&s.beds[i].length+patients(u)<=HOSPITAL_BEDS[i])
  if(i<0)return false
  u.refused=undefined;u.state='toHospital';route(u,s.roads.route(u.cell,s.roads.hospitals[i]).path)
  return true
}
function deliverPath(s:Sim,u:Unit){
  const [a,b]=s.roads.hospitals.map(h=>h===s.offline?{path:[],cost:Infinity}:s.roads.route(u.cell,h))
  route(u,a.cost<=b.cost?a.path:b.path)
}
export function hazard(s:Sim,event:string,closed:number[],wet:number[]){
  s.roads.closed=new Set(s.roads.closed)
  s.roads.wet=new Set(s.roads.wet)
  s.roads.update(closed,wet)
  s.timeline.push({tick:s.tick,event,cell:STORM.bridgeCell,id:-1})
  for(const u of s.units){
    if((u.state==='queued'||u.state==='unloading')&&u.cell===s.offline)u.state='toHospital'
    if(u.state==='toHospital')deliverPath(s,u)
    if(u.state==='toCall')route(u,s.roads.route(u.cell,u.target!.cell).path)
  }
}
function finish(s:Sim,c:Call,saved:boolean){
  c.state=saved?'saved':'lost'
  if(!c.countsTowardScore){s.timeline.push({event:"vipEnd",cell:c.cell,id:c.id,tick:s.tick})}
  else if(saved){s.saved[c.zone]++;s.streak++
    if(FEATURES.livesClock){s.points+=COMBO.base*Math.min(COMBO.max,s.streak);s.bestStreak=Math.max(s.bestStreak,s.streak)}
    if(FEATURES.abilities&&POWER.tiers.includes(s.streak)){
      s.ready=s.ready.map(t=>Math.max(s.tick,t-STREAK_COOLDOWN_CUT*HZ));s.cut=s.tick
    }}
  else{s.lost[c.zone]++;s.livesLost++;s.streak=0}
  const unit=s.units.find(u=>u.target===c||u.cargo.includes(c))
  if(c.countsTowardScore)s.timeline.push({tick:s.tick,event:c.state,cell:saved&&unit?unit.cell:c.cell,id:c.id})
  if(saved)return
  for(const u of s.units)if(u.second===c)u.second=undefined
  if(unit){
    if(unit.second){unit.second.state='open';unit.second.manual=false;unit.second=undefined}
    if(unit.cargo.length){unit.target=unit.cargo[0];unit.state='toHospital';deliverPath(s,unit)}
    else idle(unit)
  }
}
function unload(s:Sim,u:Unit){
  s.timeline.push({tick:s.tick,event:'unload',cell:u.cell,id:-1})
  if(FEATURES.hospitalBeds&&(s.config.tutorial||tuning(s.config.shift).triage))for(let n=patients(u);n>0;n--)s.beds[s.roads.hospitals.indexOf(u.cell)].push(s.tick+BED_DRAIN_SECONDS*HZ)
  for(const patient of u.cargo)finish(s,patient,true)
  idle(u)
}
function admit(s:Sim){
  for(const h of s.roads.hospitals){
    if(s.units.some(u=>u.cell===h&&u.state==='unloading'))continue
    const first=s.units.filter(u=>u.cell===h&&u.state==='queued').sort((a,b)=>a.arrival-b.arrival)[0]
    const i=s.roads.hospitals.indexOf(h)
    if(first&&FEATURES.hospitalBeds&&s.beds[i].length+patients(first)>HOSPITAL_BEDS[i]){
      if(first.refused===undefined){
        first.refused=s.tick;s.timeline.push({event:'refusal',tick:s.tick,id:-1,cell:h})
      }
      if(s.tick-first.refused>=HZ*ROAD.wait)reroute(s,first)
      continue
    }
    if(first){first.refused=undefined;first.state='unloading';first.load=UNLOAD_SECONDS*HZ}
  }
}
function move(s:Sim,u:Unit){
  u.lastX=u.px;u.lastY=u.py
  const c=u.target
  if(!c||u.state==='queued')return
  if(u.state==='unloading'){if(--u.load===0)unload(s,u);return}
  if(u.state==='loading'){
    if(--u.load===0){
      c.state='picked';u.cargo.push(c)
      if(u.second){
        u.target=u.second;u.second=undefined;u.state='toCall'
        route(u,s.roads.route(u.cell,u.target.cell).path)
      }else{u.state='toHospital';deliverPath(s,u)}
    }
    return
  }
  if(!u.path.length)return
  const blend=Math.min(1,(s.tick-u.swerve+1)/(HZ*HIJACK.blend))
  u.progress+=tuning(s.config.shift).speed/HZ*blend*(u.green>s.tick?POWER.speed:1)
  while(u.pathIndex+1<u.path.length){
    const next=u.path[u.pathIndex+1],cost=u.tires>s.tick?(next===s.roads.wire?ROAD.wireCost:1):s.roads.weight(next)
    if(next===s.roads.tree){
      u.progress=0;u.clearing??=s.tick
      if(s.tick-u.clearing>=ROAD.clear*HZ){
        s.roads.tree=-1;u.clearing=undefined;hazard(s,'cleared',[],[])
      }
      return
    }
    u.clearing=undefined
    if(u.progress<cost){
      u.px=x(u.cell)+(x(next)-x(u.cell))*u.progress/cost
      u.py=y(u.cell)+(y(next)-y(u.cell))*u.progress/cost
      return
    }
    u.progress-=cost;u.cell=next;u.pathIndex++
  }
  u.px=x(u.cell);u.py=y(u.cell)
  if(u.state==='toHospital'){
    if(FEATURES.hospitalContention&&(s.config.tutorial||tuning(s.config.shift).triage)){u.state='queued';u.refused=undefined;u.arrival=s.tick}
    else unload(s,u)
  }
  else if(!u.warning){u.state='loading';u.load=HZ*LOAD_SECONDS}
}
export function waiting(s:Sim){
  return s.config.tutorial&&s.tick===5*HZ+1&&s.overrides===0
}
function crisis(s:Sim){
  const t=s.tick,mode=s.config
  if(mode.tutorial||!FEATURES.hazards)return
  const second=t/HZ,level=difficulty(mode.shift)
  const clock=mode.endless?second%ENDLESS.period:second
  const bridge=second===STORM.bridge&&(mode.endless||mode.shift===2)
  const surge=clock===STORM.surge&&(mode.endless||mode.shift===3)
  if(s.offline!==-1&&s.restore===t){
    s.offline=-1;hazard(s,'restored',[],[])
  }
  if(surge){
    s.offline=s.roads.hospitals[1];s.restore=t+HZ*STORM.outage
  }
  const spread=t>0&&second%STORM.interval===0
  if(!spread&&!bridge&&!surge)return
  const limit=mode.endless?Math.min(ENDLESS.maxWater,STORM.water+ENDLESS.waterRamp*second/ENDLESS.period):
    STORM.water+(STORM.levels[level]-STORM.water)*second/mode.seconds
  const wet=s.roads.cells.filter(c=>s.city.elevation[y(c)][x(c)]<limit)
  const closed=bridge?[STORM.bridgeCell-1,STORM.bridgeCell]:[]
  // Only close previously submerged roads. Keep both hospitals and all call sites accessible.
  if(spread&&!bridge){
    s.roads.closed=new Set(s.roads.closed)
    for(const c of s.roads.wet){
      if(c===s.roads.tree||c===s.roads.wire||s.roads.closed.has(c)||s.roads.hospitals.includes(c)||s.schedule.some(p=>p.cell===c)||
        distance(c,STORM.bridgeCell)<=DISPATCH.bridgeMargin||!s.roads.canClose(c))continue
      s.roads.closed.add(c);closed.push(c)
      if(closed.length>=STORM.closures)break
    }
  }
  hazard(s,bridge?'bridge':surge?'surge':'flood',closed,wet)
}
export function reveal(s:Sim,held:boolean){
  s.lens=held&&!s.locked
}
export function visible(s:Sim,c:Call,pointer?:{x:number;y:number}){
  if(!FEATURES.blackout||tuning(s.config.shift).fogOpacity<1||s.lens||c.zone==='tech')return true
  if(s.pingUntil>s.tick&&Math.hypot(x(c.cell)-x(s.ping),y(c.cell)-y(s.ping))<=POWER.radius)return true
  if(pointer&&Math.hypot(pointer.x-x(c.cell)-.5,pointer.y-y(c.cell)-.5)<=FOG.spot)return true
  return !s.patches.some(p=>Math.hypot(x(p.cell)-x(c.cell),y(p.cell)-y(c.cell))<=p.radius)
}
function signals(s:Sim){
  if(FEATURES.xrayBattery){
    s.battery=Math.max(0,Math.min(100,s.battery+(s.lens?-XRAY_DRAIN_PER_SEC:XRAY_RECHARGE_PER_SEC)/HZ))
    if(s.battery<1e-8&&!s.locked){
      s.lens=false;s.locked=true;s.battery=0
      s.timeline.push({tick:s.tick,event:'empty',cell:0,id:-1})
    }else if(s.battery>=XRAY_UNLOCK)s.locked=false
  }
  if(!FEATURES.blackout||s.config.tutorial)return
  const level=difficulty(s.config.shift)
  if(s.tick>=s.nextFog){
    const near=s.schedule.slice(Math.max(0,s.cursor-1)).find(c=>c.zone==='ward14'&&c.spawnTick>=s.tick-HZ)
    if(near){
      const offset=()=>Math.round((s.fog()*2-1)*FOG.jitter)
      const cell=Math.max(0,Math.min(127,y(near.cell)+offset()))*128+Math.max(0,Math.min(127,x(near.cell)+offset()))
      s.patches.push({cell,start:s.tick,radius:0})
      s.timeline.push({tick:s.tick,event:'blackout',cell,id:-1})
      s.nextFog=s.tick+HZ*FOG.interval[level]
    }
  }
  s.patches=s.patches.filter(p=>s.tick-p.start<FOG.duration[level]*HZ)
  for(const p of s.patches){
    const age=(s.tick-p.start)/HZ
    p.radius=FOG.radius[level]*Math.min(1,age/FOG.fade,(FOG.duration[level]-age)/FOG.fade)
  }
}
export function step(s:Sim){
  if(s.done)return
  signals(s)
  crisis(s)
  for(const beds of s.beds)while(beds.length&&beds[0]<=s.tick)beds.shift()
  if(FEATURES.roadHazards&&tuning(s.config.shift).streetHazardsEnabled&&!s.config.tutorial){
    const r=s.roads,t=s.tick/HZ%ROAD.cycle
    if(r.wire>=0&&s.tick>=s.wireUntil){r.wire=-1;hazard(s,'burnout',[],[])}
    if((s.config.endless||s.tick<ROAD.cycle*HZ)&&((t===ROAD.tree&&r.tree<0)||t===ROAD.wire)){
      const safe=(c:number)=>!r.closed.has(c)&&!r.hospitals.includes(c)&&!s.schedule.some(p=>p.cell===c)&&
        !s.units.some(u=>u.cell===c)&&distance(c,STORM.bridgeCell)>DISPATCH.bridgeMargin&&r.canClose(c)
      const pool=s.units.flatMap(u=>u.path.slice(u.pathIndex+1)).filter(safe)
      const choices=pool.length?pool:r.cells.slice(Math.floor(s.extras()*r.cells.length)).filter(c=>c!==r.tree&&c!==r.wire).slice(0,30).filter(safe)
      const cell=choices[Math.floor(s.extras()*choices.length)]
      if(cell!==undefined){
        if(t===ROAD.tree)r.tree=cell
        else{r.wire=cell;s.wireUntil=s.tick+HAZARD_WIRE_SECONDS*HZ}
        hazard(s,t===ROAD.tree?'tree':'wire',[],[])
      }
    }
  }
  if(FEATURES.helperEvents&&!s.config.tutorial){
    if(s.tick===s.helperUntil&&s.roads.helper>=0){s.roads.helper=-1;hazard(s,'alleyClosed',[],[])}
    if(HELP_AT.slice(0,s.helpers).includes(s.tick/HZ)){
      const alleys=[...s.roads.wet].filter(c=>zone(c)==='ward14'&&!s.roads.closed.has(c)&&!s.schedule.some(p=>p.cell===c))
      if(alleys.length){
        s.roads.helper=alleys[Math.floor(s.extras()*alleys.length)]
        s.helperUntil=s.tick+HELPER_DURATION*HZ;hazard(s,'helper',[],[])
      }
    }
  }
  if(s.config.endless&&s.cursor===s.schedule.length)s.extend()
  while(s.schedule[s.cursor]?.spawnTick<=s.tick){
    if(!s.config.tutorial&&s.active.length>=tuning(s.config.shift).maxActive)break
    const call=s.schedule[s.cursor++]
    // Preserve the full response window when both dispatch slots were busy.
    call.deadlineTick+=s.tick-call.spawnTick
    call.spawnTick=s.tick
    if(call.countsTowardScore)s.spawned[call.zone]++
    s.active.push(call)
  }
  for(const c of s.active){
    if(c.state!=='picked'&&s.tick>=c.deadlineTick)finish(s,c,false)
    if(!s.config.tutorial&&!s.config.comparison&&s.livesLost>=(livesFor(s.config.shift))){
      s.aborted=true;s.done=true;s.tick++;return
    }
  }
  hijacks(s)
  for(const u of s.units){
    if(u.state==='idle'){
      const c=choose(s,u)
      if(c)assign(s,u,c,false)
    }
    if(u.target&&!u.target.countsTowardScore)s.vipTicks++
    move(s,u)
  }
  if(FEATURES.hospitalContention)admit(s)
  s.tick++
  s.active=s.active.filter(c=>c.state!=='saved'&&c.state!=='lost')
  if(s.config.endless?s.livesLost>=ENDLESS.losses:s.tick>=s.limit){
    if(!s.config.endless)for(const c of s.active)finish(s,c,false)
    s.done=true
  }
}
// Paths are immutable after A*. Frames share their path arrays, never mutable unit state.
export function snapshot(s:Sim){
  return {ping:s.ping,pingUntil:s.pingUntil,beds:s.beds.map(b=>b.slice()),tree:s.roads.tree,wire:s.roads.wire,helper:s.roads.helper,tick:s.tick,patches:s.patches.map(p=>({...p})),lens:s.lens,grid:s.grid,units:s.units.map(u=>({...u,target:undefined,cargo:[...u.cargo],second:u.second&&{...u.second}})),active:s.active.map(c=>({...c})),
    offline:s.offline,closed:s.roads.closed,wet:s.roads.wet}
}
export type Frame=ReturnType<typeof snapshot>
export function runHeadless(seed:string,config:Config,grid:Grid,city:City,options:{autopilotOnly:true;grids?:Map<number,Grid>;record?:boolean;until?:number}){
  // Compare the same time window even if the AI would lose its own lives earlier.
  const s=createSim(seed,{...config,comparison:true},grid,city)
  const frames:Frame[]=[]
  while(options.autopilotOnly&&!s.done&&s.tick<(options.until??s.limit)){
    if(options.record)frames.push(snapshot(s))
    s.grid=options.grids?.get(s.tick)??s.grid
    step(s)
  }
  if(options.record)frames.push(snapshot(s))
  return {vipTicks:s.vipTicks,saved:s.saved,lost:s.lost,timeline:s.timeline,frames}
}
