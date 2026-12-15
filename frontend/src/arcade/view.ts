import {ClassicWorld,graphicsKey,needsClassic,preference,type WorldRenderer} from '../render3d/world'
import type {WorldRenderer3D} from '../render3d/WorldRenderer3D'
import {EffectProfile} from './profile'
import {Choreo,residual} from './choreo'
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

import {LOAD_SECONDS,QUALITY,POWER,ROAD,bedsFor,EVENTS,ENDLESS,AUTO_FPS,AUTO_WINDOW_MS,FEATURES,DISPATCH,STORM,CAPACITY,HIJACK,tuning} from './config'
import {callers} from './callers'
import {lighting} from './lights'
import {streets} from './streets'
const names=['Arjun, trapped','Lakshmi, labour pains','Nisha, injured','Ravi, chest pain','Noor, stranded','Anil, breathless']
const tau=Math.PI*2
const dash=[6,5],solid:number[]=[]
export class View{
  three=FEATURES.render3d.enabled&&preference()
  stub?:WorldRenderer
  graphics(on:boolean,persist=true){
    this.three=on
    if(!persist)return
    try{localStorage.setItem(graphicsKey,on?'3D':'Classic')}catch{ /* private mode */ }
  }
  sim:Sim
  paused=false
  reduced=false
  tape?:Sim['timeline']
  lab=false
  calls=0
  triangles=0
  resolution=1
  capture?: (layers:HTMLCanvasElement[])=>void
  renderMs=0
  profile?:EffectProfile
  flight=-1
  ending=-1
  closeUps=0
  chosen='A1'
  tier=2
  quality=-1
  glassReady=false
  private probeTime=0
  private probeFrames=0
  private duration=0
  private samples=0
  setQuality(choice:number){
    this.profile?.reset()
    this.quality=choice
    this.tier=choice<0?2:choice
    this.duration=this.samples=0
    this.notify()
  }
  monitor(ms:number){
    if(this.paused)return
    if(this.probeTime<2000&&!this.renderOnly&&FEATURES.visual.glassHud){
      this.probeTime+=ms
      this.probeFrames++
      if(this.probeTime>=2000)this.glassReady=this.probeFrames*1000>=55*this.probeTime
    }
    if(this.quality>=0||this.tier===0)return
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
  const profile=view.lab?view.profile=new EffectProfile():undefined
  const storm=monsoon(view.sim,cam,profile)
  const bloom=glow(view.sim,cam,cache,profile)
  const illuminate=lighting(view.sim,cache)
  const relight=(layer:Brush)=>illuminate(layer,cam,view.tape??view.sim.timeline,view.reduced)
  const poses=new Float64Array(view.sim.units.length*4)
  let street=streets(view.sim,cache,profile),streetTick=-1
  const weather=new Weather(view.sim.city,data)
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let lastBolt=-Infinity
  let lastWet=-1
  let dirty=true,dpr=1,frame=0,last=performance.now(),sample=last,frames=0,acc=0
  let selected:Unit|undefined,hover:Call|undefined,preview:number[]=[],goal=-1
  let old:number[]=[],ghost=-1000,pulse:number[]=[],bounce=-1000
  let freeze=0,shake=-1000,loss=-1000,eventCursor=0,lastAudio=-100,flash=false
  let alarmAt=-Infinity,stolenAt=-Infinity,stolenFrom=0,stolenId=-1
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
  const bursts:{cell:number;start:number;good:boolean;text:string;top?:number}[]=[]
  const edge=c.createRadialGradient(0,0,.14,0,0,.69)
  edge.addColorStop(0,'#ff183000');edge.addColorStop(1,'#ff1842')
  const choreography=new Choreo(last)
  let refit=-Infinity,fitZoom=1,fitX=0,fitY=0
  function interrupt(){
    refit=-Infinity
    choreography.cancel(top.parentElement!.style)
  }
  function cue(now:number,kind:string,cell:number){
    if(FEATURES.visual.cameraChoreo&&!down&&!selected&&!view.reduced&&!zoomGoal&&refit===-Infinity)
      choreography.cue(now,kind,sx(cell),sy(cell))
  }
  function feedback(now:number){
    const s=view.sim
    while(eventCursor<s.timeline.length){
      const e=s.timeline[eventCursor++]
      if(e.event==='bridge'||e.event==='surge'||e.event==='hijacked')cue(now,e.event,e.cell)
      if(e.event==='ability'){
        if(e.priority===2)audio.sonar()
        else if(e.priority===1)audio.splash()
        else audio.pin()
      }
      if(e.event==='blackout'||e.event==='wire'||e.event==='cascade')audio.crackle()
      if(e.event==='surgeWarning'||e.event==='alert')audio.alarm()
      if(e.event==='empty')audio.batteryLow()
      if(e.event==='unload')audio.unload()
      if(e.event==='warning'){
        audio.alarm()
        if(FEATURES.visual.hijackFeedback)alarmAt=now
      }
      if(e.event==='hijacked'&&FEATURES.visual.hijackFeedback){
        stolenFrom=e.cell;stolenAt=now;stolenId=s.timeline[eventCursor-2]?.id??-1
      }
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
      if(chainSave){
        const first=bursts.findIndex(v=>v.start===now&&v.cell===e.cell&&v.text==='+1 SAVED')
        if(first>=0)bursts.splice(first,1)
      }
      if(good&&FEATURES.visual.dropoffJuice&&!chainSave)celebrate(e.cell,now)
      bursts.push({cell:e.cell,start:now,good,text:chainSave?'2x CHAIN':good?'+1 SAVED':'-1 '+(FEATURES.ledger?who(e.id):names[e.id%names.length]).split(',')[0]})
      if(good){
        const remaining=s.schedule[e.id].deadlineTick-e.tick
        if(FEATURES.clutchSlowmo&&!view.reduced&&remaining>=0&&remaining<=HZ&&s.tick-lastClutch>=20*HZ){
          cue(now,'saved',e.cell)
          clutch=now;lastClutch=s.tick;focus=e.cell;view.closeUps++
          bursts.push({cell:e.cell,start:now,good,text:'CLOSE ONE'});audio.sting()
        }
        if(FEATURES.visual.dropoffJuice&&s.streak>=3&&s.timeline[eventCursor]?.event!=='saved'){
          bursts.push({cell:e.cell,start:now,good,text:s.streak+' STREAK'})
        }
        audio.success(s.streak)
        if(!view.reduced)freeze=now+70
      }else{
        audio.flatline();shake=loss=now
        if(!FEATURES.visual.cameraChoreo&&!view.reduced&&!down&&!selected)zoom(sx(e.cell),sy(e.cell),1.025)
      }
      view.notify()
    }
  }
  let pressed=-Infinity,chain:Call[]=[]
  let down=false,drag=false,mx=-1,my=-1,startX=0,startY=0,pinch=0
  const pointers=new Map<number,PointerEvent>()
  const fx={time:0,dt:0,intensity:0,reduced:false,positions:new Float64Array(view.sim.units.length*2)}
  const classic=new ClassicWorld(cam,(s,cam,fx)=>{
    const {width:w,height:h}=cam,t=fx.time,intensity=fx.intensity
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
    return 0
  })
  let world:WorldRenderer=classic,gl:WorldRenderer3D|undefined,loading=false,disposed=false
  let orbiting=-1,angle=0,glTier=-1
  let retained:WorldRenderer3D['orbit']|undefined
  function release(){
    if(!gl)return
    retained=gl.orbit
    gl.dispose();gl=undefined;world=classic;dirty=true
    orbiting=-1;zoomGoal=velocity=0
    for(const layer of [back,low,buildings])layer.canvas.style.visibility=''
  }
  function sync(dt:number){
    if(view.stub){world=view.stub;return}
    if(gl&&needsClassic(gl.lost,gl.scale,dt,view.tier,view.paused)){view.three=false;view.notify()}
    if(gl&&(!view.three||(!selected&&glTier!==view.tier)||!FEATURES.render3d.enabled))release()
    if(!selected&&!gl&&!loading&&!view.renderOnly&&view.three&&FEATURES.render3d.enabled){
      loading=true
      import('../render3d/WorldRenderer3D').then(({WorldRenderer3D})=>{
        if(disposed||selected||!view.three)return
        glTier=view.tier
        gl=new WorldRenderer3D(top,view.sim,cache,cam,glTier)
        if(retained){gl.orbit=retained;gl.resize()}
        profile?.reset();gl.profile=profile;world=gl
        for(const layer of [back,low,buildings])layer.canvas.style.visibility='hidden'
      }).catch(()=>{if(!disposed){view.three=false;release();view.notify()}}).finally(()=>{loading=false})
    }
    if(!selected)gl?.orbit.tick(dt,view.reduced)
  }
  const sx=(cell:number)=>world.gridToScreen(x(cell)+.5,y(cell)+.5).x
  const sy=(cell:number)=>world.gridToScreen(x(cell)+.5,y(cell)+.5).y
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
  const ux=(u:Unit)=>world.gridToScreen(u.px+.5,u.py+.5).x+parking(u)
  const uy=(u:Unit)=>world.gridToScreen(u.px+.5,u.py+.5).y
  let applied=-1
  function resize(){
    applied=view.tier
    dpr=Math.min(devicePixelRatio,view.renderOnly?1.25:2,1+applied*.5)
    const w=top.clientWidth,h=top.clientHeight
    if(!w||!h)return
    cam.resize(w,h);world.resize()
    for(const layer of layers){layer.canvas.width=w*dpr;layer.canvas.height=h*dpr}
    dirty=true
  }
  const observer=new ResizeObserver(resize)
  observer.observe(top);resize()
  const validCrew=(u:Unit)=>!u.cargo.length&&(u.state==='idle'||u.state==='toCall')
  const pointer={x:0,y:0}
  function locate(){
    const grid=world.screenToGrid(mx,my)
    pointer.x=grid.x;pointer.y=grid.y
    return pointer
  }
  const firstLeg=ribbon(c,view.sim,sx,sy),secondLeg=ribbon(c,view.sim,sx,sy)
  const homeLeg=ribbon(c,view.sim,sx,sy)
  // Inherit the live topology, but never let preview searches populate the dispatch cache.
  const planner:Sim['roads']=Object.create(view.sim.roads)
  planner.cache=new Map()
  const emptyPath:number[]=[]
  let second=emptyPath,home=emptyPath
  let snapped=-1,snapTime=0,lastStart=-1,lastEnd=-1,lastStop=-1,lastHome=-1
  let wet=planner.wet,closed=planner.closed,tree=planner.tree,wire=planner.wire,helper=planner.helper
  function leg(a:number,b:number){
    return b>=0&&planner.mask[b]&&!planner.closed.has(b)?planner.route(a,b).path:emptyPath
  }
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
    const picked=Math.floor(pointer.y)*128+Math.floor(pointer.x)
    if(planner.closed.has(picked)&&(!hover||best>6)){
      hover=undefined;goal=picked;preview=second=home=emptyPath;lastStart=-1;lastStop=-1;lastHome=-1
      return
    }
    if(FEATURES.multiStop&&drag&&hover&&!chain.includes(hover)&&chain.length<CAPACITY)chain.push(hover)
    const p=pointer,gx=Math.floor(p.x),gy=Math.floor(p.y)
    let hospital=-1
    if(!hover)for(const h of view.sim.roads.hospitals)if(Math.hypot(mx-sx(h),my-sy(h))<best){hospital=h;break}
    const cell=hover?.cell??(hospital>=0?hospital:undefined)??(gx<0||gx>127||gy<0||gy>127?-1:gy*128+gx)
    if(!FEATURES.visual.magnetRings&&hover&&goal!==cell)audio.detent()
    goal=cell
    const end=chain[0]?.cell??cell,stop=chain[1]?.cell??-1
    const dest=chain.length?hospital:-1
    if(wet!==planner.wet||closed!==planner.closed||tree!==planner.tree||wire!==planner.wire||helper!==planner.helper||dirty){
      wet=planner.wet;closed=planner.closed;tree=planner.tree;wire=planner.wire;helper=planner.helper
      planner.cache.clear();lastStart=lastEnd=lastStop=lastHome=-1
    }
    if(selected.cell!==lastStart||end!==lastEnd)preview=leg(selected.cell,end)
    if(stop!==lastStop||end!==lastEnd)second=leg(end,stop)
    if(dest!==lastHome||stop!==lastStop||end!==lastEnd)home=leg(stop>=0?stop:end,dest)
    lastStart=selected.cell;lastEnd=end;lastStop=stop;lastHome=dest
  }
  function cancel(){
    snapped=-1;pressed=-Infinity;chain=[];selected=undefined;goal=-1;lastStart=-1;preview=emptyPath;down=false;drag=false
  }
  let guide=FEATURES.visual.ghostHand&&!view.renderOnly&&view.sim.config.shift===1&&
    progress()===1&&arcadeRead(5)!=='done'
  let guideStart=-1,fadeAt=Infinity
  function dismiss(){
    if(!guide||fadeAt!==Infinity)return
    fadeAt=performance.now()
    if(guideStart<0)guide=false
    arcadeWrite(5,'done')
  }
  globalThis.addEventListener?.('keydown',dismiss)
  function hand(a:number,b:number){
    c.font='34px "Segoe UI Symbol",sans-serif';c.fillStyle='white'
    c.fillText(String.fromCodePoint(9757),a-8,b+14)
  }
  function demonstrate(s:Sim,now:number){
    if(!guide||!FEATURES.visual.ghostHand)return
    if(now-fadeAt>=180||(guideStart>=0&&s.tick-guideStart>=5*HZ)||s.timeline.some(e=>e.event==='override')){guide=false;return}
    let best=Infinity,crew:Unit|undefined,call:Call|undefined
    for(const u of s.units)if(u.state==='idle')for(const p of s.active){
      if(!p.countsTowardScore||p.severity!=='STANDARD'||p.state!=='open'||!visible(s,p,pointer))continue
      const dist=Math.hypot(sx(p.cell)-ux(u),sy(p.cell)-uy(u))
      if(dist<best){crew=u;call=p;best=dist}
    }
    if(!crew||!call)return
    // Never teach a drag to the opening dispatch already claimed by SUTRA-9.
    if(guideStart<0)guideStart=s.tick
    const a=ux(crew),b=uy(crew),d=sx(call.cell),e=sy(call.cell)
    let home=-1
    best=Infinity
    for(const h of s.roads.hospitals){
      const dist=Math.hypot(sx(h)-d,sy(h)-e)
      if(dist<best){home=h;best=dist}
    }
    const f=(s.tick-guideStart)/HZ%2.5,k=view.reduced?1:Math.min(1,Math.max(0,(f-.2)/.85)),j=view.reduced?0:Math.min(1,Math.max(0,(f-1.4)/.85))
    c.save();c.globalAlpha=.58*Math.min(1,(2.5-f)*5,Math.max(0,1-(now-fadeAt)/180))
    c.strokeStyle='#8fe8ff28';c.lineWidth=10;c.lineJoin='round'
    c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.lineTo(sx(home),sy(home));c.stroke()
    c.strokeStyle='#e0fcff';c.lineWidth=2;c.setLineDash(dash)
    c.beginPath();c.moveTo(a,b);c.lineTo(d,e);c.lineTo(sx(home),sy(home));c.stroke()
    c.setLineDash(solid)
    if(f>1&&f<1.4)ring(d,e,view.reduced?20:14+25*(f-1),'#fff')
    label(j>0?'Return is automatic':'Drag to call',a,b+52,'#d6ffff')
    hand(a+(d-a)*k+(sx(home)-d)*j,b+(e-b)*k+(sy(home)-e)*j)
    c.restore()
  }
  let zoomGoal=0,zoomX=0,zoomY=0,velocity=0
  function zoom(a:number,b:number,factor:number){
    interrupt()
    if(gl&&view.reduced){gl.orbit.move(a,b,a,b,Math.max(1,Math.min(5,gl.orbit.zoom*factor)));return}
    if(!FEATURES.visual.zoomToCursor||view.reduced){cam.zoomAt(a,b,factor);dirty=true;return}
    zoomGoal=Math.max(1,Math.min(5,(zoomGoal||gl?.orbit.zoom||cam.zoom)*factor));zoomX=a;zoomY=b
  }
  function fit(e:KeyboardEvent|MouseEvent){
    if(gl&&!selected&&!view.paused&&'code' in e&&(e.code==='KeyQ'||e.code==='KeyE')){
      gl.orbit.rotate(e.code==='KeyQ'?-8:8,0);return
    }
    if(!FEATURES.visual.zoomToCursor||selected||view.renderOnly||('code' in e&&e.code!=='KeyF'))return
    interrupt()
    zoomGoal=velocity=0
    if(gl){gl.orbit.reset();return}
    if(FEATURES.visual.cameraChoreo&&!view.reduced){
      refit=last;fitZoom=cam.zoom;fitX=cam.dx;fitY=cam.dy
    }else{cam.reset();dirty=true}
  }
  globalThis.addEventListener?.('keydown',fit)
  top.oncontextmenu=e=>{if(gl)e.preventDefault()}
  top.ondblclick=fit
  top.style.touchAction='none'
  top.onpointerdown=e=>{
    if(view.paused||view.renderOnly)return
    if(selected&&down)return
    interrupt()
    zoomGoal=velocity=0
    top.setPointerCapture(e.pointerId)
    if(gl&&e.button===2){orbiting=e.pointerId;mx=e.offsetX;my=e.offsetY;return}
    pointers.set(e.pointerId,e)
    if(pointers.size>1){
      cancel()
      const [a,b]=pointers.values()
      dismiss()
      angle=Math.atan2(a.clientY-b.clientY,a.clientX-b.clientX)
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
    if(hit)dismiss()
    if(hit&&!(selected&&hover)){pressed=view.sim.tick;selected=hit;view.chosen=hit.id;audio.sonar();target()}
  }
  top.onpointermove=e=>{
    if(view.renderOnly||view.paused)return
    if(gl&&orbiting===e.pointerId){gl.orbit.rotate((e.offsetX-mx)*.35,(e.offsetY-my)*.25);mx=e.offsetX;my=e.offsetY;return}
    if(pointers.has(e.pointerId))pointers.set(e.pointerId,e)
    if(pointers.size>1){
      const [a,b]=pointers.values()
      const theta=Math.atan2(a.clientY-b.clientY,a.clientX-b.clientX)
      gl?.orbit.rotate(Math.atan2(Math.sin(theta-angle),Math.cos(theta-angle))*180/Math.PI,0);angle=theta
      const next=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
      zoom((a.offsetX+b.offsetX)/2,(a.offsetY+b.offsetY)/2,next/Math.max(1,pinch))
      pinch=next;dirty=true;return
    }
    if(down){
      drag ||= Math.hypot(e.offsetX-startX,e.offsetY-startY)>=DISPATCH.drag
      if(!selected&&drag){dismiss();if(gl)gl.orbit.move(mx,my,e.offsetX,e.offsetY);else cam.pan(e.offsetX-mx,e.offsetY-my);dirty=true}
    }
    mx=e.offsetX;my=e.offsetY;target()
  }
  top.onpointerup=e=>{
    if(e.pointerId===orbiting){orbiting=-1;return}
    pointers.delete(e.pointerId)
    if(!down)return
    down=false
    if(!selected||view.paused){cancel();return}
    mx=e.offsetX;my=e.offsetY;target()
    const previous=selected.path,index=selected.pathIndex
    const first=chain[0]??hover
    if(!planner.closed.has(goal)&&first&&applyPlayerOrder(view.sim,selected.id,first.id,chain[1]?.id)){
      old=previous.slice(index);pulse=selected.path;ghost=performance.now()
      audio.clunk();audio.pin();view.notify();cancel()
    }else if(drag||Math.hypot(mx-ux(selected),my-uy(selected))>DISPATCH.select){
      bounce=performance.now();audio.detent();cancel()
    }
  }
  top.onpointercancel=()=>{orbiting=-1;pointers.clear();cancel()}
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
    sync(now-last)
    if(!gl||gl.scale.value<=.7)view.monitor(now-last)
    if(applied!==view.tier)resize()
    const elapsed=Math.min(250,now-last);last=now
    view.reduced=motion.matches
    profile?.begin()
    if(refit!==-Infinity){
      const f=residual(now-refit)
      if(view.reduced||f<.001){cam.reset();refit=-Infinity}
      else{cam.zoom=1+(fitZoom-1)*f;cam.dx=fitX*f;cam.dy=fitY*f}
      dirty=true
    }
    if(zoomGoal&&!selected){
      const dt=elapsed/1000,diff=(gl?.orbit.zoom??cam.zoom)-zoomGoal,q=velocity+40*diff,decay=Math.exp(-40*dt)
      velocity=(velocity-40*q*dt)*decay
      const next=zoomGoal+(diff+q*dt)*decay,done=Math.abs(next-zoomGoal)<.001
      if(gl)gl.orbit.move(zoomX,zoomY,zoomX,zoomY,done?zoomGoal:next)
      else cam.zoomAt(zoomX,zoomY,(done?zoomGoal:next)/cam.zoom)
      dirty=true
      if(done)zoomGoal=velocity=0
    }
    profile?.mark('cameraChoreo')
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
    c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);c.font='bold 12px monospace'
    fx.dt=elapsed;fx.time=t;fx.reduced=view.reduced;fx.intensity=intensity
    const alpha=view.renderOnly?1:acc*HZ/1000
    for(let i=0;i<s.units.length;i++){
      const u=s.units[i]
      // At high speed a tick can span a corner. Follow the road segments instead
      // of drawing the straight chord through the closed cell inside the bend.
      let a=u.lastX+(u.px-u.lastX)*alpha+.5,b=u.lastY+(u.py-u.lastY)*alpha+.5
      if(alpha<1&&s.roads.closed.size&&(u.lastX!==u.px&&u.lastY!==u.py||s.roads.closed.has(Math.floor(b)*128+Math.floor(a)))){
        let start=u.pathIndex
        while(start>0&&Math.abs(x(u.path[start])-u.lastX)+Math.abs(y(u.path[start])-u.lastY)>.9999)start--
        const first=u.path[start]
        if(first!==undefined){
          const total=Math.abs(x(first)-u.lastX)+Math.abs(y(first)-u.lastY)+u.pathIndex-start+
            Math.abs(u.px-x(u.cell))+Math.abs(u.py-y(u.cell))
          let left=total*alpha,ax=u.lastX,ay=u.lastY
          for(let j=start;j<=u.pathIndex+1;j++){
            const bx=j>u.pathIndex?u.px:x(u.path[j]),by=j>u.pathIndex?u.py:y(u.path[j])
            const length=Math.abs(bx-ax)+Math.abs(by-ay)
            if(left<=length){
              a=ax+.5+(bx-ax)*left/(length||1);b=ay+.5+(by-ay)*left/(length||1);break
            }
            left-=length;ax=bx;ay=by
          }
        }
        if(s.roads.closed.has(Math.floor(b)*128+Math.floor(a))){a=x(u.cell)+.5;b=y(u.cell)+.5}
      }
      const point=world.gridToScreen(a,b)
      const px=poses[i*4]=point.x+parking(u),py=poses[i*4+1]=point.y
      const pos=gl?world.screenToGrid(px,py):null
      fx.positions[i*2]=pos?.x??a;fx.positions[i*2+1]=pos?.y??b
      const next=u.path[u.pathIndex+1]
      let heading=next===undefined?0:Math.atan2(sy(next)-py,sx(next)-px)
      const fraction=(s.tick-u.swerve)/(HZ*HIJACK.blend)
      if(next!==undefined&&!view.reduced&&u.turnFrom!==undefined&&fraction<1){
        const prior=Math.atan2(sy(u.path[0])-sy(u.turnFrom),sx(u.path[0])-sx(u.turnFrom))
        heading=prior+Math.atan2(Math.sin(heading-prior),Math.cos(heading-prior))*fraction
      }
      poses[i*4+2]=heading
      poses[i*4+3]=((view.reduced?0:Math.floor(t*6))+(u.id==='A2'?1:0))%2
    }
    let wash=world.render(s,cam,fx)
    if(gl){
      dirty=false
      if(view.lab){
        view.calls=gl.renderer.info.render.calls
        view.triangles=gl.renderer.info.render.triangles
        view.resolution=gl.scale.value
      }
    }
    if(!gl){
    wash=storm(c,t,view.tier,intensity,view.reduced)
    if(!FEATURES.visual.rainLayers)weather.sky(c,w,h,t,intensity,view.reduced,true)
    bloom(c,t,view.tier,view.reduced,wash,poses,relight)
    if(s.tick<streetTick)street=streets(s,cache,profile)
    streetTick=s.tick
    street(low,c,cam,view.tier,audible,view.reduced,wash>0)
    }
    if(!gl&&FEATURES.searchlight&&(s.config.shift>=3||s.config.endless)){
      const sweep=view.reduced?0:s.tick/HZ
      const x0=cam.left+cam.scale*X(64+50*Math.sin(sweep*.26),65+35*Math.cos(sweep*.37))
      const y0=cam.top+cam.scale*Y(64+50*Math.sin(sweep*.26),65+35*Math.cos(sweep*.37))
      const r=cam.scale*7
      c.fillStyle='#fff6cf0c';c.beginPath();c.moveTo(x0-95,y0-155);c.lineTo(x0-r,y0);c.lineTo(x0+r,y0);c.fill()
      c.fillStyle='#fff6cf15';c.beginPath();c.ellipse(x0,y0,r,r*.65,0,0,tau);c.fill()
      if(audible&&now>rotor){audio.rotor();rotor=now+175}
    }
    function circle(cell:number,r:number){
      c.beginPath()
      for(let i=0;i<=48;i++){
        const p=world.gridToScreen(x(cell)+.5+r*Math.cos(i*tau/48),y(cell)+.5+r*Math.sin(i*tau/48))
        c.lineTo(p.x,p.y)
      }
    }
    if(gl&&s.tick<s.pingUntil){
      circle(s.ping,POWER.radius*(view.reduced?1:1-(s.pingUntil-s.tick)/(POWER.duration[2]*HZ)));c.strokeStyle='#82efff';c.stroke()
    }else if(s.tick<s.pingUntil){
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
      if(texture&&gl){
        c.save();c.globalAlpha=.8
        const dx=128/texture.width,dy=128/texture.height
        for(let j=0;j<texture.height;j++)for(let i=0;i<texture.width;i++){
          const {x:a,y:b}=world.gridToScreen(i*dx,j*dy)
          const {x:d,y:e}=world.gridToScreen(i*dx+dx,j*dy)
          const {x:f,y:g}=world.gridToScreen(i*dx,j*dy+dy)
          c.setTransform(dpr*(d-a),dpr*(e-b),dpr*(f-a),dpr*(g-b),dpr*a,dpr*b)
          c.drawImage(texture,i,j,1,1,0,0,1.05,1.05)
        }
        c.restore()
      }else if(texture){
        c.save();c.translate(cam.left,cam.top);c.scale(cam.scale,cam.scale)
        drawLens(c,texture);c.restore()
      }
    }
    if(!s.lens)for(const p of s.patches){
      const a=sx(p.cell),b=sy(p.cell),r=p.radius*cam.scale
      c.save();c.globalAlpha=tuning(s.config.shift).fogOpacity;if(gl){circle(p.cell,p.radius);c.clip();c.translate(a,b)}
      else{c.translate(a,b);c.transform(1,slope,-skew,depth,0,0)
      c.beginPath();c.arc(0,0,r,0,tau);c.clip()}
      c.fillStyle='#040919b8';c.fillRect(-3*r,-3*r,6*r,6*r)
      c.fillStyle='#c4dcff44'
      for(let i=0;i<64;i++)c.fillRect(((i*37+(view.reduced?0:s.tick*7))%101/50-1)*r,(i/32-1)*r,r*.28,1)
      c.restore()
      if(r>20&&tuning(s.config.shift).fogOpacity===1)label('NO SIGNAL',a,b-r*.7,'#a5bbce')
    }
    for(const cell of s.roads.closed){
      c.fillStyle='#ff713f';c.fillRect(sx(cell)-3,sy(cell)-3,6,6)
    }
    if(s.districts?.debris.length){
      for(const p of s.districts.debris)if(s.roads.closed.has(p)){
        c.fillStyle='#614e48';c.fillRect(sx(p)-6,sy(p)-6,12,9)
        c.fillStyle='#fcb574';c.fillRect(sx(p)-4,sy(p)-8,6,5)
      }
      label('METRO / DEBRIS',sx(s.districts.debris[0]),sy(s.districts.debris[0])-20,'#ffcb8c')
    }
    if(s.offline>=0&&FEATURES.brownout){
      const edge=s.offline===s.roads.hospitals[0]?0:64
      c.fillStyle='#01061899';c.beginPath()
      for(const cell of [edge,edge+63,edge+63+127*128,edge+127*128])c.lineTo(sx(cell),sy(cell))
      c.closePath();c.fill()
    }
    if(s.districts?.sector.length){
      c.fillStyle='#ff935c'
      for(const p of s.districts.sector)if(s.roads.closed.has(p))c.fillRect(sx(p)-5,sy(p)-3,10,6)
      const p=s.districts.sector[0]
      label('BARRIERS / '+Math.ceil((s.districts.reopens-s.tick)/HZ)+'s',sx(p),sy(p)-15,'#ffb76a')
    }
    const stormTime=s.tick/HZ%(s.config.endless?ENDLESS.period:Infinity)
    let offset=0
    if(s.districts)for(const alert of s.districts.alerts){
      const remaining=alert.at-stormTime
      if(remaining<=0||remaining>alert.lead)continue
      ring(sx(alert.cell),sy(alert.cell),30,'#ffc261',remaining/alert.lead)
      label(alert.text+' '+Math.ceil(remaining)+'s',sx(alert.cell),sy(alert.cell)-42-offset,'#ffe194')
      offset+=18
    }
    if(s.roads.closed.has(STORM.bridgeCell)){
      const bridge=STORM.bridgeCell
      c.fillStyle='#20bfff99';c.fillRect(sx(bridge)-27,sy(bridge)-9,54,18)
      if(s.config.shift===2)ring(sx(bridge),sy(bridge),21,'#ffbb75',Math.max(0,(EVENTS.reopen-s.tick/HZ)/(EVENTS.reopen-STORM.bridge)))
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
        const iBed=s.roads.hospitals.indexOf(cell),cap=FEATURES.hospitalBeds?bedsFor(s.config.shift)[iBed]:6
        const used=FEATURES.hospitalBeds?s.beds[iBed].length:Math.ceil(beds[iBed])
        for(let i=0;i<cap;i++){
          c.fillStyle=i>=used?'#293c4d':used>=cap?'#ff485b':used>=cap-1?'#ffb363':'#8bd7c0'
          c.fillRect(sx(cell)-18+i*6,sy(cell)-57,4,7)
        }
      }
      if(cell===s.offline){
        const jitter=view.reduced?0:Math.sin(now*.06)*3
        ring(sx(cell),sy(cell),22,'#ff425b',(s.restore-s.tick)/(20*HZ))
        label('OFFLINE '+Math.ceil((s.restore-s.tick)/HZ)+'s',sx(cell)+jitter,sy(cell)+5,'#ff817a')
        continue
      }
      const busy=s.units.some(u=>u.cell===cell&&u.state==='unloading')
      if(FEATURES.hospitalContention)ring(sx(cell),sy(cell),20,s.beds[s.roads.hospitals.indexOf(cell)].length>=bedsFor(s.config.shift)[s.roads.hospitals.indexOf(cell)]?'#ff485b':busy?'#ffaf59':'#61ffb6')
      label('+',sx(cell),sy(cell),'#61ffb6')
    }
    const age=(now-ghost)/1000
    if(age<1&&!view.reduced&&!s.active.some(p=>(p.cell===pulse.at(-1)||p.cell===old.at(-1))&&!visible(s,p,pointer))){
      c.setLineDash(dash);c.globalAlpha=1-age;path(old,0,'#ff4562');c.setLineDash(solid);c.globalAlpha=1
      if(FEATURES.visual.ribbon){c.globalAlpha=.65*(1-age);path(pulse,0,'#aaffff');c.globalAlpha=1}
      const point=pulse[Math.min(pulse.length-1,Math.floor(age*pulse.length/.32))]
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
      const returning=hIndex>=0&&chain.length>0
      const full=hIndex>=0&&(goal===s.offline||FEATURES.hospitalBeds&&
        s.beds[hIndex].length+Math.max(1,chain.length)>bedsFor(s.config.shift)[hIndex])
      const invalid=chain.length>0&&!selected.warning&&!validChain(selected,chain)
      const bad=full||invalid||!preview.length||preview.includes(tree)||
        chain.length>1&&(!second.length||second.includes(tree))||returning&&(!home.length||home.includes(tree))
      const hit=planner.crossing(selected.cell,lastEnd)
      const obstruction=planner.closed.has(goal)?goal:hit>=0?hit:planner.crossing(lastEnd,lastStop)
      const detour=obstruction>=0&&!bad
      if(detour)ring(sx(obstruction),sy(obstruction),view.reduced?9:10+3*Math.sin(t*10),'#ff415b')
      const tint=bad?'#ff405a':hIndex>=0?'#ffc268':'#8dffff'
      const cyan=bad||!returning?tint:'#8dffff'
      let eta=firstLeg(preview,selected,t,cyan,bad,false,view.reduced)
      let late=!!chain[0]&&eta*HZ>chain[0].deadlineTick-s.tick
      if(second.length){
        eta+=LOAD_SECONDS+secondLeg(second,selected,t,cyan,bad,true,view.reduced)
        late ||= eta*HZ>chain[1].deadlineTick-s.tick
      }
      if(returning)eta+=LOAD_SECONDS+homeLeg(home,selected,t,tint,bad,true,view.reduced)
      const lockCell=!bad&&((hover&&(!chain.length||chain.includes(hover)))||hIndex>=0)?goal:-1
      if(FEATURES.visual.magnetRings&&lockCell!==snapped){
        snapped=lockCell;snapTime=now
        if(snapped>=0)audio.detent()
      }
      if(snapped>=0)ring(sx(snapped),sy(snapped),22+(view.reduced?0:Math.max(0,12-(now-snapTime)/12)),tint)
      if(FEATURES.visual.etaBadge&&drag){
        label(full?'FULL':invalid?'CAPACITY':bad?'BLOCKED':'~'+Math.ceil(eta)+'s'+(detour?' (detour)':'')+(late?' LATE':''),Math.max(48,Math.min(w-48,mx+32)),Math.max(20,my-34),late||bad?'#ff7188':tint)
      }
      if(bad&&!invalid&&!full&&drag){
        let blocked=obstruction
        if(blocked<0)for(const p of planner.closed)if(blocked<0||
          Math.hypot(sx(p)-mx,sy(p)-my)<Math.hypot(sx(blocked)-mx,sy(blocked)-my))blocked=p
        const a=blocked<0?mx:sx(blocked),b=blocked<0?my:sy(blocked)
        c.save();c.setLineDash(dash);c.beginPath();c.moveTo(ux(selected),uy(selected))
        c.lineTo(a,b);c.strokeStyle='#ff405a';c.stroke();c.setLineDash([])
        c.beginPath();c.moveTo(a-7,b-7);c.lineTo(a+7,b+7);c.moveTo(a+7,b-7);c.lineTo(a-7,b+7)
        c.lineWidth=3;c.stroke();c.restore()
      }
    }
    for(let index=0;index<s.units.length;index++){
      const u=s.units[index],px=poses[4*index],py=poses[4*index+1]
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
        if(s.lens)label('TAKEOVER / '+u.id,sx(u.warning.offer.cell),sy(u.warning.offer.cell)-26,'#ff9692')
        if(FEATURES.visual.hijackFeedback){
          c.save();c.lineWidth=2;c.strokeStyle='#ff425b'
          if(!view.reduced){c.setLineDash([9,3,4,5]);c.lineDashOffset=-s.tick*2}
          c.strokeRect(px-24,py-18,48,36);c.restore()
        }
        c.lineWidth=3;ring(px,py,29,'#ff375a',1-(s.tick-u.warning.start)/(HZ*u.warning.seconds))
        c.setLineDash(dash);c.lineDashOffset=view.reduced?0:-(s.tick%11)
        if(!masked)path(u.path,u.pathIndex,'#ff3456')
        c.lineDashOffset=0
      }
      if(view.baseline){c.setLineDash(dash);c.globalAlpha=.62}
      if(!masked&&!u.warning)path(u.path,u.pathIndex,view.baseline?'#ff3b5c':'#00e676',u.pathIndex+11)
      c.globalAlpha=1;c.setLineDash(solid)
      if(!gl){c.save();c.translate(px,py);c.rotate(poses[4*index+2])
      c.drawImage(sprites[poses[4*index+3]],-42,-42,136,84);c.restore()}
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
    demonstrate(s,now)
    if(waiting(s)&&!selected){
      const a=s.units[1],cell=s.schedule[1].cell,f=view.reduced?.5:(t%2)/2
      c.setLineDash(dash);c.strokeStyle='#ffde88';c.beginPath();c.moveTo(ux(a),uy(a));c.lineTo(sx(cell),sy(cell));c.stroke();c.setLineDash(solid)
      hand(ux(a)+(sx(cell)-ux(a))*f,uy(a)+(sy(cell)-uy(a))*f)
    }
    const lightning=wash>0
    if(lightning&&!flash&&audible&&now-lastBolt>1500){
      lastBolt=now
      if(FEATURES.thunderDelay){
        stormDistance=stormRandom();rumble=now+300+1200*stormDistance
      }else audio.thunder()
    }
    if(now>=rumble){if(audible)audio.thunder(stormDistance);rumble=Infinity}
    flash=lightning
    const scene=top.parentElement!
    if(!view.reduced&&now-alarmAt<320){
      c.save();c.translate(w/2,h/2);c.scale(w,h)
      c.globalAlpha=.5*(1-(now-alarmAt)/320);c.fillStyle=edge;c.fillRect(-.5,-.5,1,1);c.restore()
    }
    if(now-stolenAt<430&&!view.reduced){
      const dest=s.schedule[stolenId]
      if(dest&&visible(s,dest,pointer)){
        c.save();c.globalAlpha=1-(now-stolenAt)/430;c.lineWidth=4;c.strokeStyle='#ff385c'
        c.beginPath();c.moveTo(sx(stolenFrom),sy(stolenFrom));c.lineTo(sx(dest.cell),sy(dest.cell));c.stroke();c.restore()
      }
    }
    profile?.begin()
    if(view.renderOnly&&FEATURES.windowRelight&&!s.config.tutorial&&s.tick>=s.limit&&!s.config.endless&&!view.reduced){
      if(view.ending<0)view.ending=now
      const f=Math.max(0,1-(now-view.ending)/3000)
      scene.style.transformOrigin='72% 55%'
      scene.style.transform='scale('+(1+.35*f*f)+')'
    }else if(FEATURES.visual.cameraChoreo){
      if(view.reduced||view.renderOnly||down||selected)choreography.cancel(scene.style)
      else{
        choreography.paint(scene.style,now)
        const age=now-goldTime
        if(age<90&&FEATURES.visual.dropoffJuice)
          scene.style.transform+=' translateY('+2*Math.sin(age*.11)*(1-age/90)+'px)'
      }
    }else if(down||selected){scene.style.transform=''
    }else if(now-stolenAt<220&&!view.reduced){
      const f=(now-stolenAt)/220
      scene.style.transform='translateX('+6*Math.sin(f*Math.PI)*(1-f)+'px)'
    }else if(!view.reduced&&now-clutch<400){
      scene.style.transformOrigin=sx(focus)+'px '+sy(focus)+'px'
      scene.style.transform='scale('+(1+.055*Math.sin(Math.PI*(now-clutch)/400))+')'
    }else if(!view.reduced&&now-goldTime<240){
      const age=now-goldTime
      scene.style.transformOrigin='50% 50%'
      scene.style.transform='scale('+(1+.014*Math.sin(Math.PI*age/240))+') translateY('+2*Math.sin(age*.11)*Math.max(0,1-age/90)+'px)'
    }else if(!view.reduced&&now-shake<150){
      const power=6*(1-(now-shake)/150)
      scene.style.transform='translate('+Math.sin(now)*power+'px,'+Math.cos(now*.7)*power+'px)'
    }else if(scene.style.transform)scene.style.transform=''
    profile?.mark('cameraChoreo')
    if(profile)profile.frames++
    if(now-loss<550&&!view.reduced){
      c.save();c.translate(w/2,h/2);c.scale(w,h);c.globalAlpha=1-(now-loss)/550
      c.fillStyle=edge;c.fillRect(-.5,-.5,1,1);c.restore()
    }
    if(now-goldTime<600){
      c.fillStyle='#ffdb73'
      for(const p of gold){
        const age=(now-p.time)/600
        if(age>=1)continue
        c.fillStyle=p.vx>0?'#ffea99':'#ffbd49'
        c.globalAlpha=1-age
        const spread=view.reduced?.15:1
        c.fillRect(sx(p.cell)+spread*p.vx*age,sy(p.cell)+spread*(65*age*age-age*p.vy),3,3)
      }
      c.globalAlpha=1
    }
    while(bursts.length&&now-bursts[0].start>1100)bursts.shift()
    for(const v of bursts){
      const a=sx(v.cell),b=sy(v.cell),age=(now-v.start)/1100,color=v.good?'#50ffb7':'#ff6880'
      if(!view.reduced){c.globalAlpha=1-age;ring(a,b,10+36*age,color)}
      let topY=b-15-(view.reduced?0:age*32)
      for(const other of bursts){
        if(other===v)break
        if(other.top!==undefined&&Math.abs(sx(other.cell)-a)<145&&Math.abs(other.top-topY)<24)topY=other.top-26
      }
      v.top=topY
      label(v.text,a,topY,color);c.globalAlpha=1
    }
    if(view.lab&&view.capture&&(!view.three||gl)){
      view.capture(gl?[gl.canvas,top]:layers.map(layer=>layer.canvas))
      view.capture=undefined
    }
    if(view.lab)view.renderMs=view.renderMs*.96+(performance.now()-began)*.04
    frames++
    if(now-sample>=1000){view.fps=Math.round(frames*1000/(now-sample));frames=0;sample=now}
    if(!s.done||view.renderOnly||view.lab)frame=requestAnimationFrame(draw)
  }
  frame=requestAnimationFrame(draw)
  return ()=>{
    disposed=true;release();view.stub?.dispose();top.oncontextmenu=null
    top.ondblclick=null
    globalThis.removeEventListener?.('keydown',fit)
    globalThis.removeEventListener?.('keydown',dismiss)
    cancelAnimationFrame(frame);observer.disconnect();top.parentElement?.style.removeProperty('transform-origin');top.parentElement?.style.removeProperty('transform')
    top.onpointerdown=top.onpointermove=top.onpointerup=top.onpointercancel=top.onpointerleave=top.onwheel=null
  }
}
