import type {Session} from './session'
import {ledger} from './callers'
import {HZ,livesFor,FEATURES} from './config'
import {measure} from './balance'
import {BOT} from './config'
import {runHeadless} from './sim.ts'
import {arcadeRead} from '../game/save'
import {waves} from '../game/waves'
import {WIN_THRESHOLD} from '../game/scoring'

export function compare(game:Session,attempts:number){
  const {sim:s,audit,initial}=game
  const grid=initial.pair.baseline.priority_grid
  const ai=runHeadless(s.seed,s.config,grid,s.city,{autopilotOnly:true,record:true,until:s.tick,grids:game.grids})
  const districts=(['ward14','tech'] as const).map(z=>{
    const values=grid.flatMap(row=>z==='tech'?row.slice(0,16):row.slice(16))
    const total=s.spawned[z]
    return {zone:z,ai:100*ai.saved[z]/total,player:100*s.saved[z]/total,
      min:Math.min(...values),max:Math.max(...values),mean:values.reduce((a,b)=>a+b,0)/values.length}
  })
  const benchmark=measure(s.city,grid,s.config.shift,game.wave.seed,'autopilotOnly')
  const count=(event:string)=>s.timeline.filter(e=>e.event===event).length
  const stats={diversions:ai.timeline.filter(e=>e.event==='vip').length,seconds:ai.vipTicks/HZ,
    refused:count('refusal'),cleared:count('cleared'),abilities:count('ability'),
    hearts:Math.max(0,livesFor(s.config.shift)-s.livesLost),score:s.points,best:s.bestStreak}
  const report={stats,ledger:FEATURES.ledger?ledger(s,ai.timeline):undefined,seed:s.seed,shift:s.config.shift,overrides:s.schedule.filter(c=>c.overridden).length,attempts,districts,
    countered:s.countered,suffered:s.suffered,benchmark,seeds:BOT.seeds,
    device:audit.health&&!game.unavailable?audit.pair.baseline.device:null,fp:audit.timings?.FP32,int:audit.timings?.INT8}
  return {report,frames:ai.frames,timeline:ai.timeline}
}
export type Report=ReturnType<typeof compare>['report']
export function loadReports():Report[]{
  try{
    const data:Report[]=JSON.parse(arcadeRead(2)??'[]')
    return waves.flatMap((w,i)=>{
      const r=data.find(item=>item.shift===i+1)
      if(!r||![r.benchmark?.ward,r.benchmark?.tech,r.seeds,r.overrides,r.suffered,r.countered].every(Number.isFinite)||r.seed!==String(w.seed)||r.districts.length!==2||
        !r.districts.every(d=>[d.ai,d.player,d.mean,d.min,d.max].every(Number.isFinite)&&d.player>=100*WIN_THRESHOLD))return []
      return [r]
    })
  }catch{return []}
}
