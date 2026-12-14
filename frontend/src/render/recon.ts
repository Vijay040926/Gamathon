import { type Camera, projectX, projectY, slope, skew, depth } from './projection.ts'
import type { ReplayEngine, Trajectory } from '../engine/replay'
import { intersection } from '../game/input.ts'
import { audio } from '../audio/engine.ts'
import type { Pins } from '../game/state'

export const radarCells=6
export const maxSignals=10
export type Scan={logged:number[];log:(id:number)=>void}
type Brush=CanvasRenderingContext2D

export function signals(data:Trajectory,replay:ReplayEngine){
  return data.incidents.flatMap(([x,y],id)=>x<64?[]:[{
    x:x+.5,y:y+.5,id,end:replay.servedAt.get(y*128+x)??data.budget_ticks,
    rescued:replay.servedAt.has(y*128+x),seen:false
  }]).sort((a,b)=>Number(a.rescued)-Number(b.rescued)||b.end-a.end||a.id-b.id).slice(0,maxSignals)
}

export class Radar {
  x=-10000
  y=-10000
  readonly rings
  constructor(data:Trajectory,replay:ReplayEngine){this.rings=signals(data,replay)}
  move(e:PointerEvent){this.x=e.offsetX;this.y=e.offsetY}
  hit(cam:Camera,tick:number,scan:Scan){
    if(scan.logged.length>=3)return
    let best=Math.min(16,radarCells*cam.scale),id=-1
    for(const r of this.rings){
      const p=cam.project(r.x,r.y),d=Math.hypot(this.x-p.x,this.y-p.y)
      if(d<=best&&tick<r.end&&!scan.logged.includes(r.id)){id=r.id;best=d}
    }
    if(id>=0){audio.success();scan.log(id)}
  }
  draw(c:Brush,cam:Camera,tick:number,time:number,scan:Scan){
    const radius=radarCells*cam.scale
    c.save()
    c.beginPath()
    for(const [x,y] of [[64,0],[128,0],[128,128],[64,128]]){
      const p=cam.project(x,y)
      c.lineTo(p.x,p.y)
    }
    c.closePath();c.clip()
    c.fillStyle='#22150ff0'
    c.beginPath();c.rect(0,0,cam.width,cam.height)
    c.moveTo(this.x+radius,this.y);c.arc(this.x,this.y,radius,0,Math.PI*2)
    c.fill('evenodd')
    c.restore()
    c.save()
    c.strokeStyle='#59ffdb';c.fillStyle='#4bffdb32';c.lineWidth=1.5
    c.beginPath();c.arc(this.x,this.y,radius,0,Math.PI*2);c.fill();c.stroke()
    c.beginPath();c.moveTo(this.x,this.y)
    c.lineTo(this.x+radius*Math.cos(time*4),this.y+radius*Math.sin(time*4));c.stroke()
    let labelY=-100,labels=0
    for(const r of this.rings){
      const p=cam.project(r.x,r.y),inside=Math.hypot(p.x-this.x,p.y-this.y)<=radius
      const logged=scan.logged.includes(r.id),closed=tick>=r.end
      if(inside&&!r.seen&&!closed){r.seen=true;audio.pin()}
      c.strokeStyle=logged?'#00ff95':closed?r.rescued?'#8badb7':'#ff3b5c':inside?'#fff4aa':'#ffb448'
      c.lineWidth=inside?2.5:1.5
      const size=logged||closed?7:6+(1-tick/r.end)*(6+2*Math.sin(time*5))
      if(!logged&&!closed&&scan.logged.length<3){
        const wave=(1+Math.sin(time*4))*.5
        c.save()
        c.strokeStyle='#ffa239';c.globalAlpha=.58-.34*wave
        c.beginPath();c.arc(p.x,p.y,size+3+wave*5,0,Math.PI*2);c.stroke()
        c.globalAlpha=1
        if(labels<2&&Math.abs(p.y-labelY)>46&&p.x>0&&p.x<cam.width&&p.y>62&&p.y<cam.height-17){
          const left=p.x+91<cam.width?p.x+19:p.x-91
          c.fillStyle='#331e0b';c.fillRect(left,p.y-9,72,18)
          c.fillStyle='#ffca80';c.font='bold 11px monospace';c.fillText('CLICK SOS',left+6,p.y+4)
          labelY=p.y;labels++
        }
        c.restore()
      }
      c.beginPath();c.arc(p.x,p.y,size,0,Math.PI*2);c.stroke()
      c.beginPath();c.moveTo(p.x-4,p.y)
      if(logged)c.lineTo(p.x-1,p.y+3)
      c.lineTo(p.x+4,p.y-(logged?4:0));c.stroke()
      if(!closed&&!logged){c.beginPath();c.moveTo(p.x,p.y-4);c.lineTo(p.x,p.y+4);c.stroke()}
    }
    c.restore()
  }
}

export function junctions(roads:number[][]){
  const dots=new Path2D()
  for(let y=0;y<128;y++)for(let x=64;x<128;x++)if(intersection(roads,x,y))
    dots.rect(x+.21,y+.21,.58,.58)
  return dots
}
export function beaconLight(c:Brush,dots:Path2D,pins:Pins,showJunctions=true){
  c.save()
  c.transform(1,slope,-skew,depth,projectX(0,0),projectY(0,0))
  if(showJunctions){c.fillStyle='#64f5ff';c.fill(dots)}
  c.beginPath();c.rect(64,0,64,128);c.clip()
  for(const p of pins)if(p){
    const x=p[0]+.5,y=p[1]+.5
    const glow=c.createRadialGradient(x,y,0,x,y,12)
    glow.addColorStop(0,'#00ffafdd');glow.addColorStop(1,'#00ffaf00')
    c.fillStyle=glow;c.fillRect(x-12,y-12,24,24)
  }
  c.restore()
}

const dash=[7,6]
export function wardGuide(c:Brush,cam:Camera){
  c.save()
  c.beginPath()
  for(const [x,y] of [[64,0],[128,0],[128,128],[64,128]]){
    const p=cam.project(x,y)
    c.lineTo(p.x,p.y)
  }
  c.closePath()
  c.fillStyle='#ffac4d12';c.fill()
  c.setLineDash(dash);c.lineWidth=2;c.strokeStyle='#ffb55aba';c.stroke()
  const centre=cam.project(96,64)
  if(cam.width>160&&cam.project(128,0).x>0&&cam.project(64,128).x<cam.width){
    const x=Math.max(4,Math.min(cam.width-150,centre.x-73))
    const y=Math.min(cam.height-35,Math.max(50,centre.y-43))
    c.fillStyle='#27190ced';c.fillRect(x,y,146,23)
    c.fillStyle='#ffca81';c.font='bold 12px monospace';c.fillText('DROP BEACONS HERE',x+11,y+16)
  }
  c.restore()
}
