import {audio} from '../audio/engine'
import {skew,slope,depth,Camera,projectX as X,projectY as Y,worldHeight,worldWidth} from '../render/projection'
import {monsoon} from './monsoon'
import {arcadeRead,arcadeWrite,progress} from '../game/save'
import {ribbon} from './ribbon'
import {glow} from './glow'
import {Weather} from '../render/weather'
import type {bakeCity,Brush} from '../render/city'
import type {Trajectory} from '../engine/replay'
import {mulberry32,applyPlayerOrder,visible,lock,validChain,slots,HZ,step,waiting,type Sim,type Unit,type Call} from './sim.ts'
import {drawLens,lensTexture} from '../render/lens'
import {AI_VISIBILITY_THRESHOLD} from './autopilot'
import {x,y,value} from './roads.ts'

import {QUALITY,POWER,ROAD,HOSPITAL_BEDS,AUTO_FPS,AUTO_WINDOW_MS,FEATURES,DISPATCH,STORM,CAPACITY,HIJACK,tuning} from './config'
import {callers} from './callers'
import {lighting} from './lights'
import {streets} from './streets'
const names=['Arjun, trapped','Lakshmi, labour pains','Nisha, injured','Ravi, chest pain','Noor, stranded','Anil, breathless']
const tau=Math.PI*2
const dash=[6,5],solid:number[]=[]
export class View{
  sim:Sim
  paused=false
  reduced=false
  tape?:Sim['timeline']
  lab=false
  renderMs=0
  flight=-1
  ending=-1
  closeUps=0
  chosen='A1'
  tier=2
  quality=-1
  private duration=0
  private samples=0
  setQuality(choice:number){
    this.quality=choice
    this.tier=choice<0?2:choice
    this.duration=this.samples=0
    this.notify()
  }
  monitor(ms:number){
    if(this.quality>=0||this.paused||this.tier===0)return
    this.duration+=ms;this.samples++
    if(this.duration>=AUTO_WINDOW_MS){
      if(this.samples*1000/this.duration<AUTO_FPS)this.tier--
      this.duration=this.samples=0
    }
  }
  freezeWeather(t:string){this.weatherTime=t===''?undefined:+t}
  weatherTime?:number
  fps=0
  intensity:number
  renderOnly=false
  baseline=false
  notify=()=>{}
  before=()=>{}
  after=()=>{}
  frame=(_time:number)=>{void _time}
  constructor(sim:Sim,intensity:number){this.sim=sim;this.intensity=intensity}
}

