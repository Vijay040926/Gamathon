import {value} from './roads.ts'
import type {Sim,Unit,Call} from './sim.ts'

import {AI_VISIBILITY_THRESHOLD} from './config.ts'
export {AI_VISIBILITY_THRESHOLD}
export function choose(s:Sim,u:Unit){
  let best=0,target:Call|undefined
  for(const c of s.active){
    if(c.state!=='open'||s.units.some(a=>a.warning?.offer===c))continue
    const priority=value(s.grid,c.cell)
    if(priority<AI_VISIBILITY_THRESHOLD)continue
    const urgency=1/Math.max(1,c.deadlineTick-s.tick)
    const trip=s.roads.route(u.cell,c.cell)
    if(!trip.path.length)continue
    const score=priority*urgency/(1+trip.cost)
    if(score>best){target=c;best=score}
  }
  return target
}
