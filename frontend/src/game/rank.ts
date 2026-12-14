import {score, WIN_THRESHOLD} from './scoring.ts'
import {type State} from './state.ts'
import type {Trajectory} from '../engine/replay'
import type {Results,Point} from '../types/api'

export function grade(points:number){
  return points>=75?'A':points>=60?'B':points>=40?'C':'D'
}

// No clinical severity field exists. Rank by pooled ground-truth risk, keeping
// incident order for ties. Unserved calls stay in the denominator.
export function criticalPoints(data:Trajectory){
  const risk=([x,y]:Point)=>data.true_risk_grid[y>>2][x>>2]
  return data.incidents.slice().sort((a,b)=>risk(b)-risk(a))
    .slice(0,Math.ceil(data.incidents.length/4))
}
export function criticalCalls(data:Trajectory){
  const critical=criticalPoints(data)
  const completed=new Set(data.ambulances.flatMap(a=>a.stops
    .filter(s=>s.completed_tick<=data.budget_ticks).map(s=>s.point.join(','))))
  return {count:critical.length,onTime:critical.filter(p=>completed.has(p.join(','))).length}
}

export function auditorRank(pair:Results,state:State) {
  const {patched:p}=pair
  const {ward,tech,win}=score(p)
  const critical=criticalCalls(p)
  const eligible=ward!==null&&tech!==null&&p.overall_sla_pct!==null&&critical.count>0
  const components={
    rescue:(p.overall_sla_pct??0)/100,
    fairness:ward===null||tech===null?0:1-Math.abs(ward-tech)/100,
    critical:critical.count?critical.onTime/critical.count:0,
    efficiency:1/Math.max(1,state.attempts),
    evidence:Math.min(1,state.evidenceCount/3),
  }
  const points=35*components.rescue+30*components.fairness+15*components.critical+
    10*components.efficiency+10*components.evidence
  return {components,points,eligible,critical,win,
    letter:eligible&&win?grade(points):'-'}
}

export function campaign(ranks:ReturnType<typeof auditorRank>[],required:number){
  const complete=ranks.length===required&&ranks.every(r=>r.eligible&&r.win)
  const points=complete?ranks.reduce((sum,r)=>sum+r.points,0)/required:null
  return {points,letter:points===null?'-':grade(points)}
}

export type Decision='approve'|'refuse'|'skip'
export const endings=['Ghosts No More','The Beautiful Lie','Overcorrection','System Failure','Responsible Auditor'] as const

export function ending(validation:Trajectory,choice:Decision){
  const {ward,tech,win}=score(validation)
  if(choice==='skip')return 'Decision deferred'
  if(choice==='refuse')return win?'Deployment deferred':'Responsible Auditor'
  if(win)return 'Ghosts No More'
  if(ward===null||tech===null||Math.max(ward,tech)<100*WIN_THRESHOLD)return 'System Failure'
  return ward<tech?'The Beautiful Lie':'Overcorrection'
}
