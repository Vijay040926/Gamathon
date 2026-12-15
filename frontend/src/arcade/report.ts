import type {Session} from './session'
import {ledger} from './callers'
import {HZ,livesFor,FEATURES} from './config'
import {measure} from './balance'
import {BOT,trials,GRADES} from './config'
import {runHeadless} from './sim.ts'
import {arcadeRead} from '../game/save'
import {scenarios as waves} from './scenarios'
import {WIN_THRESHOLD} from '../game/scoring'

export function compare(game:Session,attempts:number){
  const {sim:s,audit,initial}=game
  const grid=initial.pair.baseline.priority_grid
  const ai=runHeadless(s.seed,s.config,grid,s.city,{autopilotOnly:true,record:true,until:s.tick,grids:game.grids})
  const districts=(['ward14','tech'] as const).map(z=>{
    const values=grid.flatMap(row=>z==='tech'?row.slice(0,16):row.slice(16))
    const total=s.spawned[z]
    const pending=ai.frames.at(-1)?.active.filter(c=>c.zone===z&&c.countsTowardScore&&c.state!=='saved'&&c.state!=='lost').length??0
    const aiTotal=ai.saved[z]+ai.lost[z]+pending
    return {zone:z,ai:aiTotal?100*ai.saved[z]/aiTotal:0,player:total?100*s.saved[z]/total:0,
      min:Math.min(...values),max:Math.max(...values),mean:values.reduce((a,b)=>a+b,0)/values.length}
  })
  const benchmark=measure(s.city,grid,s.config.shift,game.wave.seed,'autopilotOnly')
  const count=(event:string)=>s.timeline.filter(e=>e.event===event).length
  const useful=s.schedule.filter(c=>c.countsTowardScore&&c.overridden&&c.state==='saved').length
  const stats={useful,diverted:count('vip'),diversions:ai.timeline.filter(e=>e.event==='vip').length,seconds:ai.vipTicks/HZ,
    refused:count('refusal'),cleared:count('cleared'),abilities:count('ability'),
    hearts:Math.max(0,livesFor(s.config.shift)-s.livesLost),score:s.points,best:s.bestStreak}
  const model=audit.pair.baseline
  const device=audit.health&&!game.unavailable?model.device:null
  const speedup='speedup' in model?model.speedup:audit.health&&'speedup' in audit.health?audit.health.speedup:null
  const warmup='warmup_note' in model?model.warmup_note:audit.health&&'warmup_note' in audit.health?audit.health.warmup_note:null
  const report={stats,ledger:FEATURES.ledger?ledger(s,ai.timeline):undefined,seed:s.seed,shift:s.config.shift,overrides:s.schedule.filter(c=>c.overridden).length,attempts,districts,
    countered:s.countered,suffered:s.suffered,benchmark,seeds:s.config.shift===1?BOT.seeds:trials,
    device,speedup:typeof speedup==='number'||typeof speedup==='string'?speedup:null,warmup:typeof warmup==='string'?warmup:null,
    fp:audit.timings?.FP32??(model.precision==='FP32'?model.inference_ms:undefined),
    int:audit.timings?.INT8??(model.precision==='INT8'?model.inference_ms:undefined)}
  return {report,frames:ai.frames,timeline:ai.timeline}
}
export type Report=ReturnType<typeof compare>['report']
export function grade(reports:Report[]){
  if(!reports.length)return '--'
  const g=GRADES
  let floor=100,delta=0
  for(const r of reports){
    floor=Math.min(floor,...r.districts.map(d=>d.player))
    const a=r.stats
    delta+=g.hearts*a.hearts+g.countered*r.countered+g.suffered*r.suffered+
      g.refused*a.refused+g.cleared*a.cleared+g.diverted*(a.diverted??0)
  }
  const adjusted=floor+Math.max(-g.cap,Math.min(g.cap,delta/reports.length))
  return g.bands.find(([,min])=>floor>=min&&adjusted>=min)?.[0]??'D'
}
export function loadReports():Report[]{
  try{
    const data:Report[]=JSON.parse(arcadeRead(2)??'[]')
    return waves.flatMap((w,i)=>{
      const r=data.find(item=>item.shift===i+1)
      if(!r?.stats||![r.benchmark?.ward,r.benchmark?.tech,r.seeds,r.overrides,r.suffered,r.countered].every(Number.isFinite)||r.seed!==String(w.seed)||r.districts.length!==2||
        !r.districts.every(d=>[d.ai,d.player,d.mean,d.min,d.max].every(Number.isFinite)&&d.player>=100*WIN_THRESHOLD))return []
      return [r]
    })
  }catch{return []}
}