export function mount(view:View,layers:Brush[],cam:Camera,data:Trajectory,cache:ReturnType<typeof bakeCity>,sprites:HTMLCanvasElement[]){
  const [back,low,buildings,c]=layers,top=c.canvas
  let texture:HTMLCanvasElement|null=null,grid=view.sim.grid
  const flyHeight=.06+.05*mulberry32(view.sim.seed+':fx')()
  const stormRandom=mulberry32(view.sim.seed+':fx')
  const ranges=new Float64Array(view.sim.units.length).fill(-1)
  const beds=new Float32Array(view.sim.roads.hospitals.length)
  let bedCursor=0,bedTick=0,rumble=Infinity,stormDistance=0,rotor=-1
  let clutch=-Infinity,lastClutch=-Infinity,focus=0
  const who=callers(view.sim.seed,view.sim.schedule)
  const storm=monsoon(view.sim,cam)
  const bloom=glow(view.sim,cam,cache)
  const illuminate=lighting(view.sim,cache)
  let street=streets(view.sim,cache),streetTick=-1
  const weather=new Weather(view.sim.city,data)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let lastWet=-1
  let dirty=true,dpr=1,frame=0,last=performance.now(),sample=last,frames=0,acc=0
  let selected:Unit|undefined,hover:Call|undefined,preview:number[]=[],goal=-1,anchor=-1
  let old:number[]=[],ghost=-1000,pulse:number[]=[],bounce=-1000
  let freeze=0,shake=-1000,loss=-1000,eventCursor=0,lastAudio=-100,flash=false
  let goldTime=-1000,goldIndex=0
  const goldRand=mulberry32(view.sim.seed+':fx')
  const gold=Array.from({length:QUALITY[2].gold},()=>({cell:0,time:-1000,vx:goldRand()*100-50,vy:40+goldRand()*80}))
  function celebrate(cell:number,now:number){
    goldTime=now
    const cap=QUALITY[view.tier].gold
    for(let i=0;i<(view.reduced?3:cap/2);i++){
      const p=gold[goldIndex++%cap]
      p.time=now;p.cell=cell
    }
  }
  const bursts:{cell:number;start:number;good:boolean;text:string}[]=[]
  const edge=c.createRadialGradient(0,0,.14,0,0,.69)
  edge.addColorStop(0,'#ff183000');edge.addColorStop(1,'#ff1842')
  function feedback(now:number){
    const s=view.sim
    while(eventCursor<s.timeline.length){
      const e=s.timeline[eventCursor++]
      if(e.event==='ability'){
        if(e.priority===2)audio.sonar()
        else if(e.priority===1)audio.splash()
        else audio.pin()
      }
      if(e.event==='blackout'||e.event==='wire')audio.crackle()
      if(e.event==='empty')audio.batteryLow()
      if(e.event==='unload')audio.unload()
      if(e.event==='warning')audio.alarm()
      if(e.event==='lock'||e.event==='hijacked'){
        const good=e.event==='lock'
        if(good)audio.clunk()
        bursts.push({cell:e.cell,start:now,good,text:good?'LOCKED':'− HIJACK '+s.suffered})
      }
      if(e.event==='surge'){shake=now;audio.thunder()}
      if(e.event!=='saved'&&e.event!=='lost')continue
      const good=e.event==='saved'
      if(!good&&!visible(s,s.schedule[e.id],pointer)){audio.flatline();view.notify();continue}
      const chainSave=good&&FEATURES.visual.dropoffJuice&&s.timeline[eventCursor-2]?.event==='saved'&&s.timeline[eventCursor-2].cell===e.cell
      if(chainSave&&bursts.at(-1)?.text==='+1 SAVED')bursts.pop()
      if(good&&FEATURES.visual.dropoffJuice&&!chainSave)celebrate(e.cell,now)
      bursts.push({cell:e.cell,start:now,good,text:chainSave?'2x CHAIN':good?'+1 SAVED':'-1 '+(FEATURES.ledger?who(e.id):names[e.id%names.length]).split(',')[0]})
      if(good){
        const remaining=s.schedule[e.id].deadlineTick-e.tick
        if(FEATURES.clutchSlowmo&&!view.reduced&&remaining>=0&&remaining<=HZ&&s.tick-lastClutch>=20*HZ){
          clutch=now;lastClutch=s.tick;focus=e.cell;view.closeUps++
          bursts[bursts.length-1].text='CLOSE ONE';audio.sting()
        }
        audio.success(s.streak)
        if(!view.reduced)freeze=now+70
      }else{
        audio.flatline();shake=loss=now
        if(!view.reduced&&!down){cam.zoomAt(sx(e.cell),sy(e.cell),1.025);dirty=true}
      }
      view.notify()
    }
  }
  let pressed=-Infinity,chain:Call[]=[]
  let down=false,drag=false,mx=-1,my=-1,startX=0,startY=0,pinch=0
  const pointers=new Map<number,PointerEvent>()
  const sx=(cell:number)=>cam.left+cam.scale*X(x(cell)+.5,y(cell)+.5)
  const sy=(cell:number)=>cam.top+cam.scale*Y(x(cell)+.5,y(cell)+.5)
  function parking(u:Unit){
    if(u.state!=='idle'&&u.state!=='queued'&&u.state!=='unloading')return 0
    let index=0,total=0
    for(const other of view.sim.units){
      if(['idle','queued','unloading'].includes(other.state)&&u.cell===other.cell){
        if(other.id<u.id)index++
        total++
      }
    }
    return (index-(total-1)/2)*56
  }
  const ux=(u:Unit)=>cam.left+cam.scale*X(u.px+.5,u.py+.5)+parking(u)
  const uy=(u:Unit)=>cam.top+cam.scale*Y(u.px+.5,u.py+.5)
  let applied=-1
  function resize(){
    applied=view.tier
    dpr=Math.min(devicePixelRatio,view.renderOnly?1.25:2,1+applied*.5)
    const w=top.clientWidth,h=top.clientHeight
    if(!w||!h)return
    cam.resize(w,h)
    for(const layer of layers){layer.canvas.width=w*dpr;layer.canvas.height=h*dpr}
    dirty=true
  }
  const observer=new ResizeObserver(resize)
  observer.observe(top);resize()
  const validCrew=(u:Unit)=>!u.cargo.length&&(u.state==='idle'||u.state==='toCall')
  const pointer={x:0,y:0}
  function locate(){
    const u=(mx-cam.left)/cam.scale-X(0,0),v=(my-cam.top)/cam.scale-Y(0,0)
    pointer.y=(v-slope*u)/(depth+slope*skew)
    pointer.x=u+skew*pointer.y
    return pointer
  }
  const firstLeg=ribbon(c,view.sim,sx,sy),secondLeg=ribbon(c,view.sim,sx,sy)
  let snapped=-1,snapTime=0
  function target(){
    locate()
    let best=DISPATCH.snap
    hover=undefined
    for(const call of view.sim.active){
      if(!visible(view.sim,call,pointer))continue
      if(call.state!=='open'&&!(selected?.warning&&selected.target===call))continue
      const d=Math.hypot(mx-sx(call.cell),my-sy(call.cell))
      if(d<best){best=d;hover=call}
    }
    if(!selected)return
    if(FEATURES.multiStop&&drag&&hover&&!chain.includes(hover)&&chain.length<CAPACITY)chain.push(hover)
    const p=pointer,gx=Math.floor(p.x),gy=Math.floor(p.y)
    let hospital=-1
    if(!hover)for(const h of view.sim.roads.hospitals)if(Math.hypot(mx-sx(h),my-sy(h))<best){hospital=h;break}
    const cell=hover?.cell??(hospital>=0?hospital:undefined)??(gx<0||gx>127||gy<0||gy>127?-1:gy*128+gx)
    if(goal===cell&&anchor===selected.cell&&!view.sim.roads.closed.has(cell))return
    if(!FEATURES.visual.magnetRings&&hover&&goal!==cell)audio.detent()
    goal=cell;anchor=selected.cell
    preview=cell>=0&&view.sim.roads.mask[cell]&&!view.sim.roads.closed.has(cell)?view.sim.roads.route(anchor,cell).path:[]
  }
  function cancel(){
    snapped=-1;pressed=-Infinity;chain=[];selected=undefined;goal=-1;preview=[];down=false;drag=false
  }
  let guide=FEATURES.visual.ghostHand&&!view.renderOnly&&view.sim.config.shift===1&&
    (progress()===1||arcadeRead(0)!=='seen')&&arcadeRead(5)!=='done'
  function dismiss(){
    if(guide){guide=false;arcadeWrite(5,'done')}
  }
  globalThis.addEventListener?.('keydown',dismiss)
  function hand(a:number,b:number){
    c.font='34px "Segoe UI Symbol",sans-serif';c.fillStyle='white'
    c.fillText(String.fromCodePoint(9757),a-8,b+14)
  }
  function demonstrate(s:Sim){
    if(!guide||!FEATURES.visual.ghostHand)return
    if(s.tick>=5*HZ||s.timeline.some(e=>e.event==='override')){guide=false;return}
    let best=Infinity,crew:Unit|undefined,call:Call|undefined
    for(const u of s.units)if(u.state==='idle')for(const p of s.active){
      if(!p.countsTowardScore||p.severity!=='STANDARD'||p.state==='picked'||!visible(s,p))continue
      const dist=Math.hypot(sx(p.cell)-ux(u),sy(p.cell)-uy(u))
      if(dist<best){crew=u;call=p;best=dist}
    }
    if(!crew||!call)return
    const a=ux(crew),b=uy(crew),d=sx(call.cell),e=sy(call.cell)
    let home=-1
    best=Infinity
    for(const h of s.roads.hospitals){
      const dist=Math.hypot(sx(h)-d,sy(h)-e)
      if(dist<best){home=h;best=dist}
    }
    const f=s.tick/HZ%2.5,k=view.reduced?1:Math.min(1,Math.max(0,(f-.2)/.85)),j=view.reduced?0:Math.min(1,Math.max(0,(f-1.4)/.85))
    c.save();c.globalAlpha=.54*Math.min(1,(2.5-f)*5)
    c.strokeStyle='#e0fcff';c.lineWidth=3;c.setLineDash(dash)
    c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.lineTo(sx(home),sy(home));c.stroke()
    c.setLineDash(solid)
    if(f>1&&f<1.4)ring(d,e,view.reduced?20:14+25*(f-1),'#fff')
    hand(a+(d-a)*k+(sx(home)-d)*j,b+(e-b)*k+(sy(home)-e)*j)
    c.restore()
  }
  let zoomGoal=0,zoomX=0,zoomY=0,velocity=0
  function zoom(a:number,b:number,factor:number){
    if(!FEATURES.visual.zoomToCursor||view.reduced){cam.zoomAt(a,b,factor);dirty=true;return}
    zoomGoal=Math.max(1,Math.min(5,(zoomGoal||cam.zoom)*factor));zoomX=a;zoomY=b
  }
  function fit(e:KeyboardEvent|MouseEvent){
    if(!FEATURES.visual.zoomToCursor||selected||view.renderOnly||('code' in e&&e.code!=='KeyF'))return
    zoomGoal=velocity=0;cam.reset();dirty=true
  }
  globalThis.addEventListener?.('keydown',fit)
  top.ondblclick=fit
  top.style.touchAction='none'
  top.onpointerdown=e=>{
    if(view.paused||view.renderOnly)return
    if(selected&&down)return
    zoomGoal=velocity=0
    dismiss()
    top.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,e)
    if(pointers.size>1){
      cancel()
      const [a,b]=pointers.values()
      pinch=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
      return
    }
    pressed=-Infinity;mx=startX=e.offsetX;my=startY=e.offsetY;down=true;drag=false
    let best=DISPATCH.select,hit:Unit|undefined
    for(const u of view.sim.units){
      const d=Math.hypot(ux(u)-mx,uy(u)-my)
      if(d<best&&validCrew(u)){hit=u;best=d}
    }
    for(const u of view.sim.units)if(Math.hypot(ux(u)-mx,uy(u)-my)<DISPATCH.select){view.chosen=u.id;view.notify();break}
    target()
    if(hit&&!(selected&&hover)){pressed=view.sim.tick;selected=hit;view.chosen=hit.id;audio.sonar();target()}
  }
  top.onpointermove=e=>{
    if(view.renderOnly||view.paused)return
    if(pointers.has(e.pointerId))pointers.set(e.pointerId,e)
    if(pointers.size>1){
      const [a,b]=pointers.values()
      const next=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
      zoom((a.offsetX+b.offsetX)/2,(a.offsetY+b.offsetY)/2,next/Math.max(1,pinch))
      pinch=next;dirty=true;return
    }
    if(down){
      drag ||= Math.hypot(e.offsetX-startX,e.offsetY-startY)>=DISPATCH.drag
      if(!selected&&drag){cam.pan(e.offsetX-mx,e.offsetY-my);dirty=true}
    }
    mx=e.offsetX;my=e.offsetY;target()
  }
  top.onpointerup=e=>{
    pointers.delete(e.pointerId)
    if(!down)return
    down=false
    if(!selected||view.paused){cancel();return}
    mx=e.offsetX;my=e.offsetY;target()
    const previous=selected.path,index=selected.pathIndex
    const first=chain[0]??hover
    if(first&&applyPlayerOrder(view.sim,selected.id,first.id,chain[1]?.id)){
      old=previous.slice(index);pulse=selected.path;ghost=performance.now()
      audio.clunk();audio.pin();view.notify();cancel()
    }else if(drag||Math.hypot(mx-ux(selected),my-uy(selected))>DISPATCH.select){
      bounce=performance.now();audio.detent();cancel()
    }
  }
  top.onpointercancel=()=>{pointers.clear();cancel()}
  top.onpointerleave=()=>{if(!down){hover=undefined;mx=my=-1}}
  top.onwheel=e=>{
    e.preventDefault()
    if(!down&&!selected&&!view.renderOnly){zoom(e.offsetX,e.offsetY,Math.exp(-e.deltaY*.0016));dirty=true}
  }
  function path(points:number[],from:number,color:string,limit=points.length){
    if(!points.length)return
    c.beginPath();c.strokeStyle=color;c.lineWidth=3;c.lineJoin='round'
    for(let i=from;i<Math.min(limit,points.length);i++)c.lineTo(sx(points[i]),sy(points[i]))
    c.stroke()
  }
  function ring(a:number,b:number,r:number,color:string,f=1){
    c.strokeStyle=color;c.beginPath();c.arc(a,b,r,-Math.PI/2,tau*f-Math.PI/2);c.stroke()
  }
  function label(text:string,a:number,b:number,color:string){
    const w=c.measureText(text).width+12
    a=Math.min(cam.width-w,Math.max(0,a-w/2))
    c.fillStyle='#040f1ee8';c.fillRect(a,b-14,w,19)
    c.fillStyle=color;c.fillText(text,a+6,b)
  }
  function draw(now:number){
    const began=view.lab?performance.now():0
    view.monitor(now-last)
    if(applied!==view.tier)resize()
    const elapsed=Math.min(250,now-last);last=now
    view.reduced=motion.matches
    if(zoomGoal&&!selected){
      const dt=elapsed/1000,diff=cam.zoom-zoomGoal,q=velocity+40*diff,decay=Math.exp(-40*dt)
      velocity=(velocity-40*q*dt)*decay
      const next=zoomGoal+(diff+q*dt)*decay,done=Math.abs(next-zoomGoal)<.001
      cam.zoomAt(zoomX,zoomY,(done?zoomGoal:next)/cam.zoom);dirty=true
      if(done)zoomGoal=velocity=0
    }
    view.frame(now)
    if(view.renderOnly&&(view.flight>=0||cam.zoom!==1)){
      cam.reset()
      if(view.flight>=0&&!view.reduced){
        const f=view.flight,k=f*f*(3-2*f)
        cam.zoom=1+.65*Math.sin(f*Math.PI)
        cam.pan((.5-k)*cam.width*.52*Math.sin(f*Math.PI),Math.sin(f*Math.PI*2)*cam.height*flyHeight)
      }
      dirty=true
    }
    const s=view.sim
    const intensity=FEATURES.hazards&&!s.config.tutorial?view.intensity*(STORM.rain+(1-STORM.rain)*Math.min(1,s.tick/s.limit)):view.intensity
    const audible=!view.renderOnly&&!view.paused&&!s.done
    const soundTick=audible&&now-lastAudio>80
    if(soundTick){lastAudio=now;audio.weather(intensity)}
    if(audible&&!waiting(s)&&now>=freeze){
      acc+=elapsed*(now-clutch<400?.3:1)
      while(acc>=1000/HZ&&!s.done&&!waiting(s)){
        view.before();step(s);feedback(now);view.after()
        acc-=1000/HZ
        if(s.tick%4===0||s.done||waiting(s))view.notify()
        if(freeze>now||waiting(s)){acc=0;break}
      }
    }
    locate()
    if(view.paused||(selected&&!validCrew(selected)))cancel()
    if(selected?.warning&&Number.isFinite(pressed)&&down&&!drag&&s.tick-pressed>=HZ*HIJACK.hold&&lock(s,selected)){cancel();view.notify()}
    if(selected){
      for(let i=chain.length-1;i>=0;i--)if(!visible(s,chain[i],pointer))chain.splice(i,1)
      target()
    }
    const w=cam.width,h=cam.height,t=view.weatherTime??now/1000
    if(lastWet!==s.roads.wet.size){lastWet=s.roads.wet.size;dirty=true}
    if(dirty){
      for(const layer of [back,buildings]){
        layer.resetTransform();layer.clearRect(0,0,w*dpr,h*dpr)
        layer.setTransform(dpr*cam.scale,0,0,dpr*cam.scale,dpr*cam.left,dpr*cam.top)
        layer.drawImage(layer===back?cache.ground:cache.buildings,0,0,worldWidth,worldHeight)
      }
      back.fillStyle='#38bcff77'
      for(const cell of s.roads.wet)back.fillRect(X(x(cell)+.5,y(cell)+.5)-.55,Y(x(cell)+.5,y(cell)+.5)-.4,1.1,.8)
      dirty=false
    }
    low.resetTransform();low.clearRect(0,0,w*dpr,h*dpr)
    low.setTransform(dpr*cam.scale,0,0,dpr*cam.scale,dpr*cam.left,dpr*cam.top)
    weather.flood(low,t,Math.min(1,s.tick/s.limit),intensity)
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.font='bold 12px monospace'
    const wash=storm(c,t,view.tier,intensity,view.reduced)
    const legacy=!FEATURES.visual.rainLayers&&weather.sky(c,w,h,t,intensity,view.reduced,FEATURES.visual.skylineLightning)
    bloom(c,t,view.tier,view.reduced,wash)
    illuminate(c,cam,view.tape??s.timeline,view.reduced)
    if(s.tick<streetTick)street=streets(s,cache)
    streetTick=s.tick
    street(low,c,cam,view.tier,audible,view.reduced,flash)
    if(FEATURES.searchlight&&(s.config.shift===3||s.config.endless)){
      const sweep=view.reduced?0:s.tick/HZ
      const x0=cam.left+cam.scale*X(64+50*Math.sin(sweep*.26),65+35*Math.cos(sweep*.37))
      const y0=cam.top+cam.scale*Y(64+50*Math.sin(sweep*.26),65+35*Math.cos(sweep*.37))
      const r=cam.scale*7
      c.fillStyle='#fff6cf0c';c.beginPath();c.moveTo(x0-95,y0-155);c.lineTo(x0-r,y0);c.lineTo(x0+r,y0);c.fill()
      c.fillStyle='#fff6cf15';c.beginPath();c.ellipse(x0,y0,r,r*.65,0,0,tau);c.fill()
      if(audible&&now>rotor){audio.rotor();rotor=now+175}
    }
    if(s.tick<s.pingUntil){
      const f=1-(s.pingUntil-s.tick)/(POWER.duration[2]*HZ)
      c.save();c.translate(sx(s.ping),sy(s.ping));c.transform(1,slope,-skew,depth,0,0)
      ring(0,0,cam.scale*POWER.radius*(view.reduced?1:f),'#82efff');c.restore()
    }
    const alley=s.roads.helper
    if(alley>=0){
      const a=sx(alley),b=sy(alley)
      c.save();c.fillStyle='#6cfaac';c.fillRect(a-7,b,14,3)
      c.fillRect(a-1,b-8,3,8);c.fillRect(a-2,b-12,5,4);c.fillRect(a+2,b-7,4,view.reduced?-3:-3+2*Math.sin(t*5));c.restore()
    }
    if(s.lens){
      if(!texture||grid!==s.grid){grid=s.grid;texture=lensTexture(grid)}
      if(texture){
        c.save();c.translate(cam.left,cam.top);c.scale(cam.scale,cam.scale)
        drawLens(c,texture);c.restore()
      }
    }
    if(!s.lens)for(const p of s.patches){
      const a=sx(p.cell),b=sy(p.cell),r=p.radius*cam.scale
      c.save();c.globalAlpha=tuning(s.config.shift).fogOpacity;c.translate(a,b);c.transform(1,slope,-skew,depth,0,0)
      c.beginPath();c.arc(0,0,r,0,tau);c.clip()
      c.fillStyle='#040919b8';c.fillRect(-r,-r,2*r,2*r)
      c.fillStyle='#c4dcff44'
      for(let i=0;i<64;i++)c.fillRect(((i*37+(view.reduced?0:s.tick*7))%101/50-1)*r,(i/32-1)*r,r*.28,1)
      c.restore()
      if(r>20&&tuning(s.config.shift).fogOpacity===1)label('NO SIGNAL',a,b-r*.7,'#a5bbce')
    }
    for(const cell of s.roads.closed){
      c.fillStyle='#ff713f';c.fillRect(sx(cell)-3,sy(cell)-3,6,6)
    }
    if(s.roads.closed.has(STORM.bridgeCell)){
      const bridge=STORM.bridgeCell
      c.fillStyle='#20bfff99';c.fillRect(sx(bridge)-27,sy(bridge)-9,54,18)
      label('BRIDGE CLOSED',sx(bridge),sy(bridge)-10,'#ffac71')
    }
    if(s.roads.tree>=0)label('× TREE',sx(s.roads.tree),sy(s.roads.tree),'#ff8561')
    if(s.roads.wire>=0)label('⚡ WIRE',sx(s.roads.wire),sy(s.roads.wire),view.reduced||s.tick%4?'#ffe576':'#ffffff')
    if(FEATURES.erBeds&&!FEATURES.hospitalBeds){
      const tape=view.tape??s.timeline
      for(let i=0;i<beds.length;i++)beds[i]=Math.max(0,beds[i]-(s.tick-bedTick)/(HZ*9))
      bedTick=s.tick
      while(bedCursor<tape.length&&tape[bedCursor].tick<s.tick){
        const e=tape[bedCursor++],i=s.roads.hospitals.indexOf(e.cell)
        if(i>=0&&e.event==='saved')beds[i]=Math.min(6,beds[i]+1)
      }
    }
    for(const cell of s.roads.hospitals){
      if(FEATURES.erBeds&&cell!==s.offline){
        const iBed=s.roads.hospitals.indexOf(cell),cap=FEATURES.hospitalBeds?HOSPITAL_BEDS[iBed]:6
        const used=FEATURES.hospitalBeds?s.beds[iBed].length:Math.ceil(beds[iBed])
        for(let i=0;i<cap;i++){
          c.fillStyle=i>=used?'#293c4d':used>=cap?'#ff485b':used>=cap-1?'#ffb363':'#8bd7c0'
          c.fillRect(sx(cell)-18+i*6,sy(cell)-57,4,7)
        }
      }
      if(cell===s.offline){
        const jitter=view.reduced?0:Math.sin(now*.06)*3
        ring(sx(cell),sy(cell),22,'#ff425b')
        label('⚡ OFFLINE',sx(cell)+jitter,sy(cell)+5,'#ff817a')
        continue
      }
      const busy=s.units.some(u=>u.cell===cell&&u.state==='unloading')
      if(FEATURES.hospitalContention)ring(sx(cell),sy(cell),20,s.beds[s.roads.hospitals.indexOf(cell)].length>=HOSPITAL_BEDS[s.roads.hospitals.indexOf(cell)]?'#ff485b':busy?'#ffaf59':'#61ffb6')
      label('+',sx(cell),sy(cell),'#61ffb6')
    }
    const age=(now-ghost)/1000
    if(age<1&&!view.reduced&&!s.active.some(p=>(p.cell===pulse.at(-1)||p.cell===old.at(-1))&&!visible(s,p,pointer))){
      c.setLineDash(dash);c.globalAlpha=1-age;path(old,0,'#ff4562');c.setLineDash(solid);c.globalAlpha=1
      if(FEATURES.visual.ribbon){c.globalAlpha=.65*(1-age);path(pulse,0,'#aaffff');c.globalAlpha=1}
      const point=pulse[Math.floor(age*pulse.length)]
      if(point!==undefined)ring(sx(point),sy(point),6,'#baffdb')
    }
    if(selected){
      // Batch the blocked-road crosses without measuring text during a drag.
      c.save();c.beginPath()
      for(const cell of s.roads.closed){
        const a=sx(cell),b=sy(cell)
        c.moveTo(a-4,b-4);c.lineTo(a+4,b+4)
        c.moveTo(a+4,b-4);c.lineTo(a-4,b+4)
      }
      c.strokeStyle='#ff526e';c.lineWidth=2;c.stroke();c.restore()
      const hIndex=s.roads.hospitals.indexOf(goal)
      const full=hIndex>=0&&(goal===s.offline||s.beds[hIndex].length>=HOSPITAL_BEDS[hIndex])
      const first=chain[0]?s.roads.route(selected.cell,chain[0].cell).path:preview
      const second=chain[1]?s.roads.route(chain[0].cell,chain[1].cell).path:undefined
      const bad=full||!first.length||first.includes(s.roads.tree)||!!second&&(!second.length||second.includes(s.roads.tree))||
        !!chain.length&&!selected.warning&&!validChain(selected,chain)
      const tint=bad?'#ff405a':hIndex>=0?'#ffc268':'#8dffff'
      let eta=firstLeg(first,selected,t,tint,bad,false,view.reduced)
      if(second)eta+=secondLeg(second,selected,t,tint,bad,true,view.reduced)
      const lockCell=!bad&&(hover||hIndex>=0)?goal:-1
      if(FEATURES.visual.magnetRings&&lockCell!==snapped){
        snapped=lockCell;snapTime=now
        if(snapped>=0)audio.detent()
      }
      if(snapped>=0)ring(sx(snapped),sy(snapped),22+(view.reduced?0:Math.max(0,12-(now-snapTime)/12)),tint)
      if(FEATURES.visual.etaBadge&&drag){
        const dest=chain.at(-1)??hover,late=dest&&eta*HZ>dest.deadlineTick-s.tick
        label(full?'FULL':bad?'BLOCKED':'~'+Math.ceil(eta)+'s'+(late?' LATE':''),Math.max(48,Math.min(w-48,mx+32)),Math.max(20,my-34),late||bad?'#ff7188':tint)
      }
      if(!hover&&!preview.length){c.beginPath();c.moveTo(ux(selected),uy(selected));c.lineTo(mx,my);c.strokeStyle='#b8ffff70';c.stroke()}
    }
    for(const u of s.units){
      const alpha=view.renderOnly?1:acc*HZ/1000
      const a=u.lastX+(u.px-u.lastX)*alpha+.5,b=u.lastY+(u.py-u.lastY)*alpha+.5
      const px=cam.left+cam.scale*X(a,b)+parking(u),py=cam.top+cam.scale*Y(a,b)
      if(audible){
        const id=Number(u.id[1])-1,d=Math.hypot(px-w/2,py-h/2)/cam.scale
        const vr=ranges[id]<0||!elapsed?0:(ranges[id]-d)*1000/elapsed
        ranges[id]=d
        const pitch=FEATURES.doppler?Math.max(.92,Math.min(1.08,340/(340-Math.max(-30,Math.min(30,vr))))):1
        if(soundTick||FEATURES.doppler)audio.siren(id,px*2/w-1,py*2/h-1,u.state==='toCall'||u.state==='toHospital',pitch)
      }
      const destination=u.path.at(-1)
      const masked=u.state==='toCall'&&s.active.some(p=>p.cell===destination&&!visible(s,p,pointer))
      if(!masked&&u.green>s.tick){
        c.fillStyle=view.reduced||s.tick%8<4?'#64ff9f':'#39ab73'
        for(let k=u.pathIndex+1;k<Math.min(u.path.length,u.pathIndex+POWER.traffic);k+=3)c.fillRect(sx(u.path[k])-2,sy(u.path[k])-2,5,5)
      }
      if(u.warning){
        c.lineWidth=3;ring(px,py,29,'#ff375a',1-(s.tick-u.warning.start)/(HZ*tuning(s.config.shift).warning))
        c.setLineDash(dash);c.lineDashOffset=view.reduced?0:-(s.tick%11)
        if(!masked)path(u.path,u.pathIndex,'#ff3456')
        c.lineDashOffset=0
      }
      if(view.baseline){c.setLineDash(dash);c.globalAlpha=.62}
      if(!masked&&!u.warning)path(u.path,u.pathIndex,view.baseline?'#ff3b5c':'#00e676',u.pathIndex+11)
      c.globalAlpha=1;c.setLineDash(solid)
      const next=u.path[u.pathIndex+1]
      c.save();c.translate(px,py)
      if(next!==undefined){
        let heading=Math.atan2(sy(next)-py,sx(next)-px)
        const fraction=(s.tick-u.swerve)/(HZ*HIJACK.blend)
        if(!view.reduced&&u.turnFrom!==undefined&&fraction<1){
          const origin=u.path[0]
          const prior=Math.atan2(sy(u.turnFrom)-sy(origin),sx(u.turnFrom)-sx(origin))
          const delta=heading-prior
          heading=prior+Math.atan2(Math.sin(delta),Math.cos(delta))*fraction
        }
        c.rotate(heading)
      }
      c.drawImage(sprites[((view.reduced?0:Math.floor(t*5))+(u.id==='A2'?1:0))%2],-42,-42,136,84);c.restore()
      if(u.clearing!==undefined)ring(px,py,30,'#ffb868',(s.tick-u.clearing)/(ROAD.clear*HZ))
      if(u.refused!==undefined)label('ER FULL',px,py+30,'#ff6c77')
      if(u.warning)label('HOLD',px,py+42,'#ff7c85')
      if(u===selected)ring(px,py,26,'#7bffeb')
      if(FEATURES.multiStop){
        const used=u.cargo.reduce((n,p)=>n+slots(p),0)
        for(let i=0;i<CAPACITY;i++){
          c.fillStyle=i<used?'#6fffc5':'#071725'
          c.fillRect(px-10+i*12,py-48,8,6);c.strokeStyle='#b6ffe8';c.lineWidth=1;c.strokeRect(px-10+i*12,py-48,8,6)
        }
      }
      label(u.id+(u.state==='queued'?' QUEUE':u.state==='unloading'?' UNLOAD':u.state==='idle'?' FREE':u.state==='toHospital'?' +':u.state==='loading'?' ...':' >'),px,py-22,'white')
    }
    let urgent:Call|undefined
    for(const call of s.active){
      if(!visible(s,call,pointer))continue
      if(call.state==='picked'||call.state==='lost'||call.state==='saved')continue
      const a=sx(call.cell),b=sy(call.cell),ward=call.zone==='ward14'
      if(s.lens&&ward&&call.state==='open'&&value(s.grid,call.cell)<AI_VISIBILITY_THRESHOLD)
        label("SUTRA-9 can't see this",a,b+33,'#ff687e')
      const left=(call.deadlineTick-s.tick)/(call.deadlineTick-call.spawnTick)
      if(call.state==='open'&&(!urgent||call.deadlineTick<urgent.deadlineTick))urgent=call
      const blind=s.lens&&ward&&value(s.grid,call.cell)<AI_VISIBILITY_THRESHOLD
      if(!call.countsTowardScore){ring(a,b,16,'#ffda56');label('VIP car, passenger safe',a,b+34,'#ffda56')}
      const color=!call.countsTowardScore?'#ffda56':blind?'#ff4057':call.manual?'#00ff8e':ward?'#ffb448':'#50e8ff'
      c.globalAlpha=ward&&!call.manual&&!view.reduced?.72+.2*Math.sin(t*7):1
      c.lineWidth=2;ring(a,b,ward?17:10,color,Math.max(0,left))
      if(call.severity==='CRITICAL')ring(a,b,ward?21:14,color)
      c.fillStyle=color;c.beginPath();c.arc(a,b,4,0,tau);c.fill()
      c.globalAlpha=1
      if(!FEATURES.visual.magnetRings&&hover===call&&selected)ring(a,b,25,'white')
    }
    for(let i=0;i<chain.length;i++){
      const stop=chain[i]
      if(FEATURES.visual.ribbon){c.fillStyle='#062036';c.beginPath();c.arc(sx(stop.cell),sy(stop.cell),10,0,tau);c.fill()}
      label(String(i+1),sx(stop.cell),sy(stop.cell)+4,selected&&validChain(selected,chain)?'#adffff':'#ff3652')
    }
    const tag=hover?.state==='open'&&visible(s,hover,pointer)?hover:urgent
    if(tag?.countsTowardScore&&!view.renderOnly)label(FEATURES.ledger?who(tag.id):names[tag.id%names.length],sx(tag.cell),sy(tag.cell)-25,'#fff3d5')
    if(now-bounce<220&&!view.reduced)ring(mx,my,18-(now-bounce)/14,'#ff9977')
    demonstrate(s)
    if(waiting(s)&&!selected){
      const a=s.units[1],cell=s.schedule[1].cell,f=view.reduced?.5:(t%2)/2
      c.setLineDash(dash);c.strokeStyle='#ffde88';c.beginPath();c.moveTo(ux(a),uy(a));c.lineTo(sx(cell),sy(cell));c.stroke();c.setLineDash(solid)
      hand(ux(a)+(sx(cell)-ux(a))*f,uy(a)+(sy(cell)-uy(a))*f)
    }
    const lightning=wash>0||legacy
    if(lightning&&!flash&&audible){
      if(FEATURES.thunderDelay){
        stormDistance=stormRandom();rumble=now+300+1200*stormDistance
      }else audio.thunder()
    }
    if(now>=rumble){if(audible)audio.thunder(stormDistance);rumble=Infinity}
    flash=lightning
    const scene=top.parentElement!
    if(view.renderOnly&&FEATURES.windowRelight&&!s.config.tutorial&&s.tick>=s.limit&&!s.config.endless&&!view.reduced){
      if(view.ending<0)view.ending=now
      const f=Math.max(0,1-(now-view.ending)/3000)
      scene.style.transformOrigin='72% 55%'
      scene.style.transform='scale('+(1+.35*f*f)+')'
    }else if(!view.reduced&&now-clutch<400){
      scene.style.transformOrigin=sx(focus)+'px '+sy(focus)+'px'
      scene.style.transform='scale('+(1+.055*Math.sin(Math.PI*(now-clutch)/400))+')'
    }else if(!view.reduced&&now-goldTime<90){
      scene.style.transform='translateY('+2*Math.sin((now-goldTime)*.11)*(1-(now-goldTime)/90)+'px)'
    }else if(!view.reduced&&now-shake<150){
      const power=6*(1-(now-shake)/150)
      scene.style.transform='translate('+Math.sin(now)*power+'px,'+Math.cos(now*.7)*power+'px)'
    }else if(scene.style.transform)scene.style.transform=''
    if(now-loss<550&&!view.reduced){
      c.save();c.translate(w/2,h/2);c.scale(w,h);c.globalAlpha=1-(now-loss)/550
      c.fillStyle=edge;c.fillRect(-.5,-.5,1,1);c.restore()
    }
    if(now-goldTime<600){
      c.fillStyle='#ffdb73'
      for(const p of gold){
        const age=(now-p.time)/600
        if(age>=1)continue
        c.globalAlpha=1-age
        c.fillRect(sx(p.cell)+p.vx*age,sy(p.cell)-age*p.vy+65*age*age,3,3)
      }
      c.globalAlpha=1
    }
    while(bursts.length&&now-bursts[0].start>1100)bursts.shift()
    for(const v of bursts){
      const a=sx(v.cell),b=sy(v.cell),age=(now-v.start)/1100,color=v.good?'#50ffb7':'#ff6880'
      if(!view.reduced){c.globalAlpha=1-age;ring(a,b,10+36*age,color)}
      let offset=15
      for(const other of bursts){
        if(other===v)break
        if(Math.abs(sx(other.cell)-a)<135&&Math.abs(sy(other.cell)-b)<45)offset+=22
      }
      label(v.text,a,b-offset-(view.reduced?0:age*32),color);c.globalAlpha=1
    }
    if(view.lab)view.renderMs=view.renderMs*.96+(performance.now()-began)*.04
    frames++
    if(now-sample>=1000){view.fps=Math.round(frames*1000/(now-sample));frames=0;sample=now}
    if(!s.done||view.renderOnly||view.lab)frame=requestAnimationFrame(draw)
  }
  frame=requestAnimationFrame(draw)
  return ()=>{
    top.ondblclick=null
    globalThis.removeEventListener?.('keydown',fit)
    globalThis.removeEventListener?.('keydown',dismiss)
    cancelAnimationFrame(frame);observer.disconnect();top.parentElement?.style.removeProperty('transform-origin');top.parentElement?.style.removeProperty('transform')
    top.onpointerdown=top.onpointermove=top.onpointerup=top.onpointercancel=top.onpointerleave=top.onwheel=null
  }
}
