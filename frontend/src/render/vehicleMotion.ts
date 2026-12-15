import {x,y,distance} from '../arcade/roads.ts'
import {mulberry32,type Sim,type Unit} from '../arcade/sim.ts'
import {QUALITY} from '../arcade/config.ts'

export type Pose={x:number;y:number;angle:number}
export const pose=():Pose=>({x:NaN,y:NaN,angle:0})

// Invert distance along a unit right-angle quadratic, shared by every bend.
const lengths=[0]
for(let i=1;i<=32;i++){
  const t=(i-.5)/32
  lengths.push(lengths[i-1]+Math.hypot(1-t,t)/16)
}
function parameter(f:number){
  const d=f*lengths[32]
  let i=1
  while(i<32&&lengths[i]<d)i++
  return (i-1+(d-lengths[i-1])/(lengths[i]-lengths[i-1]))/32
}
function follow(out:Pose,path:number[],progress:number,dt:number,lane=.18){
  const i=Math.min(path.length-1,Math.max(0,Math.round(progress)))
  const p=path[i],a=path[i-1],b=path[i+1],f=progress-i
  let px=x(p)+.5,py=y(p)+.5
  const dx=a===undefined?0:x(p)-x(a),dy=a===undefined?0:y(p)-y(a)
  const ex=b===undefined?0:x(b)-x(p),ey=b===undefined?0:y(b)-y(p)
  let vx=f<0?dx:ex,vy=f<0?dy:ey
  if(Math.abs(f)<.35&&dx*ey!==dy*ex){
    const t=parameter((f+.35)/.7),u=1-t
    px+=.35*(ex*t*t-dx*u*u);py+=.35*(ey*t*t-dy*u*u)
    vx=u*dx+t*ex;vy=u*dy+t*ey
  }else{px+=vx*f;py+=vy*f}
  const length=Math.hypot(vx,vy)
  if(length){
    px-=lane*vy/length;py+=lane*vx/length
    const delta=Math.atan2(vy,vx)-out.angle,cap=Math.PI*dt
    const turn=Math.atan2(Math.sin(delta),Math.cos(delta))*(1-Math.exp(-18*dt))
    out.angle+=Math.max(-cap,Math.min(cap,turn))
  }
  out.x=px;out.y=py
}
export function ambulance(out:Pose,u:Unit,alpha:number,dt:number){
  const end=u.pathIndex+Math.hypot(u.px-x(u.cell),u.py-y(u.cell))
  const travel=Math.abs(u.px-u.lastX)+Math.abs(u.py-u.lastY)
  if(!u.path.length||travel>end+.001){
    out.x=u.lastX+(u.px-u.lastX)*alpha+.5
    out.y=u.lastY+(u.py-u.lastY)*alpha+.5
    return
  }
  follow(out,u.path,Math.max(0,end-travel*(1-alpha)),dt)
}

// Peel dead ends recursively, including branches cut off by new closures.
export function traffic(s:Readonly<Sim>){
  const random=mulberry32(s.seed+':fx:lanes'),roads=s.roads
  const links=new Map<number,number[]>()
  let version=-1
  const cars=Array.from({length:QUALITY[2].traffic},(_,i)=>({
    ...pose(),kind:i%4,speed:1.6+random()*2,edge:0,path:[] as number[],f:0,show:false
  }))
  function rebuild(){
    links.clear()
    for(const p of roads.cells)if(!roads.closed.has(p))
      links.set(p,[p-128,p+128,p-1,p+1].filter(q=>roads.mask[q]&&distance(p,q)===1&&!roads.closed.has(q)))
    const queue=[...links.keys()].filter(p=>links.get(p)!.length<2)
    for(const p of queue){
      for(const q of links.get(p)??[]){
        const list=links.get(q)!
        list.splice(list.indexOf(p),1)
        if(list.length===1)queue.push(q)
      }
      links.delete(p)
    }
    version=roads.closedSetVersion
  }
  return (dt:number,count:number,positions:Float64Array)=>{
    if(version!==roads.closedSetVersion)rebuild()
    for(let i=0;i<cars.length;i++){
      const car=cars[i],path=car.path
      car.show=false
      if(i>=count||!links.size)continue
      if(path.some(p=>!links.has(p))){path.length=0;car.f=0;car.x=NaN;continue}
      if(!path.length){
        let p=roads.cells[Math.floor(random()*roads.cells.length)]
        if(!links.has(p))p=links.keys().next().value!
        path.push(p)
      }
      while(path.length<4){
        const p=path[path.length-1],prev=path[path.length-2]
        const options=links.get(p)!.filter(q=>q!==prev),straight=p+p-prev
        path.push(options.includes(straight)&&random()<.8?straight:options[Math.floor(random()*options.length)])
      }
      if(!Number.isFinite(car.x))car.angle=Math.atan2(y(path[1])-y(path[0]),x(path[1])-x(path[0]))
      let near=Infinity
      for(let j=0;j<positions.length;j+=2)
        near=Math.min(near,Math.hypot(car.x-positions[j],car.y-positions[j+1]))
      car.edge+=((near<8?1:0)-car.edge)*(1-Math.exp(-5*dt))
      car.f+=Math.min(dt,.25)*car.speed*(1-.8*car.edge)
      if(car.f>=2){car.f--;path.shift()}
      follow(car,path,car.f,dt,.18+.22*car.edge)
      car.show=true
      for(let j=0;j<positions.length;j+=2)
        if(Math.hypot(car.x-positions[j],car.y-positions[j+1])<5)car.show=false
    }
    return cars
  }
}
