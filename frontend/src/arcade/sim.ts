import type {City,Grid} from '../types/api'
import {AI_VISIBILITY_THRESHOLD,choose} from './autopilot.ts'
import {Roads,distance,value,zone,x,y} from './roads.ts'

import {scenarios} from './scenarios.ts'
import {ROGUE,TUNNEL,BARRIERS,STREET_CAP,tactics,EVENTS,bedsFor,POWER,STREAK_COOLDOWN_CUT,BED_DRAIN_SECONDS,HAZARD_WIRE_SECONDS,ROAD,VIP,HELP_AT,HELPER_DURATION,livesFor,COMBO,DISPATCH,STORM,TRAINING,ENDLESS,FOG,XRAY_DRAIN_PER_SEC,XRAY_RECHARGE_PER_SEC,XRAY_UNLOCK} from './config.ts'
import {HIJACK,HIJACK_CHECK_SECONDS,HIJACK_MAX_PER_MINUTE,difficulty} from './config.ts'
import {HZ,tuning,LOAD_SECONDS,FEATURES,CAPACITY,UNLOAD_SECONDS,CRITICAL_SHARE,ENDLESS_CRITICAL_FACTOR} from './config.ts'
export {HZ}
export type Config={seconds:number;shift:number;endless?:boolean;tutorial?:boolean;comparison?:boolean}
export type Call={countsTowardScore:boolean;overridden?:boolean;severity:'STANDARD'|'CRITICAL';id:number;cell:number;zone:'tech'|'ward14';spawnTick:number;deadlineTick:number;
 state:'open'|'assigned'|'picked'|'saved'|'lost';manual:boolean}
