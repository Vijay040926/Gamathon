import type {City,Grid} from '../types/api'
import {activate,reroute,applyPlayerOrder,visible,reveal,lock,createSim,HZ,mulberry32,step,type Sim} from './sim.ts'
import {POWER,BOT,SHIFT_SECONDS} from './config.ts'
import {WIN_THRESHOLD} from '../game/scoring.ts'

export const bots=['autopilotOnly','skilled','sloppy'] as const
type Bot=typeof bots[number]
export function driver(s:Sim,bot:Bot){
  const random=mulberry32(s.seed+'/driver')
  return ()=>{
    if(bot==='autopilotOnly')return
    const delay=BOT[bot]*HZ
    if(bot==='skilled')for(const u of s.units)if(u.refused!==undefined&&s.tick-u.refused>=delay)reroute(s,u)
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
      const free=s.units.filter(u=>u.state==='idle')
        .sort((a,b)=>s.roads.route(a.cell,c.cell).cost-s.roads.route(b.cell,c.cell).cost)
      if(!free.length)break
      const wrong=bot==='sloppy'&&random()<BOT.error
      applyPlayerOrder(s,free[wrong?free.length-1:0].id,c.id)
    }
  }
}
export function measure(city:City,grid:Grid,shift:number,seed:number,bot:Bot,fleet=3){
  let ticks=0,ward=0,tech=0,wins=0,idle=0,calls=0,life=0
  for(let n=0;n<BOT.seeds;n++){
    const s=createSim(String(seed+n),{seconds:SHIFT_SECONDS,shift,comparison:bot==='autopilotOnly'},grid,city)
    s.units.length=fleet
    const act=driver(s,bot)
    while(!s.done){
      act();step(s)
      for(const u of s.units)if(u.state==='idle')idle++
    }
    ticks+=s.tick
    const a=s.saved.ward14/s.spawned.ward14,b=s.saved.tech/s.spawned.tech
    ward+=a;tech+=b
    if(!s.aborted&&Math.min(a,b)>=WIN_THRESHOLD)wins++
    calls+=s.spawned.tech+s.spawned.ward14
    for(const c of s.schedule.slice(0,s.cursor))if(c.countsTowardScore)life+=(c.deadlineTick-c.spawnTick)/HZ
  }
  const pct=(v:number)=>+(100*v/BOT.seeds).toFixed(1)
  return {shift,bot,ward:pct(ward),tech:pct(tech),wins:pct(wins),idle:pct(idle*BOT.seeds/(fleet*ticks)),calls:calls/BOT.seeds,seconds:+(life/calls).toFixed(2)}
}
