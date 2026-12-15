import type {City,Grid} from '../types/api'
import {activate,reroute,applyPlayerOrder,visible,reveal,lock,createSim,HZ,mulberry32,step,type Sim} from './sim.ts'
import {trials,POWER,BOT,SHIFT_SECONDS} from './config.ts'
import {scenarios} from './scenarios.ts'

export const bots=['autopilotOnly','skilled','sloppy'] as const
type Bot=typeof bots[number]
export function driver(s:Sim,bot:Bot){
  const random=mulberry32(s.seed+'/driver')
  return ()=>{
    if(bot==='autopilotOnly')return
    const delay=BOT[bot]*HZ
    if(bot==='skilled')for(const u of s.units){
      // reroute considers only online ERs with beds for the whole load.
      if(u.refused!==undefined&&s.tick-u.refused>=delay)reroute(s,u)
    }
    if(bot==='skilled'||(s.tick%HZ===0&&random()<POWER.rare)){
      for(const u of s.units){
        if(u.state!=='toCall'||s.tick-u.ordered<delay)continue
        if(u.target!.manual)activate(s,0,u.id)
        if(u.path.some(c=>s.roads.wet.has(c)))activate(s,1,u.id)
      }
      if(s.patches.some(p=>s.tick-p.start>=delay))activate(s,2,s.units[1]?.id??s.units[0].id)
    }
    reveal(s,s.patches.some(p=>s.tick-p.start>=delay&&(s.tick-p.start-delay)%HZ<BOT.skilled*HZ))
    for(const u of s.units)if(u.warning&&s.tick-u.warning.start>=delay)lock(s,u)
    const calls=s.active.filter(c=>c.zone==='ward14'&&visible(s,c)&&c.state==='open'&&s.tick-c.spawnTick>=delay)
      .sort((a,b)=>a.deadlineTick-b.deadlineTick)
    for(const c of calls){
      // Roads.route prices the bypass first and schedules clearing only at >=1.5x.
      const free=s.units.filter(u=>u.state==='idle'&&s.roads.route(u.cell,c.cell).path.length)
        .sort((a,b)=>s.roads.route(a.cell,c.cell).cost-s.roads.route(b.cell,c.cell).cost)
      if(!free.length)break
      const wrong=bot==='sloppy'&&random()<BOT.error
      applyPlayerOrder(s,free[wrong?free.length-1:0].id,c.id)
    }
  }
}
export function measure(city:City,grid:Grid,shift:number,seed:number,bot:Bot,fleet=3,seeds=shift===1?BOT.seeds:trials,check?:{parkedWins:number;seeds?:number[]}){
  let ticks=0,ward=0,tech=0,wins=0,idle=0,calls=0,life=0
  for(let n=0;n<seeds;n++){
    const s=createSim(String(seed+n),{seconds:SHIFT_SECONDS,shift,comparison:bot==='autopilotOnly'},grid,city)
    s.units.length=fleet
    let parked=0,longest=0
    const act=driver(s,bot)
    while(!s.done){
      act();step(s)
      let free=0
      for(const u of s.units)if(u.state==='idle'){idle++;free++}
      parked=free>=2?parked+1:0;longest=Math.max(longest,parked)
    }
    ticks+=s.tick
    const a=s.saved.ward14/s.spawned.ward14,b=s.saved.tech/s.spawned.tech
    ward+=a;tech+=b
    if(!s.aborted&&Math.min(a,b)>=scenarios[shift-1].winThreshold){wins++;if(check&&longest>10*HZ){check.parkedWins++;check.seeds?.push(seed+n)}}
    calls+=s.spawned.tech+s.spawned.ward14
    for(const c of s.schedule.slice(0,s.cursor))if(c.countsTowardScore)life+=(c.deadlineTick-c.spawnTick)/HZ
  }
  const pct=(v:number)=>+(100*v/seeds).toFixed(1)
  return {shift,bot,ward:pct(ward),tech:pct(tech),wins:pct(wins),idle:pct(idle*seeds/(fleet*ticks)),calls:calls/seeds,seconds:+(life/calls).toFixed(2)}
}

export function risingDifficulty(rows:ReturnType<typeof measure>[],count:number){
  const skilled=rows.filter(r=>r.bot==='skilled').sort((a,b)=>a.shift-b.shift)
  return skilled.length===count&&skilled.every((r,i)=>r.shift===i+1&&(!i||skilled[i-1].wins-r.wins>=5))
}
