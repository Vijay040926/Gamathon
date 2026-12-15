import type {EffectProfile} from './profile'
import {FEATURES,QUALITY} from './config'
import {mulberry32,type Sim} from './sim'
import {x,y} from './roads'
import {skew,slope,depth,projectX as X,projectY as Y,type Camera} from '../render/projection'
import type {Brush,bakeCity} from '../render/city'

export function glow(s:Sim,cam:Camera,city:ReturnType<typeof bakeCity>,profile?:EffectProfile){
  const random=mulberry32(s.seed+':fx')
  const lamps=(city.lamps??[]).map(cell=>({cell,order:random()})).sort((a,b)=>a.order-b.order)
  const noise=Float32Array.from({length:128},(_,i)=>.95+.09*Math.sin(i*Math.PI/16)+.05*random())
  const panes=(city.boxes??[]).filter(b=>b.x>=64&&random()<.055).map(b=>({...b,phase:random()*6.28,rate:.46+random()*.46}))
  // Cache projected faces once. A flash high on the left illuminates roofs
  // and casts a cool shadow on the east-facing walls.
  const roofs=typeof Path2D==='undefined'?null:new Path2D()
  const walls=roofs?new Path2D():null
  if(roofs&&walls)for(const p of city.boxes??[]){
    const a=X(p.x,p.y),b=Y(p.x,p.y,p.top)
    const r=a+p.w,v=b+slope*p.w,dx=-skew*p.d,dy=depth*p.d,h=p.top-p.z
    roofs.moveTo(a,b);roofs.lineTo(r,v);roofs.lineTo(r+dx,v+dy);roofs.lineTo(a+dx,b+dy);roofs.closePath()
    walls.moveTo(r,v);walls.lineTo(r+dx,v+dy);walls.lineTo(r+dx,v+dy+h);walls.lineTo(r,v+h);walls.closePath()
  }
  const layer=document.createElement('canvas'),g=layer.getContext('2d')!
  const bulbs=['#fff1bc','#fc3150','#368aff','#ba88ff','#49efff','#ffa044','#c6deff'].map((color,index)=>{
    const size=index===6?256:index===5?32:64
    const b=document.createElement('canvas')
    b.width=b.height=size
    const ctx=b.getContext('2d')!,fill=ctx.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2)
    fill.addColorStop(0,color);fill.addColorStop(.42,color+'50');fill.addColorStop(1,color+'00')
    ctx.fillStyle=fill;ctx.fillRect(0,0,size,size)
    return b
  })
  function spot(i:number,a:number,b:number,w:number,h:number,alpha:number){
    if(a+w<0||b+h<0||a-w>cam.width||b-h>cam.height)return
    g.globalAlpha=alpha;g.drawImage(bulbs[i],a-w,b-h,2*w,2*h)
  }
  return (c:Brush,t:number,tier:number,reduced:boolean,flash:number,poses:Float64Array,relight:(layer:Brush)=>void)=>{
    const k=tier?.5:.35,f=FEATURES.visual,z=cam.scale,l=cam.left,d=cam.top
    if(!FEATURES.windowRelight&&!flash&&!f.windowGlow&&!f.metroPulse&&!f.wetLight&&!f.lightbarBloom)return
    profile?.begin()
    const w=Math.ceil(cam.width*k),h=Math.ceil(cam.height*k)
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,cam.width+4,cam.height+4)
    g.globalCompositeOperation='lighter'
    profile?.mark('light layer')
    relight(g)
    profile?.mark('relight')
    if(f.windowGlow){
      let n=0
      for(const p of panes){
        const a=l+z*X(p.x+.3,p.y+p.d),b=d+z*(Y(p.x+.3,p.y+p.d,p.top)+.5)
        if(a<0||a>cam.width||b<0||b>cam.height)continue
        spot(5,a,b,8,7,.23+(reduced?0:.035*Math.sin(t*p.rate+p.phase)))
        if(++n>=QUALITY[tier].windows)break
      }
    }
    profile?.mark('windowGlow')
    const phase=reduced?0:Math.floor(t*18)
    if(f.wetLight){
      let count=0
      for(const lamp of lamps){
        const p=lamp.cell,a=l+z*X(x(p)+.4,y(p)+.4),b=d+z*Y(x(p)+.4,y(p)+.4)
        if(a<-4||b<-24||a>cam.width+4||b>cam.height)continue
        spot(0,a,b+7,3,14,.18*noise[(p+phase)&127])
        if(++count===QUALITY[tier].lamps)break
      }
    }
    profile?.mark('wetLight')
    if(f.metroPulse){
      g.save();g.strokeStyle='#6bdcff';g.lineWidth=3;g.globalAlpha=.11
      g.beginPath();g.moveTo(l+z*X(50.5,1),d+z*Y(50.5,1))
      g.lineTo(l+z*X(50.5,125),d+z*Y(50.5,125));g.stroke();g.restore()
      const v=1+(reduced?48:t*5%124)
      for(let j=0;j<8&&v>j;j++)spot(4,l+z*X(50.5,v-j),d+z*Y(50.5,v-j),9,10,.36-j*.045)
    }
    profile?.mark('metroPulse')
    for(let i=0;i<poses.length;i+=4){
      const a=poses[i],b=poses[i+1]
      if(a<-90||b<-90||a>cam.width+90||b>cam.height+90)continue
      if(f.lightbarBloom)spot(reduced?3:1+poses[i+3],a,b,36,25,.72)
      profile?.mark('lightbarBloom')
      if(f.wetLight){
        g.save();g.translate(a,b+4);g.rotate(poses[i+2])
        g.globalAlpha=.39*noise[(phase+i*7)&127];g.drawImage(bulbs[0],9,-6,66,13)
        g.globalAlpha=.16;g.drawImage(bulbs[0],16,-1,47,4);g.restore()
      }
      profile?.mark('wetLight')
    }
    if(flash){
      spot(6,cam.width*.29,0,cam.width*1.2,cam.height*.88,flash)
      if(roofs&&walls){
        g.save();g.translate(l,d);g.scale(z,z);g.globalAlpha=flash*.62
        g.fillStyle='#bfe5ff';g.fill(roofs);g.restore()
        // Subtractive shadows go directly on the city, before the additive pass.
        c.save();c.translate(l,d);c.scale(z,z);c.globalAlpha=flash*.86
        c.fillStyle='#031128';c.fill(walls);c.restore()
      }
    }
    profile?.mark('skylineLightning')
    c.save();c.globalCompositeOperation='lighter';c.drawImage(layer,0,0,cam.width,cam.height);c.restore()
    profile?.mark('light layer')
  }
}
