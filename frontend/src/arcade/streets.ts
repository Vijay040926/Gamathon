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
  const cars=Array.from({length:max.traffic},(_,i)=>{
    const cell=roads[Math.floor(rand()*roads.length)]
    return {cell,next:cell,prev:cell,f:1,kind:i%4,edge:0,speed:1.6+rand()*2}
  })
  const people=Array.from({length:max.crowds},(_,i)=>{
    const b=i%2&&roofs.length?roofs[Math.floor(rand()*roofs.length)]:null
    const cell=east[Math.floor(rand()*east.length)]
    return {a:b?b.x+b.w/2:x(cell)+.1,b:b?b.y+b.d/2:y(cell)+.1,z:b?b.top:0,phase:rand()*6}
  })
  const spray=Array.from({length:max.spray},()=>({tick:-100,a:0,b:0,dx:0,dy:0}))
  const offsets=[1,-1,128,-128],options=new Int32Array(4)
  const flicker=Float32Array.from({length:128},rand)
  let tick=-1,horn=-100,splash=-100,index=0
  function advance(cap:typeof max,sound:boolean,cam:Camera){
    for(let i=0;F.visual.ambientTraffic&&F.ambientTraffic&&i<cap.traffic;i++){
      const car=cars[i],p=car.cell
      if(car.f>=1){
        let n=0
        for(const d of offsets){
          const q=p+d
          if(q!==car.prev&&s.roads.mask[q]&&distance(p,q)===1&&!s.roads.closed.has(q))options[n++]=q
        }
        car.next=n?options[Math.floor(rand()*n)]:car.prev
        car.f=0
      }
      let yieldToCrew=false
      for(const u of s.units){
        if(u.state==='idle'||distance(p,u.cell)>(u.green>s.tick?POWER.traffic:6))continue
        if(Math.abs(car.next-p)===1?y(p)===y(u.cell):x(p)===x(u.cell))yieldToCrew=true
      }
      if(yieldToCrew&&!car.edge&&sound&&tick-horn>=1.5*HZ&&rand()<.3){
        horn=tick
        const d=Math.hypot(cam.left+cam.scale*X(x(p),y(p))-cam.width/2,cam.top+cam.scale*Y(x(p),y(p))-cam.height/2)
        audio.honk(.065/(1+d/180))
      }
      car.edge=Math.max(0,Math.min(1,car.edge+(yieldToCrew?.2:-.12)))
      car.f+=car.speed*(1-car.edge)/HZ
      if(car.f>=1){car.prev=p;car.cell=car.next}
    }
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
  return (low:Brush,c:Brush,cam:Camera,tier:number,sound:boolean,reduced:boolean,flash:boolean)=>{
    const cap=QUALITY[tier]
    while(tick<s.tick){tick++;advance(cap,sound,cam)}
    low.save();low.globalAlpha=.64
    for(let i=0;F.visual.ambientTraffic&&F.ambientTraffic&&i<cap.traffic;i++){
      const m=cars[i],a=x(m.cell)+.5,b=y(m.cell)+.5,dx=x(m.next)-x(m.cell),dy=y(m.next)-y(m.cell)
      const u=X(a,b),v=Y(a,b),len=m.kind===2?2.3:m.kind===1?1.6:1.1
      if(u*cam.scale+cam.left < -3*cam.scale||u*cam.scale+cam.left>cam.width+3*cam.scale||
         v*cam.scale+cam.top < -3*cam.scale||v*cam.scale+cam.top>cam.height+3*cam.scale)continue
      low.save();low.translate(u,v);low.rotate(Math.atan2(Y(a+dx,b+dy)-v,X(a+dx,b+dy)-u))
      low.translate(m.f%1-len/2,m.edge*.48-.42)
      if(m.kind===3){low.translate(0,.2);low.scale(.84,.5)}
      low.fillStyle='#101c29';low.fillRect(0,.16,len,.9)
      low.fillStyle=colors[m.kind];low.fillRect(0,0,len,.8)
      low.fillStyle=m.kind?'#25364a':'#224739';low.fillRect(.12,.08,len-.38,.63)
      low.fillStyle='#ebd9a0';low.fillRect(len-.14,.12,.14,.21);low.fillRect(len-.14,.53,.14,.21)
      if(m.kind===2){
        low.fillStyle='#87aeb7'
        for(let window=0;window<4;window++)low.fillRect(.2+window*.45,.1,.22,.56)
      }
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