export type Unit={green:number;tires:number;ordered:number;clearing?:number;refused?:number;warning?:{start:number;offer:Call;seconds:number};immune:number;swerve:number;turnFrom?:number;id:string;cell:number;state:'idle'|'toCall'|'loading'|'toHospital'|'queued'|'unloading';arrival:number;cargo:Call[];second?:Call;target?:Call;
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
  const rules=tuning(config.shift),plan=tactics(config.shift)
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
    const pool=config.endless?pools[i].filter(c=>!roads.closed.has(c)&&c!==roads.tree&&c!==roads.wire&&!roads.wet.has(c)):pools[i]
    let cell=pool[Math.floor(random()*pool.length)]
    for(let tries=0;tries<DISPATCH.attempts;tries++){
      if(!schedule.slice(-DISPATCH.recent).some(c=>distance(c.cell,cell)<DISPATCH.spacing)&&
        (!config.tutorial||schedule.length||roads.route(west,cell).cost<=DISPATCH.trainingRange))break
      cell=pool[Math.floor(random()*pool.length)]
    }
    const elapsed=config.endless?t/ENDLESS.period:t/config.seconds
    const share=FEATURES.hazards?Math.min(ENDLESS.maxCritical,CRITICAL_SHARE+(plan?.enabled?plan.extraCritical:0)+STORM.severityRamp*(elapsed-.5)):CRITICAL_SHARE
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
  const windows=scenarios[config.shift-1]?.events??[]
  const tunnel=windows.find(e=>e.type==='tunnel')
  if(tunnel){
    const near=TUNNEL.rows[0]*128+TUNNEL.x
    const pair=schedule.filter(c=>c.zone==='tech').sort((a,b)=>Math.abs(a.spawnTick-tunnel.tick)-Math.abs(b.spawnTick-tunnel.tick)).slice(0,2)
    const sites=roads.cells.filter(p=>x(p)<64&&Math.abs(x(p)-TUNNEL.x)>2&&
      !roads.hospitals.includes(p)&&!schedule.some(c=>c.cell===p)).sort((a,b)=>distance(a,near)-distance(b,near))
    pair.forEach((c,i)=>{
      c.cell=sites.find(p=>i?x(p)>TUNNEL.x:x(p)<TUNNEL.x)!
      c.spawnTick=tunnel.tick;c.deadlineTick=c.spawnTick+rules.criticalLife*HZ;c.severity='CRITICAL'
    })
  }
  const extras=mulberry32(seed+'/neighbours')
  if(FEATURES.decoys&&rules.decoy&&!config.tutorial&&!config.endless){
    if(plan?.enabled&&plan.cluster){
      const pair=schedule.filter(c=>c.zone==='ward14').sort((a,b)=>Math.abs(a.spawnTick-EVENTS.cluster*HZ)-Math.abs(b.spawnTick-EVENTS.cluster*HZ)).slice(0,2)
      pair.forEach((p,i)=>{
        p.severity='CRITICAL';p.spawnTick=(EVENTS.cluster+i*EVENTS.spacing)*HZ
        p.deadlineTick=p.spawnTick+Math.max(rules.criticalLife*HZ,p.deadlineTick-Math.round(rules.spawns[p.id]*HZ))
      })
    }
    const candidates=pools[0].filter(c=>!schedule.some(p=>p.cell===c)).sort((a,b)=>value(grid,b)-value(grid,a))
    const raids=windows.filter(e=>e.type==='takeover')
    const spawnTick=plan?.enabled&&plan.cluster?EVENTS.cluster*HZ:Math.round((VIP.first+extras()*VIP.jitter)*HZ)
    const requests=raids.length?raids.flatMap(e=>[e.tick,e.tick+ROGUE.stagger*HZ]):[spawnTick]
    for(const [i,start] of requests.entries()){
      const cell=candidates[i]
      if(cell===undefined||value(grid,cell)<AI_VISIBILITY_THRESHOLD)continue
      const spawnTick=start
      schedule.push({cell,id:0,spawnTick,deadlineTick:spawnTick+VIP.life*HZ,zone:'tech',manual:false,state:'open',severity:'STANDARD',countsTowardScore:false})
    }
    schedule.sort((a,b)=>a.spawnTick-b.spawnTick).forEach((c,i)=>c.id=i)
  }
  const events=mulberry32(seed+'/weather')
  const timeline:{tick:number;event:string;cell:number;id:number;unit?:string;priority?:number}[]=[]
  const weatherRandom=mulberry32(seed+'/surges')
  const waves=plan?.enabled&&plan.surges?(config.endless?EVENTS.endlessWaves:windows.filter(e=>e.type==='wave').map(e=>e.tick/HZ)).map(t=>t+Math.floor(weatherRandom()*EVENTS.jitter)):undefined
  return {districts:config.shift>1?{windows,alerts:prepareAlerts(windows,waves,roads.hospitals,config),debris:[] as number[],sector:[] as number[],reopens:0}:undefined,waves,temporary: waves?{wet:[] as number[],closed:[] as number[]}:undefined,ready:[0,0,0],ping:-1,pingUntil:0,cut:-Infinity,beds:[[],[]] as number[][],wireUntil:0,extras,helpers:1+Math.floor(extras()*2),helperUntil:0,vipTicks:0,offline:-1,restore:0,spawned:{tech:0,ward14:0},battery:100,locked:false,lens:false,patches:[] as {cell:number;start:number;radius:number}[],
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
export const warningDuration:(s:Sim,start:number)=>number=(s,start)=>s.config.shift===6&&s.timeline.some(e=>e.event==='warning'&&e.tick<start)?ROGUE.later:tuning(s.config.shift).warning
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
      if(s.tick-start>=HZ*u.warning.seconds&&assign(s,u,offer,false)){
        s.suffered++;u.swerve=s.tick;u.turnFrom=from
        s.timeline.push({tick:s.tick,event:'hijacked',cell:u.cell,id:target.id})
      }
      continue
    }
    if(s.tick%(HZ*HIJACK_CHECK_SECONDS)||s.tick<u.immune)continue
    if(Number.isFinite(rules.hijackLimit)&&s.checks.length>=rules.hijackLimit)continue
    if(!Number.isFinite(rules.hijackLimit))s.checks=s.checks.filter(t=>s.tick-t<60*HZ)
    const rogue=s.config.shift===6
    const raid=rogue&&s.districts?.windows.find(e=>e.type==='takeover'&&s.tick>=e.tick&&s.tick<e.tick+e.duration)
    const previous=s.checks.at(-1)??-Infinity
    const pair=raid&&previous>=raid.tick
    if(s.checks.length>=(rogue?ROGUE.cap:HIJACK_MAX_PER_MINUTE[level]))continue
    if(s.tick-previous<HZ*(pair?ROGUE.stagger:rules.cooldown))continue
    if(pair&&s.timeline.some(e=>e.event==='warning'&&e.unit===u.id&&e.tick>=raid.tick))continue
    const offer=s.active.filter(c=>eligible(c)&&!s.units.some(a=>a.warning?.offer===c))
      .sort((a,b)=>Number(rogue)*(Number(a.countsTowardScore)-Number(b.countsTowardScore))||value(s.grid,b.cell)-value(s.grid,a.cell))[0]
    if(!offer)continue
    s.checks.push(s.tick);u.warning={start:s.tick,offer,seconds:warningDuration(s,s.tick)}
    s.timeline.push({tick:s.tick,event:'warning',unit:u.id,cell:u.cell,id:target.id})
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
  const i=s.roads.hospitals.findIndex((h,i)=>h!==s.offline&&h!==u.cell&&s.beds[i].length+patients(u)<=bedsFor(s.config.shift)[i])
  if(i<0)return false
  const trip=s.roads.route(u.cell,s.roads.hospitals[i])
  if(!trip.path.length)return false
  u.refused=undefined;u.state='toHospital';route(u,trip.path)
  return true
}
function deliverPath(s:Sim,u:Unit){
  const [a,b]=s.roads.hospitals.map(h=>h===s.offline?{path:[],cost:Infinity}:s.roads.route(u.cell,h))
  route(u,a.cost<=b.cost?a.path:b.path)
}
function recover(s:Sim,u:Unit){
  if(u.state==='toCall'&&u.target){
    const trip=s.roads.route(u.cell,u.target.cell)
    if(trip.path.length){route(u,trip.path);return}
    for(const c of [u.target,u.second])if(c){c.state='open';c.manual=false}
    u.warning=undefined;u.second=undefined
    if(!u.cargo.length){idle(u);return}
    u.target=u.cargo[0];u.state='toHospital'
  }
  if(u.state==='toHospital')deliverPath(s,u)
}
export function hazard(s:Sim,event:string,closed:number[],wet:number[]){
  s.roads.closed=s.roads.closed.copy()
  s.roads.wet=new Set(s.roads.wet)
  s.roads.update(closed,wet)
  s.timeline.push({tick:s.tick,event,cell:STORM.bridgeCell,id:-1})
  for(const u of s.units){
    if((u.state==='queued'||u.state==='unloading')&&u.cell===s.offline)u.state='toHospital'
    if(s.roads.closed.has(u.cell)){
      const free=s.roads.cells.filter(p=>!s.roads.closed.has(p))
      u.cell=free.reduce((a,b)=>distance(u.cell,b)<distance(u.cell,a)?b:a)
      u.lastX=u.px=x(u.cell);u.lastY=u.py=y(u.cell)
      if(u.state==='idle')route(u,[u.cell])
    }
    recover(s,u)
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
  if(FEATURES.hospitalBeds&&(s.config.tutorial||tuning(s.config.shift).triage))for(let n=patients(u);n>0;n--)s.beds[s.roads.hospitals.indexOf(u.cell)].push(s.tick+(tactics(s.config.shift)?.enabled?tactics(s.config.shift)!.drain:BED_DRAIN_SECONDS)*HZ)
  for(const patient of u.cargo)finish(s,patient,true)
  idle(u)
}
function admit(s:Sim){
  for(const h of s.roads.hospitals){
    if(s.units.some(u=>u.cell===h&&u.state==='unloading'))continue
    const first=s.units.filter(u=>u.cell===h&&u.state==='queued').sort((a,b)=>a.arrival-b.arrival)[0]
    const i=s.roads.hospitals.indexOf(h)
    if(first&&FEATURES.hospitalBeds&&s.beds[i].length+patients(first)>bedsFor(s.config.shift)[i]){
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
        recover(s,u)
      }else{u.state='toHospital';deliverPath(s,u)}
    }
    return
  }
  if(!u.path.length)return
  const blend=Math.min(1,(s.tick-u.swerve+1)/(HZ*HIJACK.blend))
  u.progress+=tuning(s.config.shift).speed/HZ*blend*(u.green>s.tick?POWER.speed:1)
  while(u.pathIndex+1<u.path.length){
    const next=u.path[u.pathIndex+1],cost=u.tires>s.tick?(next===s.roads.wire?ROAD.wireCost:1):s.roads.weight(next)
    if(s.roads.closed.has(next)){recover(s,u);return}
    u.clearing=undefined
    if(u.progress<cost){
      u.px=x(u.cell)+(x(next)-x(u.cell))*u.progress/cost
      u.py=y(u.cell)+(y(next)-y(u.cell))*u.progress/cost
      return
    }
    u.progress-=cost;u.cell=next;u.pathIndex++
  }
  u.px=x(u.cell);u.py=y(u.cell)
  if(s.roads.tree>=0&&distance(u.cell,s.roads.tree)===1&&
    (u.state==='toHospital'?!s.roads.hospitals.includes(u.cell):u.cell!==c.cell)){
    u.progress=0;u.clearing??=s.tick
    if(s.tick-u.clearing>=ROAD.clear*HZ){
      s.roads.setTree(-1);u.clearing=undefined;hazard(s,'cleared',[],[])
    }
    return
  }
  if(u.state==='toHospital'){
    if(FEATURES.hospitalContention&&(s.config.tutorial||tuning(s.config.shift).triage)){u.state='queued';u.refused=undefined;u.arrival=s.tick}
    else unload(s,u)
  }
  else if(!u.warning){u.state='loading';u.load=HZ*LOAD_SECONDS}
}
export function waiting(s:Sim){
  return s.config.tutorial&&s.tick===5*HZ+1&&s.overrides===0
}
function regionCenter(index:number){
  const region=BARRIERS.regions[index],size=BARRIERS.width
  return (Math.floor(region/4)*size+size/2)*128+(region%4)*size+size/2
}
// Close the road entrances around a district, preserving a connected emergency corridor.
function barriers(s:Sim){
  const r=s.roads
  if(!s.districts)return
  if(s.districts.reopens===s.tick&&s.tick>0){
    r.closed=r.closed.copy()
    for(const cell of s.districts.sector)r.closed.delete(cell)
    s.districts.sector=[];s.districts.reopens=0;hazard(s,'sectorOpen',[],[])
  }
  const e=(s.districts?.windows??[]).find(e=>e.type==='sector'&&e.tick===s.tick)
  if(!e||s.districts.reopens)return
  // Earlier replay frames retain the pre-closure array.
  s.districts.sector=[]
  const center=regionCenter((s.districts?.windows??[]).filter(w=>w.type==='sector'&&w.tick<s.tick).length)
  r.closed=r.closed.copy()
  for(const p of r.cells){
    if(s.districts.sector.length>=BARRIERS.gates||r.closed.size>=BARRIERS.closedCap)break
    if(Math.max(Math.abs(x(p)-x(center)),Math.abs(y(p)-y(center)))!==BARRIERS.width/2)continue
    if(r.closed.has(p)||r.hospitals.includes(p)||p===r.tree||p===r.wire||s.units.some(u=>u.cell===p)||
      s.schedule.some(c=>c.cell===p)||!r.canClose(p))continue
    r.closed.add(p);s.districts.sector.push(p)
  }
  s.districts.reopens=s.tick+e.duration
  hazard(s,'sectorClosed',[],[])
}
// Prepare once so concurrent events keep their own five-second warning and sound.
function prepareAlerts(windows:typeof scenarios[number]['events'],waves:number[]|undefined,hospitals:number[],config:Config){
  const alerts:{at:number;text:string;cell:number;lead:number}[]=[]
  let gate=0,er=0,tunnel=0
  function add(at:number,text:string,cell=STORM.bridgeCell,lead=EVENTS.lead){
    alerts.push({at,text,cell,lead})
  }
  for(const e of windows){
    const at=e.tick/HZ,lead=e.telegraph/HZ
    if(e.type==='sector')add(at,'Sector gates closing',regionCenter(gate++),lead)
    if(e.type==='outage'){
      const i=er++%2
      add(at,i?'Clinic outage':'Tech ER outage',hospitals[i],lead)
    }
    if(e.type==='pair')add(at,'Critical pair',hospitals[1],lead)
    if(e.type==='bridge'){
      add(at,'Bridge closing',STORM.bridgeCell,lead)
      add(at+e.duration/HZ,'Bridge reopening')
    }
    if(e.type==='tunnel'){
      add(at,tunnel?'Secondary collapse':'Tunnel collapse',TUNNEL.rows[tunnel]*128+TUNNEL.x,lead)
      tunnel++
    }
    if(e.type==='takeover')add(at,'Double takeover',hospitals[1],lead)
  }
  for(const at of waves??[])add(at,'Flood surge')
  if(config.endless)add(STORM.surge,'Tech ER outage',hospitals[0])
  if(tuning(config.shift).streetHazardsEnabled){
    add(ROAD.tree,'Falling trees')
    add(ROAD.wire,'Power line risk')
  }
  for(let at=STORM.interval;at<(config.endless?ENDLESS.period:config.seconds);at+=STORM.interval)add(at,'Water rising')
  return alerts.sort((a,b)=>a.at-b.at)
}
export function warningLabel(s:Sim){
  const time=s.tick/HZ%(s.config.endless?ENDLESS.period:Infinity)
  let text=''
  for(const e of s.districts?.alerts??[]){
    if(time>=e.at-e.lead&&time<e.at)text+=(text?' / ':'')+e.text+' '+Math.ceil(e.at-time)+'s'
  }
  return text
}
function floodWave(s:Sim,clock:number){
  const r=s.roads,record=s.temporary
  if(!record||!s.waves)return
  for(const at of s.waves){
    const age=clock-at
    if(age===-EVENTS.lead)s.timeline.push({tick:s.tick,event:'surgeWarning',cell:STORM.bridgeCell,id:-1})
    if(age===0){
      const water=Math.min(EVENTS.cap,STORM.water+EVENTS.rise+(s.config.endless?ENDLESS.waterRamp*Math.floor(s.tick/HZ/ENDLESS.period):0))
      record.wet=r.cells.filter(p=>!r.wet.has(p)&&!r.hospitals.includes(p)&&!s.schedule.some(c=>c.cell===p)&&(x(p)>=64||distance(p,STORM.bridgeCell)<DISPATCH.homeOffset)&&s.city.elevation[y(p)][x(p)]<water)
      hazard(s,'wave',[],record.wet)
    }else if(age===EVENTS.soak){
      r.closed=r.closed.copy()
      for(const p of record.wet){
        if(r.closed.size>=STREET_CAP)break
        if(r.closed.has(p)||r.hospitals.includes(p)||s.units.some(u=>u.cell===p)||s.schedule.some(c=>c.cell===p)||p===r.tree||p===r.wire||!r.canClose(p))continue
        r.closed.add(p);record.closed.push(p)
        if(record.closed.length>=EVENTS.closures)break
      }
      if(tactics(s.config.shift)?.cascade){
        const candidates=r.cells.filter(p=>!r.closed.has(p)&&!r.hospitals.includes(p)&&!s.schedule.some(c=>c.cell===p)&&p!==r.tree&&p!==r.wire&&
          (r.wet.has(p+1)||r.wet.has(p-1)||r.wet.has(p+128)||r.wet.has(p-128)))
        const start=Math.floor(s.extras()*candidates.length)
        for(let j=0;j<candidates.length;j++){
          const p=candidates[(start+j)%candidates.length]
          if(!r.canClose(p))continue
          r.wire=p;s.wireUntil=s.tick+HZ*HAZARD_WIRE_SECONDS
          s.timeline.push({event:'cascade',tick:s.tick,id:-1,cell:p});break
        }
      }
      hazard(s,'submerged',[],[])
    }else if(age===EVENTS.drain){
      r.closed=r.closed.copy();r.wet=new Set(r.wet)
      for(const p of record.closed)r.closed.delete(p)
      for(const p of record.wet)r.wet.delete(p)
      record.closed=[];record.wet=[]
      hazard(s,'drain',[],[])
    }
  }
}
function collapse(s:Sim,index:number){
  const r=s.roads,d=s.districts
  if(!d)return
  const row=TUNNEL.rows[index]
  const corridor=r.cells.filter(p=>Math.abs(x(p)-TUNNEL.x)<=2&&Math.abs(y(p)-row)<=TUNNEL.span)
    .sort((a,b)=>Math.abs(y(a)-row)-Math.abs(y(b)-row))
  const fall:number[]=[]
  r.closed=r.closed.copy()
  for(const p of corridor){
    if(fall.length>=TUNNEL.closings||r.closed.size>=STREET_CAP)break
    if(r.closed.has(p)||r.hospitals.includes(p)||p===r.wire||s.schedule.some(c=>c.cell===p)||
       s.units.some(u=>u.cell===p)||!r.canClose(p))continue
    r.closed.add(p);fall.push(p)
  }
  d.debris=d.debris.concat(fall)
  hazard(s,'collapse',fall,[])
}
function crisis(s:Sim){
  const t=s.tick,mode=s.config
  if(mode.tutorial||!FEATURES.hazards)return
  const second=t/HZ,level=difficulty(mode.shift)
  const clock=mode.endless?second%ENDLESS.period:second
  if((s.districts?.windows??[]).some(e=>e.type==='sector'))barriers(s)
  for(const alert of s.districts?.alerts??[])if(alert.at-clock===alert.lead&&alert.text!=='Flood surge')s.timeline.push({tick:t,event:'alert',cell:alert.cell,id:-1})
  if(mode.shift===4){
    const i=s.districts!.windows.findIndex(e=>e.type==='tunnel'&&e.tick===t)
    if(i>=0)collapse(s,i)
  }
  floodWave(s,clock)
  if(tactics(mode.shift)?.enabled&&mode.shift===2&&second===EVENTS.reopen){
    s.roads.closed=s.roads.closed.copy()
    s.roads.closed.delete(STORM.bridgeCell);s.roads.closed.delete(STORM.bridgeCell-1)
    hazard(s,'reopen',[],[])
  }
  const bridge=second===STORM.bridge&&mode.shift===2
  const outage=(s.districts?.windows??[]).find(e=>e.type==='outage'&&e.tick===t)
  const surge=!!outage||(mode.endless&&clock===STORM.surge)
  if(s.offline!==-1&&s.restore===t){
    s.offline=-1;hazard(s,'restored',[],[])
  }
  if(surge){
    s.offline=s.roads.hospitals[outage?(s.districts?.windows??[]).filter(e=>e.type==='outage'&&e.tick<t).length%2:0];s.restore=t+(outage?.duration??HZ*STORM.outage)
  }
  const spread=t>0&&second%STORM.interval===0
  if(!spread&&!bridge&&!surge)return
  const limit=mode.endless?Math.min(ENDLESS.maxWater,STORM.water+ENDLESS.waterRamp*second/ENDLESS.period):
    STORM.water+(STORM.levels[level]-STORM.water)*second/mode.seconds
  const wet=s.roads.cells.filter(c=>(mode.shift<=1||(!s.schedule.some(p=>p.cell===c)&&!s.roads.hospitals.includes(c)))&&s.city.elevation[y(c)][x(c)]<limit)
  const closed:number[]=[]
  if(bridge){
    const r=s.roads
    r.closed=r.closed.copy()
    for(const p of [STORM.bridgeCell,STORM.bridgeCell-1]){
      if(!r.canClose(p)||r.hospitals.includes(p)||s.schedule.some(c=>c.cell===p))continue
      r.closed.add(p);closed.push(p)
    }
  }
  // Only close previously submerged roads. Keep both hospitals and all call sites accessible.
  if(spread&&!bridge){
    s.roads.closed=s.roads.closed.copy()
    for(const c of s.roads.wet){
      if((mode.shift>1&&(s.roads.closed.size>=STREET_CAP||s.units.some(u=>u.cell===c)))||c===s.roads.tree||c===s.roads.wire||s.roads.closed.has(c)||s.roads.hospitals.includes(c)||s.schedule.some(p=>p.cell===c)||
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
    p.radius=FOG.radius[level]*(tactics(s.config.shift)?.enabled&&tactics(s.config.shift)?.cluster&&p.start>=HZ*(FOG.first[level]+FOG.interval[level])?EVENTS.extraFog:1)*Math.min(1,age/FOG.fade,(FOG.duration[level]-age)/FOG.fade)
  }
}
export function assertOpen(s:Sim){
  for(const u of s.units)if(s.roads.closed.has(u.cell))throw Error('Closed cell '+u.cell+' / '+u.id+' tick '+s.tick)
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
        if(t===ROAD.tree)r.setTree(cell)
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
    if(tactics(s.config.shift)?.enabled){
      let nearest=Infinity
      for(const u of s.units){
        const r=s.roads.route(u.cell,call.cell)
        nearest=Math.min(nearest,r.cost/tuning(s.config.shift).speed+(r.clear!==undefined?ROAD.clear:0))
      }
      if(Number.isFinite(nearest))call.deadlineTick=Math.max(call.deadlineTick,s.tick+Math.ceil((nearest+LOAD_SECONDS)*HZ))
    }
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
  if(import.meta.env?.DEV)assertOpen(s)
  if(FEATURES.hospitalContention)admit(s)
  s.tick++
  s.active=s.active.filter(c=>c.state!=='saved'&&c.state!=='lost')
  if(s.config.endless?s.livesLost>=ENDLESS.losses:s.tick>=s.limit){
    if(!s.config.endless)for(const c of s.active)finish(s,c,false)
    if(!s.config.endless&&!s.config.comparison&&!s.config.tutorial&&s.livesLost>=livesFor(s.config.shift))s.aborted=true
    s.done=true
  }
}
// Paths are immutable after A*. Frames share their path arrays, never mutable unit state.
export function snapshot(s:Sim){
  return {ping:s.ping,pingUntil:s.pingUntil,beds:s.beds.map(b=>b.slice()),tree:s.roads.tree,wire:s.roads.wire,helper:s.roads.helper,tick:s.tick,patches:s.patches.map(p=>({...p})),lens:s.lens,grid:s.grid,units:s.units.map(u=>({...u,target:undefined,cargo:[...u.cargo],second:u.second&&{...u.second}})),active:s.active.map(c=>({...c})),
    districts:s.districts?{...s.districts}:undefined,restore:s.restore,offline:s.offline,closed:s.roads.closed,wet:s.roads.wet}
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
