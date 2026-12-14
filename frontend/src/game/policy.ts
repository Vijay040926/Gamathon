import { tuning, type Chip } from './chips.ts'
import type { Policy } from '../types/api'

// Clamp each zero baseline + beacon contribution + sum of chip deltas once, after summation.
export function derivePolicy(beacons:number,chips:readonly Chip[],loggedCount=0,wave="I"):Policy {
  let floor=beacons*tuning.beacon,damp=0,reserve=0
  // Diminishing cumulative floor boost for 0..5 taps, capped at five.
  // Later waves reserve part of the 0.8 floor range for beacons and chips.
  const boost=[0,.25,.45,.61,.72,.8][Math.min(5,Math.max(0,Math.floor(loggedCount)))]
  floor+=wave==='II'?Math.min(.13,boost*.22):wave==='III'?Math.min(.28,boost*.46):boost
  for(const id of chips){
    const c=tuning.chips[id]
    floor+=c.floor
    damp+=c.damp
    reserve+=c.reserve
  }
  const clamp=(v:number,max:number)=>Math.min(max,Math.max(0,Math.round(v*1000)/1000))
  return {unmapped_priority_floor:clamp(floor,.8),gis_weight_dampener:clamp(damp,1),highway_sla_reserve:clamp(reserve,.8)}
}
