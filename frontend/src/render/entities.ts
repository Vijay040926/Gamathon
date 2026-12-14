import type { ReplayEngine, Trajectory } from '../engine/replay'
import { priorityView } from './lens.ts'
import type { Camera } from './projection'

export type Track=ReplayEngine['tracks'][number]
export type Selection={kind:'unit'|'sos'; index:number}
export type Inspection={title:string; status:string; zone:string; context:string; priority:number|null}

export function motion(t:Track,time:number) {
  const k=Math.floor(time), step=t.steps[k]
  return step+(time-k)*((t.steps[k+1]??step)-step)
}

// Pick in ground coordinates, with hit radii in CSS pixels at every zoom.
export function entityAt(cam:Camera,replay:ReplayEngine,data:Trajectory,tick:number,sx:number,sy:number,visible?:(index:number)=>boolean):Selection|null {
  const grid=cam.inverse(sx,sy)

  let best:Selection|null=null, distance=Infinity
  for(let i=0;i<replay.tracks.length;i++){
    const t=replay.tracks[i], f=motion(t,tick), k=Math.floor(f)
    const p=t.route.path[k],q=t.route.path[k+1]??p
    const x=p[0]+.5+(q[0]-p[0])*(f-k), y=p[1]+.5+(q[1]-p[1])*(f-k)
    if(Math.hypot(grid.x-x,grid.y-y)>Math.max(3,55/cam.scale))continue
    const loc=cam.project(x,y)
    const dx=sx-loc.x, dy=sy-loc.y
    const d=Math.min(Math.hypot(dx,dy),Math.hypot(dx,dy+23))
    if(d<=Math.max(15,cam.scale*1.4)&&d<distance){
      best={kind:'unit',index:i}
      distance=d
    }
  }
  data.incidents.forEach(([x,y],index)=>{
    if(visible&&!visible(index))return
    if(Math.abs(grid.x-x-.5)>Math.max(2,18/cam.scale)||Math.abs(grid.y-y-.5)>Math.max(2,18/cam.scale)) return
    const loc=cam.project(x+.5,y+.5)
    const d=Math.hypot(loc.x-sx,loc.y-sy)
    // An SOS beneath a parked unit is still selectable. Its A-number selects the unit.
    if(d<=Math.max(10,cam.scale*.83)&&d<=distance){
      best={kind:'sos',index}
      distance=d
    }
  })
  return best
}

const west=['Tech Park Expressway Pileup','Ring Road Underpass','Metro Station Stairwell','IT Park Service Road']
const east=['Ward 14 Clinic Generator','Low-Lying Bus Depot','Canal Lane Pharmacy','East Market Tenements']
export function inspect(selection:Selection,replay:ReplayEngine,data:Trajectory,tick:number):Inspection {
  const {kind,index}=selection
  let title,status,context,x,y
  if(kind==='unit'){
    const t=replay.tracks[index]
    const route=t.route
    const next=route.stops.find(s=>s.completed_tick>tick)
    const point=route.path[Math.floor(motion(t,tick))]
    x=point[0];y=point[1]
    title='A'+route.id+' / Follow'
    status=!next?'Idle':tick>=next.completed_tick-data.service_ticks?'Servicing':'En Route'
    context=next?'Target ['+next.point.join(', ')+']':'No pending target'
  }else{
    const point=data.incidents[index]
    x=point[0];y=point[1]
    const names=x>=64?east:west
    const key=(data.seed%997+x*17+y*43)%names.length
    title=data.cards.includes('substation_overload')&&index===0?'Substation Transformer':
      data.cards.includes('festival_blockade')&&index===1?'Festival Gate Blockade':names[key]
    const served=replay.servedAt.get(y*128+x)
    status=served!==undefined&&tick>=served?'Rescued':tick>=data.budget_ticks?'Timed Out':'Active'
    const resident=['Lakshmi','Arjun','Dr. Meera','Rafiq','Leela','Ishaan'][(data.seed%6+index)%6]
    const condition=['Power loss on oxygen support','Trapped by rising water','Injured in evacuation','Stranded upstairs'][key]
    title=resident+' / '+title
    context=condition+' / '+(status==='Active'?Math.ceil(data.budget_ticks-tick)+' ticks left':status==='Timed Out'?'0 ticks left':'Call closed')
  }
  return {title,status,context,zone:x>=64?'Ward 14':'Tech Corridor',
    priority:data.observed_mask?.[y>>2]?.[x>>2]===0?null:priorityView(data.priority_grid)?.at(x,y)??null}
}
