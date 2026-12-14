import {astar} from '../engine/astar.ts'
import type {City,Point,Ambulance} from '../types/api'
import type {Trajectory} from '../engine/replay'
import {projectX,projectY} from './projection.ts'

export function routePlanner(city:City,data:Trajectory){
  const roads=Float32Array.from(city.road_mask.flat())
  for(const [x,y] of data.blocked_roads)roads[y*128+x]=0
  const calls=new Set(data.incidents.map(([x,y])=>128*y+x))
  return (unit:number,point:Point)=>{
    const [x,y]=point
    if(x<0||x>=128||y<0||y>=128||!roads[y*128+x])return
    const start=data.ambulances.find(a=>a.id===unit)?.path[0]
    const cost=calls.has(y*128+x)?data.service_ticks:0
    if(start)return astar(roads,start,point,data.budget_ticks-cost,data.blocked_edges)
  }
}
export function trace(c:CanvasRenderingContext2D,path:Point[],scale:number,color:string){
  if(!path.length)return
  c.save()
  c.setLineDash([6/scale,4/scale])
  c.strokeStyle=color
  c.lineWidth=2.6/scale
  c.beginPath()
  for(const [x,y] of path)c.lineTo(projectX(x+.5,y+.5),projectY(x+.5,y+.5))
  c.stroke()
  const [x,y]=path[path.length-1]
  c.fillStyle=color
  c.beginPath()
  c.arc(projectX(x+.5,y+.5),projectY(x+.5,y+.5),5/scale,0,2*Math.PI)
  c.fill()
  c.restore()
}
export type Command={confirm:(unit:number,point:Point)=>void;ghosts?:Ambulance[]}
