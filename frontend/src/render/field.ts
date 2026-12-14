import type {Point} from '../types/api'
import {ReplayEngine,type Trajectory} from '../engine/replay'
import {motion} from './entities'
import {projectX as X,projectY as Y,type Camera} from './projection'
import type {Brush} from './city'
import {radarCells} from './recon'

const names=['Lakshmi, labour pains','Arjun, trapped','Ravi, chest pain','Noor, rising water','Divya, injured','Imran, breathless','Asha, stranded','Kavya, fever']
const ghostDash=[1,.8]
const solid:number[]=[]
const tau=Math.PI*2

export class Field {
  readonly engine:ReplayEngine
  readonly units
  readonly calls
  old?:ReplayEngine
  selected=-1
  highlightUntil=-1
  tooltip=''
  stopUntil=0
  lossAt=0
  tapped=-1
  tappedAt=-10000
  nearest=0
  signal(id:number){
    const r=this.calls.find(c=>c.id===id)
    if(!r)return
    this.tapped=id;this.tappedAt=this.engine.currentTick
    let best=Infinity
    this.units.forEach((u,i)=>{
      const d=Math.hypot(X(u.x,u.y)-r.x,Y(u.x,u.y)-r.y)
      if(d<best){best=d;this.nearest=i}
    })
  }
  changed=-10000
  x=-1000
  y=-1000
  manualUntil=0
  holding=false
  drops=[-10000,-10000]
  data:Trajectory
  constructor(data:Trajectory,seconds:number){
    this.data=data
    this.engine=new ReplayEngine(data,data.budget_ticks/seconds)
    this.units=this.engine.tracks.map(()=>({x:0,y:0,fromX:0,fromY:0}))
    this.calls=data.incidents.map(([x,y],id)=>({
      id,x:X(x+.5,y+.5),y:Y(x+.5,y+.5),key:y*128+x,ward:x>=64,
      label:names[id%names.length],lossLabel:"-1 "+names[id%names.length].split(",")[0],risk:data.true_risk_grid[y>>2][x>>2]
    })).sort((a,b)=>b.risk-a.risk)
    this.positions()
  }
  replace(data:Trajectory){
    this.positions()
    this.old=new ReplayEngine(this.data)
    this.data=data
    this.changed=this.engine.currentTick
    for(const u of this.units){u.fromX=u.x;u.fromY=u.y}
    this.engine.replacePlan(new ReplayEngine(data))
  }
  positions(){
    const tick=this.engine.currentTick
    const a=Math.min(1,(tick-this.changed)/this.engine.tickRate),blend=a*a*(3-2*a)
    for(let i=0;i<this.units.length;i++){
      const t=this.engine.tracks[i],u=this.units[i],f=motion(t,tick),k=Math.floor(f)
      const p=t.route.path[k],q=t.route.path[k+1]??p
      u.x=u.fromX*(1-blend)+(p[0]+.5+(q[0]-p[0])*(f-k))*blend
      u.y=u.fromY*(1-blend)+(p[1]+.5+(q[1]-p[1])*(f-k))*blend
    }
  }
  focus(logged:number[]){
    const t=this.engine.currentTick
    for(let i=0;i<this.calls.length;i++){
      const r=this.calls[i]
      if(r.ward&&!logged.includes(r.id)&&(this.engine.servedAt.get(r.key)??this.engine.duration)>t){
        return r
      }
    }
  }
  tap(cam:Camera,log:(id:number)=>void,logged:number[]){
    let best=32,id=-1
    for(let i=0;i<this.calls.length;i++){
      const r=this.calls[i]
      if(!r.ward||logged.includes(r.id)||(this.engine.servedAt.get(r.key)??this.engine.duration)<=this.engine.currentTick)continue
      const d=Math.hypot(cam.left+r.x*cam.scale-this.x,cam.top+r.y*cam.scale-this.y)
      if(d<best){best=d;id=r.id}
    }
    for(let i=0;i<this.units.length;i++){
      const u=this.units[i]
      const d=Math.hypot(cam.left+X(u.x,u.y)*cam.scale-this.x,cam.top+Y(u.x,u.y)*cam.scale-this.y)
      if(d>=Math.min(24,best))continue
      best=d;id=-2
      this.selected=i
    }
    if(id===-2){
      const route=this.engine.tracks[this.selected].route
      const stop=route.stops.find(s=>s.completed_tick>this.engine.currentTick)
      this.tooltip='A'+route.id+(stop?' heading to '+(stop.point[0]<64?'Tech':'Ward 14')+' call':' idle')
      this.highlightUntil=this.engine.currentTick+3*this.engine.tickRate
    }else if(id>=0){this.highlightUntil=-1;log(id)}
  }
  routes(c:Brush,scale:number,baseline:boolean){
    const t=this.engine.currentTick,age=(t-this.changed)/this.engine.tickRate
    c.save()
    c.lineJoin='round'
    for(let pass=0;pass<2;pass++){
      const plan=pass?this.engine:this.old
      if(!plan||(!pass&&age>1))continue
      c.strokeStyle=!pass||baseline?'#ff4367':'#36ffb1'
      c.setLineDash(pass?solid:ghostDash)
      for(let n=0;n<plan.tracks.length;n++){
        const track=plan.tracks[n],path=track.route.path,k=track.steps[Math.floor(t)]
        for(let part=0;part<2;part++){
          const highlight=pass&&this.selected===n&&this.highlightUntil>t
          c.globalAlpha=highlight?(part?.55:1):pass?(part?.13:.96):.65*(1-age)
          c.lineWidth=(highlight?4:part?1.3:3)/scale
          c.beginPath()
          if(!part&&pass)c.moveTo(X(this.units[n].x,this.units[n].y),Y(this.units[n].x,this.units[n].y))
          for(let i=k+(part?10:0);i<path.length&&(!pass||i<=k+Math.ceil(age*path.length))&&(part||i<=k+10);i++)
            c.lineTo(X(path[i][0]+.5,path[i][1]+.5),Y(path[i][0]+.5,path[i][1]+.5))
          c.stroke()
        }
      }
    }
    c.restore()
  }
  shade(c:Brush,cam:Camera){
    const left=cam.left,top=cam.top,scale=cam.scale,rad=Math.max(32,radarCells*scale)
    c.save()
    c.beginPath()
    c.moveTo(left+X(64,0)*scale,top+Y(64,0)*scale)
    c.lineTo(left+X(128,0)*scale,top+Y(128,0)*scale)
    c.lineTo(left+X(128,128)*scale,top+Y(128,128)*scale)
    c.lineTo(left+X(64,128)*scale,top+Y(64,128)*scale)
    c.closePath();c.clip()
    const glow=c.createRadialGradient(this.x,this.y,0,this.x,this.y,rad*2.8)
    glow.addColorStop(0,'#80ffe51a');glow.addColorStop(1,'#030a1890')
    c.fillStyle=glow;c.fillRect(0,0,cam.width,cam.height)
    c.restore()
  }
  overlay(c:Brush,cam:Camera,logged:number[],pins:(Point|null)[],reduced:boolean){
    const t=this.engine.currentTick,sec=t/this.engine.tickRate,scale=cam.scale
    const left=cam.left,top=cam.top
    c.save()
    c.strokeStyle='#65ffcf';c.lineWidth=1.5
    const since=(t-this.tappedAt)/this.engine.tickRate
    for(let i=0;i<pins.length;i++){
      const p=pins[i],age=sec-this.drops[i]
      if(!p||age>1.4||reduced)continue
      c.globalAlpha=1-age/1.4;c.beginPath()
      c.arc(left+scale*X(p[0]+.5,p[1]+.5),top+scale*Y(p[0]+.5,p[1]+.5),10+age*44,0,tau);c.stroke()
    }
    c.globalAlpha=1
    c.font='bold 11px monospace'
    let target=this.focus(logged),distance=28
    const tapped=since<2.5
    for(let i=0;i<this.calls.length;i++){
      const r=this.calls[i]
      if(tapped&&r.id===this.tapped){target=r;break}
      if(!r.ward||logged.includes(r.id)||(this.engine.servedAt.get(r.key)??Infinity)<=t)continue
      const d=Math.hypot(left+scale*r.x-this.x,top+scale*r.y-this.y)
      if(d<distance){target=r;distance=d}
    }
    for(let i=0;i<this.calls.length;i++){
      const r=this.calls[i],x=left+scale*r.x,y=top+scale*r.y
      if(x<0||x>cam.width||y<0||y>cam.height)continue
      const end=this.engine.servedAt.get(r.key)??Infinity
      const saved=t>=end,lost=!saved&&t>=this.engine.duration,marked=!lost&&logged.includes(r.id)
      const age=saved?(t-end)/this.engine.tickRate:lost?(performance.now()-this.lossAt)/1000:Infinity
      if(age<1&&(saved||!logged.includes(r.id))){
        c.globalAlpha=reduced?1:1-age*age
        c.fillStyle=saved?'#65ffb7':'#ff6683'
        c.fillText(saved?'+1 SAVED':r.lossLabel,x-20,y-16-(reduced?0:age*26))
        if(saved&&!reduced){
          c.strokeStyle='#88ffbc';c.beginPath();c.arc(x,y,8+35*age,0,tau);c.stroke()
        }
        c.globalAlpha=1
      }
      if(!r.ward){
        c.fillStyle='#69daf3';c.beginPath();c.arc(x,y,3,0,tau);c.fill()
        if(saved){c.strokeStyle='#b1ffda';c.beginPath();c.moveTo(x-4,y);c.lineTo(x-1,y+3);c.lineTo(x+5,y-4);c.stroke()}
        continue
      }
      const pulse=reduced?0:Math.sin(sec*4+i)*1.6
      const size=saved?5:lost?10:marked?10+(r.id===this.tapped&&!reduced&&since<.32?6*Math.sin(since*9.8):0):11+5*(1-t/this.engine.duration)+pulse
      c.fillStyle='#05101c';c.strokeStyle=lost?'#ff3159':saved||marked?'#39ffae':r.ward?'#ffb24d':'#67d9ff'
      if(marked){
        if(!reduced&&r.id===this.tapped&&since<.65){
          const u=this.units[this.nearest],a=since/.65
          c.fillStyle='#baffdd';c.beginPath()
          c.arc(x+(left+scale*X(u.x,u.y)-x)*a,y+(top+scale*Y(u.x,u.y)-y)*a,5,0,tau);c.fill()
        }
        c.fillStyle='#39ffae';c.strokeStyle='#031923'
      }
      c.lineWidth=2;c.beginPath();c.arc(x,y,size,0,tau);c.fill()
      c.beginPath();c.arc(x,y,size,-Math.PI/2,tau*(lost||saved?1:1-t/this.engine.duration)-Math.PI/2);c.stroke()
      c.beginPath();c.moveTo(x-4,y)
      if(marked||saved)c.lineTo(x-1,y+3)
      c.lineTo(x+4,y-(marked||saved?4:0))
      if(!marked&&!saved&&!lost){c.moveTo(x,y-4);c.lineTo(x,y+4)}
      c.stroke()
    }
    // A single label owns the foreground. Unit inspection takes precedence.
    const unit=this.highlightUntil>t?this.units[this.selected]:undefined
    if(unit||target){
      const x=left+scale*(unit?X(unit.x,unit.y):target!.x)
      const y=top+scale*(unit?Y(unit.x,unit.y):target!.y)
      let bx=4,by=86,fewest=Infinity
      // Try either side and above/below before covering another SOS marker.
      for(let i=0;i<4;i++){
        const leftEdge=Math.max(4,Math.min(cam.width-190,x+(i%2?-208:22)))
        const topEdge=Math.max(86,Math.min(cam.height-44,y+(i<2?-46:12)))
        let collisions=0
        for(let j=0;j<this.calls.length;j++){
          const call=this.calls[j],dx=left+scale*call.x-leftEdge,dy=top+scale*call.y-topEdge
          if(call.ward&&dx>-18&&dx<204&&dy>-18&&dy<54)collisions++
        }
        if(collisions<fewest){fewest=collisions;bx=leftEdge;by=topEdge}
        if(!fewest)break
      }
      c.fillStyle='#051322ef';c.fillRect(bx,by,186,unit?22:36)
      c.fillStyle=unit?'#ccf6ff':tapped?'#75ffbe':'#ffd18b'
      c.fillText(unit?this.tooltip:target!.label+'.',bx+7,by+15)
      if(!unit)c.fillText(tapped?'SUTRA-9 had no record.':'TAP SOS',bx+7,by+29)
    }
    c.restore()
  }
}
