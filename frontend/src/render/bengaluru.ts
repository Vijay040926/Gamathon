import type {Point,Grid} from '../types/api'
import type {Trajectory} from '../engine/replay'
import type {Brush} from './city'
import {projectX as X,projectY as Y,type Camera} from './projection.ts'
import {priorityView} from './lens.ts'
import {scanRadius} from '../game/state.ts'

export function anomalies(data:Trajectory){
  const ai=priorityView(data.priority_grid),truth=priorityView(data.true_risk_grid)
  if(!ai||!truth)return []
  const items=[]
  for(let y=2;y<128;y+=4)for(let x=2;x<128;x+=4){
    const a=ai.at(x,y),t=truth.at(x,y)
    if(a===null||t===null||Math.abs(a-t)<.25*255)continue
    const delta=Math.abs(a-t)/255
    const count=data.incidents.filter(([u,v])=>(u-x)**2+(v-y)**2<=100).length
    const wet=data.flood_grid?.[y>>2]?.[x>>2]>=128
    const label='AI '+Math.round(a/2.55)+'%  \u2192  REALITY '+Math.round(t/2.55)+'%'
    const detail=(wet?'FLOODED / ':'')+count+' SOS WITHIN 10 TILES'
    items.push({x:X(x,y),y:Y(x,y),delta,label,detail})
  }
  const chosen:typeof items=[]
  for(const p of items.sort((a,b)=>b.delta-a.delta)){
    if(chosen.every(q=>Math.hypot(q.x-p.x,q.y-p.y)>12))chosen.push(p)
    if(chosen.length===9)break
  }
  return chosen
}

export function compare(c:Brush,cam:Camera,items:ReturnType<typeof anomalies>,time:number){
  c.save()
  let last=-1000,shown=0
  for(const p of items){
    const x=cam.left+p.x*cam.scale,y=cam.top+p.y*cam.scale
    if(x<0||y<0||x>cam.width||y>cam.height)continue
    const radius=9+16*p.delta+Math.sin(3*time)*2
    c.strokeStyle='#ffac54';c.lineWidth=2
    c.beginPath();c.arc(x,y,radius,0,Math.PI*2);c.stroke()
    if(shown>=2||cam.width<210||cam.height<180)continue
    const left=Math.max(6,Math.min(cam.width-192,x-93))
    const top=Math.max(82,Math.min(cam.height-53,y-radius-43))
    if(Math.abs(top-last)<48)continue
    shown++;last=top
    c.beginPath();c.moveTo(left+93,top+18);c.lineTo(x,y);c.stroke()
    c.fillStyle='#071220f5';c.fillRect(left,top,186,40)
    c.fillStyle='#ffc277';c.fillRect(left,top,3,40)
    c.font='bold 11px monospace';c.fillText(p.label,left+9,top+16)
    c.fillStyle='#e2f6ff';c.font='10px monospace';c.fillText(p.detail,left+9,top+31)
  }
  c.restore()
}

// Paint the lake margin and metro viaduct once, in the projected grid plane.
export function landmarks(c:Brush){
  for(let y=77;y<95;y++)for(let x=53;x<64;x++){
    const d=((x-58)/5.5)**2+((y-86)/9)**2
    if(d>1)continue
    c.fillStyle=d>.72?'#246057':'#104866'
    c.fillRect(x,y,1.04,1.04)
    if((x+y)%3===0){c.fillStyle='#4eabbd';c.fillRect(x,y+.4,.8,.14)}
  }
  for(let y=4;y<128;y+=8){
    c.fillStyle='#405670';c.fillRect(50,y,1.2,2.6)
    c.fillStyle='#a6bdc9';c.fillRect(50,y,.34,2.6)
    c.fillStyle='#657591';c.fillRect(49,y-1,3,1.2)
  }
  c.fillStyle='#35455f';c.fillRect(49.4,1,2.2,124)
  c.fillStyle='#b087f3';c.fillRect(49.4,1,.23,124)
  c.fillStyle='#9baec1';c.fillRect(51.3,1,.17,124)
}

