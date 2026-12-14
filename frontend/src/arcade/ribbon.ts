import {FEATURES,POWER,ROAD,tuning} from './config'
import type {Brush} from '../render/city'
import type {Unit,Sim} from './sim'

const curve=(a:number,b:number,c:number,d:number,t:number)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))
export function ribbon(c:Brush,s:Sim,sx:(p:number)=>number,sy:(p:number)=>number){
  let last:number[]|undefined,seconds=0
  const xy:number[]=[]
  return (path:number[],u:Unit,t:number,color:string,bad:boolean,dim:boolean,still:boolean)=>{
    if(last!==path){
      last=path;xy.length=0
      let cost=0,carry=0,a=sx(path[0]),b=sy(path[0])
      xy.push(a,b)
      for(let i=1;i<path.length;i++){
        const p=path[i],q=path[i-1],prev=path[i-2]??q,next=path[i+1]??p
        cost+=u.tires>s.tick?(p===s.roads.wire?ROAD.wireCost:1):s.roads.weight(p)
        for(let j=1;j<=5;j++){
          const x=curve(sx(prev),sx(q),sx(p),sx(next),j/5),y=curve(sy(prev),sy(q),sy(p),sy(next),j/5)
          let len=Math.hypot(x-a,y-b)
          while(len+carry>=4){
            const f=(4-carry)/len
            a+=(x-a)*f;b+=(y-b)*f;xy.push(a,b);carry=0;len=Math.hypot(x-a,y-b)
          }
          carry+=len;a=x;b=y
        }
      }
      xy.push(a,b)
      seconds=cost/(tuning(s.config.shift).speed*(u.green>s.tick?POWER.speed:1))
    }
    if(!path.length)return Infinity
    c.save();c.lineJoin='round';c.strokeStyle=color
    if(bad)c.setLineDash([6,6])
    c.beginPath()
    for(let i=0;i<xy.length;i+=2)c.lineTo(xy[i],xy[i+1])
    if(FEATURES.visual.ribbon){
      c.globalCompositeOperation='lighter';c.globalAlpha=dim?.09:.16;c.lineWidth=10;c.stroke()
    }
    c.globalAlpha=dim?.62:1;c.lineWidth=2;c.stroke()
    if(FEATURES.visual.ribbon&&!bad&&!still){
      c.beginPath()
      for(let i=2+2*(Math.floor(t*16)%9);i<xy.length;i+=18){
        const a=xy[i],b=xy[i+1],dx=a-xy[i-2],dy=b-xy[i-1]
        c.moveTo(a-dx-dy,b-dy+dx);c.lineTo(a,b);c.lineTo(a-dx+dy,b-dy-dx)
      }
      c.stroke()
    }
    c.restore()
    return seconds
  }
}
