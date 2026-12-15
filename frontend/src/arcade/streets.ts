import type {EffectProfile} from './profile'
import {POWER,FEATURES as F,QUALITY,HZ} from './config'
import {mulberry32,visible,type Sim} from './sim'
import {distance,x,y} from './roads'
import {projectX as X,projectY as Y,type Camera} from '../render/projection'
import type {Brush,bakeCity} from '../render/city'
import {audio} from '../audio/engine'

export function obscured(s:Sim,a:number,b:number){
  for(const p of s.patches)if(Math.hypot(x(p.cell)-a,y(p.cell)-b)<=p.radius)return true
  return false
}
const colors=['#ad8542','#638092','#568985','#9882a1']
export function streets(s:Sim,city:ReturnType<typeof bakeCity>,profile?:EffectProfile){
  const rand=mulberry32(s.seed+':fx'),max=QUALITY[2]
  const roads=s.roads.cells,east=roads.filter(c=>x(c)>=64)
  const roofs=city.boxes?.filter(b=>b.x>=64)??[]
  const people=Array.from({length:max.crowds},(_,i)=>{
    const b=i%2&&roofs.length?roofs[Math.floor(rand()*roofs.length)]:null
    const cell=east[Math.floor(rand()*east.length)]
    return {a:b?b.x+b.w/2:x(cell)+.1,b:b?b.y+b.d/2:y(cell)+.1,z:b?b.top:0,phase:rand()*6}
  })
  const spray=Array.from({length:max.spray},()=>({tick:-100,a:0,b:0,dx:0,dy:0}))
  const flicker=Float32Array.from({length:128},rand)
  let tick=-1,horn=-100,splash=-100,index=0
  function advance(cap:typeof max,sound:boolean){
    if(F.visual.ripples&&F.wakes&&tick%3===0)for(const u of s.units){
      if(!s.roads.wet.has(u.cell)||(u.px===u.lastX&&u.py===u.lastY))continue
      if(sound&&tick-splash>HZ/2){audio.splash();splash=tick}
      for(let i=0;i<3;i++){
        const p=spray[index++%cap.spray]
        p.tick=tick;p.a=u.lastX+.5;p.b=u.lastY+.5
        p.dx=(u.lastX-u.px)*(u.tires>s.tick?POWER.traffic:6)+rand()*2-1;p.dy=(u.lastY-u.py)*(u.tires>s.tick?POWER.traffic:6)+rand()*2-1
      }
    }
  }
  function figure(c:Brush,a:number,b:number,z:number,angle:number){
    if(obscured(s,a,b))return
    const u=X(a,b),v=Y(a,b,z)-.6
    if(z===0){
      c.beginPath();c.arc(u,v,.44,Math.PI,Math.PI*2);c.fillStyle='#7795a1';c.fill()
    }
    c.fillStyle='#948878';c.fillRect(u-.16,v,.32,.65)
    c.fillStyle='#e0bd91';c.fillRect(u-.15,v-.25,.3,.3)
    c.save();c.translate(u,v);c.rotate(angle)
    c.beginPath();c.moveTo(0,0);c.lineTo(2.6,-.35);c.lineTo(2.6,.35);c.fillStyle='#ffe29b42';c.fill()
    c.restore()
  }
  return (low:Brush,c:Brush,cam:Camera,tier:number,sound:boolean,reduced:boolean,flash:boolean,cars:import("../render3d/world").FX["cars"])=>{
    const cap=QUALITY[tier]
    while(tick<s.tick){tick++;advance(cap,sound)}
    low.save();low.globalAlpha=.64
    for(const m of cars){
      if(!m.show)continue
      const a=m.x,b=m.y,u=X(a,b),v=Y(a,b)
      if(m.edge>.1&&sound&&tick-horn>HZ*2){
        horn=tick
        const d=Math.hypot(cam.left+cam.scale*u-cam.width/2,cam.top+cam.scale*v-cam.height/2)
        audio.honk(.065/(1+d/180))
      }
      const rick=m.kind===0,len=rick?1.45:1.95
      low.save();low.translate(u,v)
      low.rotate(Math.atan2(Y(a+Math.cos(m.angle),b+Math.sin(m.angle))-v,X(a+Math.cos(m.angle),b+Math.sin(m.angle))-u))
      low.translate(-len/2,-.42)
      low.fillStyle='#071522'
      for(const side of [-.13,.68]){
        low.fillRect(.15,side,.38,.28)
        if(!rick)low.fillRect(len-.5,side,.38,.28)
      }
      if(rick)low.fillRect(len-.24,.28,.42,.28)
      low.fillStyle=rick?'#259c58':colors[m.kind];low.fillRect(0,0,len,.84)
      low.fillStyle=rick?'#ffce38':'#a8cbdb';low.fillRect(len-.6,.05,.48,.73)
      low.fillStyle=rick?'#10121b':'#244156';low.fillRect(.08,.08,len-.71,.67)
      low.fillStyle='#ebd9a0';low.fillRect(len-.14,.12,.14,.21);low.fillRect(len-.14,.53,.14,.21)
      if(m.edge>.08&&(reduced||tick%12<6)){
        low.fillStyle='#ffd56b'
        low.fillRect(-.06,0,.21,.22);low.fillRect(-.06,.58,.21,.22)
      }
      low.restore()
    }
    profile?.begin()
    for(let i=0;F.visual.ripples&&F.wakes&&i<cap.spray;i++){
      const p=spray[i],f=(tick-p.tick)/14
      if(f>=1)continue
      const u=X(p.a,p.b),v=Y(p.a,p.b)
      const margin=cam.scale*12
      if(u*cam.scale+cam.left < -margin||u*cam.scale+cam.left>cam.width+margin||
         v*cam.scale+cam.top < -margin||v*cam.scale+cam.top>cam.height+margin)continue
      low.globalAlpha=(1-f)*.65
      if(i%3===0){low.beginPath();low.ellipse(u,v,1+3*f,.5+1.5*f,0,0,Math.PI*2);low.strokeStyle='#93d8ff';low.lineWidth=.13;low.stroke()}
      else if(!reduced){low.fillStyle='#caf5ff';low.fillRect(u+p.dx*f,v+p.dy*f-Math.sin(Math.PI*f),.24,.24)}
    }
    profile?.mark('ripples')
    low.restore()
    c.save()
    if(F.brownout&&(s.offline>=0||flash)){
      c.globalAlpha=reduced?.26:.14+.32*flicker[(tick>>1)%128]
      c.fillStyle='#01091c';c.fillRect(0,0,cam.width,cam.height);c.globalAlpha=1
      if(s.offline>=0){
        const u=cam.left+cam.scale*X(x(s.offline),y(s.offline)),v=cam.top+cam.scale*Y(x(s.offline),y(s.offline))
        c.fillStyle='#0b1124';c.fillRect(u-22,v-27,44,29)
        c.fillStyle=reduced||flicker[tick%128]>.35?'#ff604d':'#793a40';c.fillRect(u-4,v-30,8,4)
      }
    }
    if(F.visual.crowds&&F.crowds){
      c.translate(cam.left,cam.top);c.scale(cam.scale,cam.scale);c.globalAlpha=.62
      const t=reduced?0:tick/HZ
      for(let i=0;i<cap.crowds;i++){
        const p=people[i];figure(c,p.a,p.b,p.z,p.phase+.45*Math.sin(t+p.phase))
      }
      for(const p of s.active){
        if(p.state!=='open'&&p.state!=='assigned')continue
        if(!visible(s,p)||obscured(s,x(p.cell),y(p.cell)))continue
        let near=s.units[0]
        for(const u of s.units)if(distance(p.cell,u.cell)<distance(p.cell,near.cell))near=u
        const a=x(p.cell),b=y(p.cell)
        const angle=Math.atan2(Y(near.px,near.py)-Y(a,b),X(near.px,near.py)-X(a,b))
        for(let i=0;i<3;i++)figure(c,a+i*.6,b+2,0,angle+.32*Math.sin(t*4+i))
      }
    }
    c.restore()
  }
}
