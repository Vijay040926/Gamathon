import {FEATURES,QUALITY} from './config'
import {mulberry32,type Sim} from './sim'
import {x,y} from './roads'
import {projectX as X,projectY as Y,type Camera} from '../render/projection'
import type {Brush,bakeCity} from '../render/city'

export function glow(s:Sim,cam:Camera,city:ReturnType<typeof bakeCity>){
  const random=mulberry32(s.seed+':fx')
  const lamps=s.roads.cells.filter(p=>x(p)<64&&random()<.008)
  const panes=(city.boxes??[]).filter(b=>b.x>=64&&random()<.055)
  const layer=document.createElement('canvas'),g=layer.getContext('2d')!
  const bulbs=['#fff1bc','#fc3150','#368aff','#ba88ff','#49efff','#ffa044','#c6deff'].map(color=>{
    const b=document.createElement('canvas')
    b.width=b.height=64
    const ctx=b.getContext('2d')!,fill=ctx.createRadialGradient(32,32,0,32,32,32)
    fill.addColorStop(0,color);fill.addColorStop(.42,color+'50');fill.addColorStop(1,color+'00')
    ctx.fillStyle=fill;ctx.fillRect(0,0,64,64)
    return b
  })
  function spot(i:number,a:number,b:number,w:number,h:number,alpha:number){
    if(a+w<0||b+h<0||a-w>cam.width||b-h>cam.height)return
    g.globalAlpha=alpha;g.drawImage(bulbs[i],a-w,b-h,2*w,2*h)
  }
  return (c:Brush,t:number,tier:number,reduced:boolean,flash:number)=>{
    const k=tier?.5:.35,f=FEATURES.visual,z=cam.scale,l=cam.left,d=cam.top
    if(!flash&&!f.windowGlow&&!f.metroPulse&&!f.wetLight&&!f.lightbarBloom)return
    const w=Math.ceil(cam.width*k),h=Math.ceil(cam.height*k)
    if(layer.width!==w||layer.height!==h){layer.width=w;layer.height=h}
    g.setTransform(k,0,0,k,0,0);g.clearRect(0,0,cam.width+4,cam.height+4)
    g.globalCompositeOperation='lighter'
    if(f.windowGlow){
      let n=0
      for(const p of panes){
        const a=l+z*X(p.x+.3,p.y+p.d),b=d+z*(Y(p.x+.3,p.y+p.d,p.top)+.5)
        if(a<0||a>cam.width||b<0||b>cam.height)continue
        spot(5,a,b,8,7,.23+(reduced?0:.035*Math.sin(t*.8+p.x)))
        if(++n>=QUALITY[tier].windows)break
      }
    }
    if(f.wetLight)for(const p of lamps)spot(0,l+z*X(x(p),y(p)),d+z*Y(x(p),y(p)),3,15,.16)
    if(f.metroPulse){
      const v=1+(reduced?48:t*5%124)
      for(let j=0;j<8&&v>j;j++)spot(4,l+z*X(50.5,v-j),d+z*Y(50.5,v-j),9,10,.36-j*.045)
    }
    for(const u of s.units){
      const a=l+z*X(u.px+.5,u.py+.5),b=d+z*Y(u.px+.5,u.py+.5)
      if(f.lightbarBloom)spot(reduced?3:1+Math.floor(t*6)%2,a,b,36,25,.72)
      const p=u.path[u.pathIndex+1]
      if(f.wetLight&&p!==undefined&&a>-50&&b>-50&&a<cam.width+50&&b<cam.height+50){
        g.save();g.translate(a,b+4);g.rotate(Math.atan2(d+z*Y(x(p)+.5,y(p)+.5)-b,l+z*X(x(p)+.5,y(p)+.5)-a))
        g.globalAlpha=.42;g.drawImage(bulbs[0],4,-6,48,12);g.restore()
      }
    }
    if(flash){
      spot(6,cam.width*.5,0,cam.width,cam.height,flash)
      c.save();c.globalAlpha=flash*.6;c.fillStyle='#071232'
      for(const p of city.boxes??[]){
        const a=l+z*X(p.x,p.y+p.d),b=d+z*Y(p.x,p.y+p.d,p.top)
        if(a<0||a>cam.width||b<0||b>cam.height)continue
        c.fillRect(a,b,z*p.w,z*(p.top-p.z))
        spot(6,a+z*p.w/2,b-2,z*p.w,z*.9,flash*.55)
      }
      c.restore()
    }
    c.save();c.globalCompositeOperation='lighter';c.drawImage(layer,0,0,cam.width,cam.height);c.restore()
  }
}