export function traffic(c:Brush,time:number,scale:number){
  c.save()
  for(let i=0;i<6;i++){
    const x=2+((time*(2.2+i*.31)+i*19)%57),y=i%2?25:97
    c.save();c.translate(X(x,y),Y(x,y));c.scale(1/scale,1/scale)
    c.fillStyle='#031320';c.fillRect(-6,-4,12,9)
    c.fillStyle='#00a85b';c.fillRect(-5,0,10,4)
    c.fillStyle='#ffd43e';c.fillRect(-6,-5,9,6);c.fillRect(3,-3,2,4)
    c.fillStyle='#fceeb1';c.fillRect(5,0,2,2);c.restore()
  }
  c.restore()
}

export function medical(c:Brush,x:number,y:number,scale:number){
  c.save();c.translate(X(x,y),Y(x,y,4));c.scale(1/scale,1/scale)
  c.fillStyle='#00ffb828';c.fillRect(-11,-11,22,22)
  c.fillStyle='#03282c';c.fillRect(-8,-8,16,16)
  c.fillStyle='#73ffce';c.fillRect(-6,-2,12,4);c.fillRect(-2,-6,4,12)
  c.restore()
}

export function drone(c:Brush,point:Point,data:Trajectory,elapsed:number,scale:number,reduced:boolean,gaps?:Grid){
  const t=reduced?1:Math.min(1,elapsed/1500),a=t*t*(3-2*t)
  const x=50+(point[0]+.5-50)*a,y=24+(point[1]+.5-24)*a
  const u=X(x,y),v=Y(x,y),z=28/scale
  c.save()
  c.fillStyle='#62ffcf44'
  c.beginPath();c.moveTo(u,v-z);c.lineTo(u-4,v);c.lineTo(u+4,v);c.fill()
  if(t===1){
    c.beginPath()
    for(let i=0;i<=48;i++){
      const theta=i*Math.PI/24,b=x+scanRadius*Math.cos(theta),d=y+scanRadius*Math.sin(theta)
      c.lineTo(X(b,d),Y(b,d))
    }
    c.strokeStyle='#6fffd5';c.lineWidth=1.5/scale;c.fillStyle='#55ffc321';c.fill();c.stroke()
    // Crosses mark originally unobserved 4x4 sensor cells inside the scan.
    if(gaps){
      c.fillStyle='#96fff6'
      for(let gy=2;gy<128;gy+=4)for(let gx=66;gx<128;gx+=4){
        if(gaps[gy>>2]?.[gx>>2]!==0||(gx-x)**2+(gy-y)**2>scanRadius**2)continue
        const sx=X(gx,gy),sy=Y(gx,gy)
        c.fillRect(sx-.5,sy-.12,1,.24);c.fillRect(sx-.12,sy-.5,.24,1)
      }
    }
    for(const [gx,gy] of data.incidents){
      if(gx<64||(gx-point[0])**2+(gy-point[1])**2>scanRadius**2)continue
      c.beginPath();c.arc(X(gx+.5,gy+.5),Y(gx+.5,gy+.5),9/scale,0,2*Math.PI);c.stroke()
    }
  }
  c.translate(u,v-z);c.scale(1/scale,1/scale)
  c.fillStyle='#081b2c';c.fillRect(-12,-6,24,12)
  c.fillStyle='#d6fcff';c.fillRect(-6,-5,12,10)
  c.fillStyle='#00cca0';c.fillRect(-3,0,6,5)
  for(let i=0;i<4;i++){
    const rx=i%2?11:-11,ry=i<2?-7:7
    c.fillStyle='#49e9ff';c.fillRect(rx-2,ry-2,4,4)
    const blade=reduced?6:4+3*Math.sin(elapsed*.04)
    c.fillStyle='#f6ffff';c.fillRect(rx-blade,ry-1,blade*2,2)
  }
  c.restore()
}
