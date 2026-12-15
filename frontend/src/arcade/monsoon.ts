import type {EffectProfile} from './profile'
import {FEATURES,QUALITY} from './config'
import {mulberry32,type Sim} from './sim'
import {x,y} from './roads'
import type {Brush} from '../render/city'
import {projectX as X,projectY as Y,type Camera} from '../render/projection'

export function monsoon(s:Sim,cam:Camera,profile?:EffectProfile){
  const rand=mulberry32(s.seed+':fx')
  const drops=Float32Array.from({length:QUALITY[2].rain*3},rand)
  const storms=Float32Array.from({length:16},()=>8+rand()*12)
  const phases=Float32Array.from({length:QUALITY[2].rings},rand)
  const period=storms.reduce((a,b)=>a+b)
  const roads=s.roads.cells
  return (c:Brush,t:number,tier:number,rain:number,still:boolean)=>{
    const cap=QUALITY[tier],f=FEATURES.visual,w=cam.width,h=cam.height
    const wind=.24+.09*Math.sin(t*.55+drops[0]*6),time=still?0:t
    profile?.begin()
    c.save();c.strokeStyle='#b5deff'
    if(f.rainLayers)for(let j=0;j<3;j++){
      c.globalAlpha=(.13+j*.07)*rain;c.lineWidth=.55+j*.25;c.beginPath()
      for(let i=j*3;i<cap.rain*3*rain;i+=9){
        const len=(6+j*8)*(.7+drops[i]*.5)
        const b=(drops[i+1]+time*(.35+j*.44+drops[i]*.15))%1*(h+32)-30
        const a=(drops[i+2]*w-b*wind+w)%w
        c.moveTo(a,b);c.lineTo(a-len*wind,b+len)
      }
      c.stroke()
    }
    profile?.mark('rainLayers')
    c.lineWidth=1
    if(f.splashRings)for(let i=0;i<cap.rings*rain;i++){
      const cycle=time*1.5+drops[i],p=roads[(Math.floor(drops[i+1]*roads.length)+Math.floor(cycle)*73)%roads.length]
      if(s.roads.closed.has(p))continue
      const a=cam.left+cam.scale*X(x(p)+.5,y(p)+.5),b=cam.top+cam.scale*Y(x(p)+.5,y(p)+.5)
      if(a<0||a>w||b<0||b>h)continue
      const r=cycle%1
      c.globalAlpha=.28*(1-r);c.beginPath();c.ellipse(a,b,6*r,3*r,0,0,Math.PI*2);c.stroke()
    }
    profile?.mark('splashRings')
    if(f.ripples){
      let i=0
      for(const p of s.roads.wet){
        const a=cam.left+cam.scale*X(x(p)+.5,y(p)+.5),b=cam.top+cam.scale*Y(x(p)+.5,y(p)+.5)
        if(a<0||a>w||b<0||b>h)continue
        for(let j=0;j<2;j++){
          const r=(time*.43+phases[i]+j*.5)%1
          c.globalAlpha=.21*(1-r);c.beginPath();c.ellipse(a,b,11*r,5*r,0,0,Math.PI*2);c.stroke()
        }
        if(++i>=cap.rings)break
      }
    }
    c.restore()
    profile?.mark('ripples')
    let age=(t+period-storms[storms.length-1])%period
    for(const span of storms){if(age<span)break;age-=span}
    profile?.mark('skylineLightning')
    if(!f.skylineLightning||rain<=0||age>=(still?.3:.12))return 0
    return rain*(still?.09*Math.sin(Math.PI*age/.3):.32*Math.sin(Math.PI*age/.06)**2)
  }
}
