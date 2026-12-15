import {FEATURES} from '../arcade/config'
import {mount,type View} from '../arcade/view'
import type { Field } from './field'
import {anomalies,compare,traffic,medical,drone} from './bengaluru'
import {trace,routePlanner,type Command} from './command'
import {scanRadius} from '../game/state'
import type {Grid,Point} from '../types/api'
import { Radar, wardGuide, junctions, beaconLight, type Scan } from './recon'
import type { Pins } from '../game/state'
import { ScanEye, X as Close } from 'lucide-react'
import { entityAt, inspect, motion, type Inspection, type Selection } from './entities'
import { drawLens, lensTexture, missingTexture } from './lens'
import { useEffect, useRef, useState } from 'react'
import type { City } from '../types/api'
import { audio } from '../audio/engine'
import type { ReplayEngine, Trajectory, SharedClock } from '../engine/replay'
import { Camera, projectX as X, projectY as Y, worldHeight, worldWidth } from './projection'
import { bakeCity, clinic, pickParcel, type Brush } from './city'
import { Weather } from './weather'

type Props = {
  city: City
  data: Trajectory
  replay: ReplayEngine
  outcome?:{critical:Set<number>;review:boolean;focus?:Point}
  ghost?: ReplayEngine
  intensity: number
  heat: boolean
  roads: boolean
  loop: boolean
  baseline?: boolean
  shared?: SharedClock
  sound?: boolean
  surge?:number
  pontoon?:boolean
  evidence?:number[]
  arcade?:View
  field?:Field
  flight?:{point:Point;start:number;gaps?:Grid}
  deploy?:(point:Point)=>void
  cinematic?:{point:Point;start:number}
  onFps?:(value:number)=>void
  command?:Command
  scan?:Scan
  dropGuide?:boolean
  beacons?:Pins
  camera?: Camera
  onView?: () => void
  preview?: HTMLCanvasElement
  readout: (tick:number, fps:number, playing:boolean)=>void
  pick: (x:number,y:number)=>void
}

const replayCities=new WeakMap<Trajectory,ReturnType<typeof bakeCity>>()
const cacheByClock=new WeakMap<SharedClock,ReturnType<typeof bakeCity>>()
const dashed=[1.6,1], solid:number[]=[]
const red='#FF3B5C', green='#00E676'
function trails(c:Brush,engine:ReplayEngine,tick:number,baseline:boolean,scale:number) {
  c.globalAlpha=baseline?.72:1
  c.lineJoin='round'
  c.setLineDash(baseline?dashed:solid)
  for(let j=0;j<engine.tracks.length;j++) {
    const t=engine.tracks[j], path=t.route.path
    const f=motion(t,tick), i=Math.floor(f)
    c.beginPath()
    for(let n=0;n<=i;n++) {
      const p=path[n]
      c.lineTo(X(p[0]+.5,p[1]+.5),Y(p[0]+.5,p[1]+.5))
    }
    const p=path[i],q=path[i+1]??p
    const x=p[0]+.5+(q[0]-p[0])*(f-i), y=p[1]+.5+(q[1]-p[1])*(f-i)
    c.lineTo(X(x,y),Y(x,y))
    c.lineWidth=Math.max(.38,2/scale)*(baseline?1.65:1)
    c.strokeStyle=baseline?red:green
    c.stroke()
  }
  c.globalAlpha=1
  c.setLineDash(solid)
}

// Reuse two siren phases. Draw in local vehicle coordinates, nose toward +X.
function vehicleSprite(blue:boolean|null) {
  const s=document.createElement('canvas')
  s.width=208
  s.height=128
  const c=s.getContext('2d')!
  c.translate(64,64)
  const light=c.createLinearGradient(19,0,136,0)
  light.addColorStop(0,'#fffbd3b0')
  light.addColorStop(1,'#e8fffc00')
  c.fillStyle=light
  c.beginPath()
  c.moveTo(19,-9);c.lineTo(137,-47);c.lineTo(137,47);c.lineTo(19,9);c.fill()
  c.fillStyle='#040c16'
  c.fillRect(-27,-16,54,35)
  c.fillStyle='#668ca4'
  c.fillRect(-25,9,50,8)
  c.fillStyle='#08141e'
  c.fillRect(-19,13,9,7);c.fillRect(11,13,9,7)
  c.fillStyle='#cee7f3'
  c.fillRect(-28,-17,34,31)
  c.fillStyle='#f3f8ff'
  c.fillRect(-25,-16,31,27)
  c.fillRect(6,-12,20,24)
  c.fillStyle='#ff3353'
  c.fillRect(-25,11,28,3)
  c.fillStyle='#fff6be'
  c.fillRect(24,-11,3,6);c.fillRect(24,5,3,6)
  c.fillStyle='#193d54'
  c.fillRect(10,-12,9,24)
  c.fillStyle='#fc264d'
  c.fillRect(-17,-3,16,6);c.fillRect(-12,-8,6,16)
  for(let i=0;i<2;i++){
    c.fillStyle=blue===null?'#c697ee':Boolean(i)===blue?(i?'#008cff':'#ff1636'):(i?'#18416c':'#86253b')
    c.fillRect(2,i?0:-13,7,13)
    if(Boolean(i)===blue) c.fillRect(2,i?1:-16,7,15)
  }
  return s
}

function vehicles(c:Brush,replay:ReplayEngine,time:number,seconds:number,scale:number,sprites:HTMLCanvasElement[],field?:Field) {
  for(let n=0;n<replay.tracks.length;n++) {
    const t=replay.tracks[n], path=t.route.path, f=motion(t,time), i=Math.floor(f)
    const p=path[i],q=path[i+1]??p,a=path[i+1]?p:path[i-1]??p
    const x=p[0]+.5+(q[0]-p[0])*(f-i),y=p[1]+.5+(q[1]-p[1])*(f-i)
    const unit=Math.max(.037, .39/scale)*(field?1.85:1)
    c.save()
    c.translate(X(field?.units[n].x??x,field?.units[n].y??y),Y(field?.units[n].x??x,field?.units[n].y??y))
    c.rotate(Math.atan2(Y(q[0],q[1])-Y(a[0],a[1]),X(q[0],q[1])-X(a[0],a[1])))
    c.imageSmoothingEnabled=false
    c.drawImage(sprites[(Math.floor(seconds*6)+n)%2],-64*unit,-64*unit,208*unit,128*unit)
    c.restore()
  }
}

function calls(c:Brush,data:Trajectory,replay:ReplayEngine,seconds:number,scale:number,tick:number,visible?:(index:number)=>boolean) {
  const radius=Math.max(.74,5/scale)
  c.lineWidth=1.6/scale
  for(let i=0;i<data.incidents.length;i++) {
    if(visible&&!visible(i))continue
    const p=data.incidents[i],x=X(p[0]+.5,p[1]+.5),y=Y(p[0]+.5,p[1]+.5)
    const served=(replay.servedAt.get(p[1]*128+p[0])??Infinity)<=tick
    const timeout=!served && tick>=data.budget_ticks
    const r=served?radius*.54:radius
    c.strokeStyle=served?green:timeout?red:'#ffbc55'
    c.fillStyle='#08131ed9'
    c.beginPath()
    c.arc(x,y,r,0,Math.PI*2)
    c.fill();c.stroke()
    if(timeout) {
      c.beginPath()
      c.moveTo(x-r*1.4,y);c.lineTo(x+r*1.4,y);c.stroke()
    } else if(!served) {
      const phase=(seconds*.9+i*.073)%1
      c.globalAlpha=1-phase
      c.beginPath();c.arc(x,y,r*(1+phase),0,Math.PI*2);c.stroke()
      c.globalAlpha=1
      c.fillStyle='#ffbc55'
      c.fillRect(x-r*.22,y-r*.22,r*.44,r*.44)
    }
  }
}

function outcomeMarks(c:Brush,cam:Camera,data:Trajectory,engine:ReplayEngine,tick:number,view:NonNullable<Props['outcome']>){
  const complete=tick>=engine.duration
  c.save()
  c.textAlign='center';c.textBaseline='middle'
  const badges:number[][]=[]
  for(const [x,y] of data.incidents){
    const key=y*128+x,served=(engine.servedAt.get(key)??Infinity)<=tick
    const px=cam.left+X(x+.5,y+.5)*cam.scale,py=cam.top+Y(x+.5,y+.5)*cam.scale
    if(!served&&!complete){
      c.fillStyle='#071521';c.strokeStyle='#ffd796';c.lineWidth=1.5
      c.beginPath();c.arc(px,py,5,0,2*Math.PI);c.fill();c.stroke()
      continue
    }
    const color=served?'#7affbf':'#ffbd61'
    c.globalAlpha=served&&view.review?.45:1
    c.fillStyle='#061321';c.strokeStyle=color;c.lineWidth=2
    c.beginPath();c.arc(px,py,served?8:11,0,2*Math.PI);c.fill();c.stroke()
    c.font='bold 14px system-ui';c.fillStyle=color;c.fillText(served?'\u2713':'!',px,py)
    if(!served&&view.critical.has(key)){
      const bx=Math.max(34,Math.min(cam.width-34,px))
      let by=py>49?py-40:py+40
      while(badges.some(([u,v])=>Math.abs(u-bx)<68&&Math.abs(v-by)<18))by+=18
      if(by>cam.height-10)by=py-40
      badges.push([bx,by])
      c.beginPath();c.moveTo(px,py+(by<py?-11:11));c.lineTo(bx,by);c.stroke()
      c.fillStyle='#ffbd61';c.fillRect(bx-32,by-8,64,16)
      c.fillStyle='#201207';c.font='bold 11px monospace';c.fillText('! MISSED',bx,by)
    }
  }
  if(view.focus){
    const [x,y]=view.focus
    const p=cam.project(x+.5,y+.5)
    c.globalAlpha=1;c.lineWidth=3;c.strokeStyle='white'
    c.beginPath();c.arc(p.x,p.y,19,0,Math.PI*2);c.stroke()
    c.strokeRect(p.x-22,p.y-22,44,44)
  }
  c.restore()
}

export default function CityCanvas(props:Props) {
  const live=useRef(props)
  useEffect(()=>{live.current=props},[props])
  const [lens,setLens]=useState(false)
  const [card,setCard]=useState<Inspection|null>(null)
  // Keep the inspector open when the audit preview replaces the witness layer.
  const retained=useRef<{replay:ReplayEngine;selection:Selection}|null>(null)
  const [channel,setChannel]=useState(0)
  const [hint,setHint]=useState('')
  const filter=useRef(0)
  useEffect(()=>{filter.current=channel},[channel])
  const activeLens=useRef(false)
  const close=useRef<()=>void>(()=>{})
  useEffect(()=>{activeLens.current=lens},[lens])
  useEffect(()=>{
    function toggle(e:KeyboardEvent){
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey||document.querySelector('dialog[open]')||e.target instanceof HTMLTextAreaElement||(e.target instanceof HTMLInputElement&&e.target.type!=='range')) return
      if(!live.current.arcade&&!live.current.outcome&&!live.current.field&&!live.current.cinematic&&e.code==='KeyX')setLens(on=>!on)
      if(e.key==='Escape')close.current()
    }
    window.addEventListener('keydown',toggle)
    return ()=>window.removeEventListener('keydown',toggle)
  },[])
  const ground=useRef<HTMLCanvasElement>(null), street=useRef<HTMLCanvasElement>(null)
  const roofs=useRef<HTMLCanvasElement>(null), hud=useRef<HTMLCanvasElement>(null)
  const {city,data,replay,roads,heat,shared}=props
  const camera=useRef(props.camera??new Camera())
  useEffect(()=>{
    const top=hud.current!, cam=camera.current
    const back=ground.current!.getContext('2d')!, low=street.current!.getContext('2d')!
    const buildings=roofs.current!.getContext('2d')!, high=top.getContext('2d')!
    const layers=[back,low,buildings,high]
    const bridgeClosed=data.blocked_edges?.some(([a,b])=>a[1]===72&&b[1]===72&&
      Math.min(a[0],b[0])===63&&Math.max(a[0],b[0])===64)||
      data.blocked_roads.some(([x,y])=>y===72&&(x===63||x===64))
    const field=live.current.field
    let plan=data
    const gaps=anomalies(data)
    const sprites=[vehicleSprite(false),vehicleSprite(true),vehicleSprite(null)]
    const share=shared&&!data.observed_mask?.some(row=>row.some(v=>v<255))
    const recorded=live.current.arcade?.renderOnly
    const cache=(recorded&&replayCities.get(data)) || (share && shared && cacheByClock.get(shared)) || bakeCity(city,data,roads,heat,!!live.current.arcade&&FEATURES.windowRelight)
    if(recorded)replayCities.set(data,cache)
    if(share&&shared) cacheByClock.set(shared,cache)
    if(live.current.arcade)return mount(live.current.arcade,layers,cam,data,cache,sprites)
    const motionSetting=matchMedia('(prefers-reduced-motion: reduce)')
    const scene=top.parentElement!
    const blast=data.cards.includes('substation_overload')
    let manual=false,push=0,shakeAt=-1000,timeoutAt=-1000,previousTick=0,flashing=false,lastAudio=-100
    const vignette=high.createRadialGradient(0,0,.12,0,0,.72)
    vignette.addColorStop(0,'#ff173300')
    vignette.addColorStop(1,'#ff1733b0')

    const weather=new Weather(city,data)
    const radar=new Radar(data,replay)
    const dots=junctions(city.road_mask)
    let frozenTime=0
    let dirty=true,ratio=1,drag=-1,lastX=0,lastY=0
    let startX=0,startY=0,dragged=false
    let selected:Selection|null=retained.current?.replay===replay?retained.current.selection:null, info:Inspection|null=null, inspected=-1
    let saved:{zoom:number;dx:number;dy:number}|null=null
    if(selected?.kind==='unit')saved={zoom:cam.zoom,dx:cam.dx,dy:cam.dy}
    const planRoute=routePlanner(city,data)
    let unit=0,previewPath:Point[]|undefined,lastTarget=''
    const missing=data.observed_mask?.some(row=>row.some(v=>v<255))?missingTexture(data.observed_mask):null
    let lastChannel=-1
    let texture:HTMLCanvasElement|null|undefined
    function unlock(restore=true){
      if(saved&&restore){
        cam.zoom=saved.zoom
        cam.dx=saved.dx
        cam.dy=saved.dy
        cam.pan(0,0)
        dirty=true
      }
      saved=null
      unit=0;previewPath=undefined;lastTarget=''
      setHint('')
      selected=null
      info=null
      setCard(null)
    }
    close.current=unlock
    const storm=field?top.closest('.storm'):null
    const topBar=storm?.querySelector('.stormTop')
    const dock=storm?.querySelector('.stormBottom')
    function resize() {
      const w=top.clientWidth,h=top.clientHeight
      if(!w || !h) return
      ratio=Math.min(devicePixelRatio,shared?1.5:2)
      if(field){
        if(!manual)cam.reset()
        cam.resize(w,h,0,h*.02)
      }else cam.resize(w,h)
      for(const layer of layers) {
        if(layer.canvas.width===Math.round(w*ratio)&&layer.canvas.height===Math.round(h*ratio))continue
        layer.canvas.width=Math.round(w*ratio)
        layer.canvas.height=Math.round(h*ratio)
      }
      dirty=true
    }
    let panOnly=false
    function down(e:PointerEvent) {
      if(!e.isPrimary||drag!==-1||e.button<0||e.button>2)return
      panOnly=e.button!==0
      if(panOnly)e.preventDefault()
      if(field){field.x=e.offsetX;field.y=e.offsetY}else if(live.current.scan)radar.move(e)
      manual=true;drag=e.pointerId;dragged=false
      startX=lastX=e.clientX;startY=lastY=e.clientY
      top.setPointerCapture(drag)
    }
    // In tactical freeze the unlogged, low-priority calls remain hidden until
    // scanned. Ground truth still exposes every call for the X comparison.
    function visible(i:number){
      const {evidence,flight}=live.current
      if(!evidence||evidence.includes(i)||activeLens.current&&filter.current===1)return true
      const [x,y]=data.incidents[i]
      if(x<64)return true
      if(flight&&(x-flight.point[0])**2+(y-flight.point[1])**2<=scanRadius**2)
        return motionSetting.matches||performance.now()-flight.start>=1500
      return (data.observed_mask?.[y>>2]?.[x>>2]??255)===255&&
        (data.priority_grid?.[y>>2]?.[x>>2]??0)>=153
    }
    function destination(e:PointerEvent){
      const hit=entityAt(cam,replay,data,replay.currentTick,e.offsetX,e.offsetY,visible)
      const p=pickParcel(cam,e.offsetX,e.offsetY,cache.boxes)
      const target:Point=hit?.kind==='sos'?data.incidents[hit.index]:[Math.floor(p.x),Math.floor(p.y)]
      const key=target.join(',')
      if(key!==lastTarget){
        lastTarget=key
        previewPath=planRoute(unit,target)
        setHint('A'+unit+' / '+(previewPath?'Depot ETA '+(previewPath.length-1)+' ticks / 5 IC / Click to confirm':'Choose a reachable road or SOS')+' / Esc cancels')
      }
      return target
    }
    function move(e:PointerEvent) {
      if(unit&&live.current.command&&drag===-1){destination(e);return}
      if(field){
        field.x=e.offsetX;field.y=e.offsetY
        if(drag===-1)return
        field.manualUntil=performance.now()+5000
      }else if(live.current.scan){radar.move(e);if(drag===-1)return}
      if(e.pointerId===drag) {
        if(!dragged&&Math.hypot(e.clientX-startX,e.clientY-startY)<5)return
        if(!dragged&&selected?.kind==='unit')unlock(false)
        dragged=true
        cam.pan(e.clientX-lastX,e.clientY-lastY)
        lastX=e.clientX;lastY=e.clientY;dirty=true
        return
      }
      const p=pickParcel(cam,e.offsetX,e.offsetY,cache.boxes)
      live.current.pick(Math.floor(p.x),Math.floor(p.y))
    }
    function up(e:PointerEvent){
      if(e.pointerId!==drag)return
      // A fast flick can end before the first pointermove is delivered.
      if(dragged||Math.hypot(e.clientX-startX,e.clientY-startY)>=5)move(e)
      drag=-1
      if(field)field.manualUntil=performance.now()+5000
      if(dragged||panOnly)return
      if(field){
        const scan=live.current.scan
        field.x=e.offsetX;field.y=e.offsetY
        if(!dragged&&scan&&replay.playing)field.tap(cam,scan.log,scan.logged)
        return
      }
      if(live.current.scan){
        radar.move(e);radar.hit(cam,replay.currentTick,live.current.scan)
        if(activeLens.current){
          const item=entityAt(cam,replay,data,replay.currentTick,e.offsetX,e.offsetY)
          if(item?.kind==='sos'){selected=item;inspected=-1;return}
        }
        const ring=radar.rings.find(r=>{
          const p=cam.project(r.x,r.y)
          return Math.hypot(p.x-e.offsetX,p.y-e.offsetY)<=12
        })
        selected=ring?{kind:'sos',index:ring.id}:null
        if(!selected)unlock()
        inspected=-1
        return
      }
      const tick=shared?shared.engine.currentTick:replay.currentTick
      const hit=entityAt(cam,replay,data,tick,e.offsetX,e.offsetY,visible)
      if(live.current.deploy){
        const p=cam.inverse(e.offsetX,e.offsetY)
        unlock()
        live.current.deploy([Math.floor(p.x),Math.floor(p.y)])
        return
      }
      const command=live.current.command
      if(command?.ghosts)return
      if(command&&unit&&hit?.kind==='unit'&&hit.index!==unit-1){
        unit=replay.tracks[hit.index].route.id
        previewPath=undefined;lastTarget=''
        setHint('A'+unit+' / Choose a road or SOS / 5 IC / Esc cancels')
        return
      }
      if(command&&unit){
        const point=destination(e)
        if(previewPath){command.confirm(unit,point);unlock()}
        return
      }
      if(command&&hit?.kind==='unit'){
        unlock()
        unit=replay.tracks[hit.index].route.id
        setHint('A'+unit+' / Choose a road or SOS / 5 IC / Esc cancels')
        return
      }
      if(!hit){unlock();return}
      if(hit.kind==='unit'&&!saved)saved={zoom:cam.zoom,dx:cam.dx,dy:cam.dy}
      if(hit.kind==='sos')saved=null
      selected=hit
      inspected=-1
    }
    function leave(){if(field)field.x=-1000;if(unit){previewPath=undefined;lastTarget='';setHint('A'+unit+' / Select road or SOS / Esc cancels')}radar.x=-10000;live.current.pick(-1,-1)}
    function wheel(e:WheelEvent) {
      manual=true
      if(field)field.manualUntil=performance.now()+5000
      e.preventDefault()
      cam.zoomAt(e.offsetX,e.offsetY,Math.exp(-Math.max(-250,Math.min(250,e.deltaY*(e.deltaMode?16:1)))*.0018))
      dirty=true
    }
    function reset(){unlock(false);manual=false;cam.reset();dirty=true}
    const observer=new ResizeObserver(resize)
    observer.observe(top)
    if(topBar)observer.observe(topBar)
    if(dock)observer.observe(dock)
    resize()
    top.addEventListener('wheel',wheel,{passive:false})
    top.onpointerdown=down;top.onpointermove=move;top.onpointerup=up;top.onlostpointercapture=top.onpointercancel=(e:PointerEvent)=>{if(drag===e.pointerId)drag=-1}
    top.oncontextmenu=top.onauxclick=(e:MouseEvent)=>e.preventDefault()
    top.onpointerleave=leave;top.ondblclick=reset

    function clear(c:Brush) {
      c.setTransform(ratio,0,0,ratio,0,0)
      c.clearRect(0,0,cam.width,cam.height)
      c.translate(cam.left,cam.top)
      c.scale(cam.scale,cam.scale)
    }
    let particleTime=0,frame=0,last=performance.now(),sample=last,frames=0,fps=0,hold=0,display=-1
    function draw(now:number) {
      const opts=live.current
      const elapsed=Math.max(0,now-last)
      last=now
      if(shared) shared.frame(now)
      else if(replay.playing) {
        hold=0
        particleTime+=elapsed/1000
        if(!field||now>=field.stopUntil)replay.advance(elapsed)
      } else if(opts.loop && replay.currentTick===replay.duration) {
        hold+=elapsed
        if(hold>=2200) {hold=0;replay.play()}
      }
      const tick=shared?shared.engine.currentTick:replay.currentTick
      if(!opts.beacons)frozenTime=now/1000
      const seconds=field?particleTime:shared?tick/shared.engine.tickRate:frozenTime
      const w=cam.width,h=cam.height,reduced=motionSetting.matches
      const playing=shared?shared.engine.playing:replay.playing
      if(opts.cinematic){
        const {point,start}=opts.cinematic
        const t=reduced?1:Math.max(0,Math.min(1,(now-start-1250)/3400))
        const zoom=1+2.6*t*t*(3-2*t)
        if(cam.zoom!==zoom){
          cam.zoom=zoom;cam.dx=0;cam.dy=0
          const target=cam.project(point[0]+.5,point[1]+.5)
          cam.pan(w/2-target.x,h*.44-target.y)
          dirty=true
        }
      }
      if(field){
        field.positions()
        activeLens.current=field.holding
        if(plan!==field.data){plan=field.data;lastChannel=-1}
        const focus=opts.scan&&field.focus(opts.scan.logged)
        if(cam.zoom>1&&focus&&!reduced&&playing&&drag===-1&&now>field.manualUntil){
          const dx=cam.dx,dy=cam.dy,a=1-Math.exp(-elapsed/3700)
          cam.pan(a*(w*.56-cam.left-focus.x*cam.scale),a*(h*.44-cam.top-focus.y*cam.scale))
          if(Math.abs(dx-cam.dx)+Math.abs(dy-cam.dy)>.003)dirty=true
        }
      }
      if(!field&&opts.scan&&!manual&&!reduced&&tick>0&&push<1) {
        const amount=Math.min(1,tick/105)
        if(amount-push>.02||amount===1){
          push=amount
          cam.zoomAt(w*.91,h*.52,(1+.16*push*push*(3-2*push))/cam.zoom)
          dirty=true
        }
      }
      if(blast && (opts.scan||shared) && previousTick<12 && tick>=12 && tick<30){
        shakeAt=now
        if(opts.sound) audio.thunder()
      }
      const scan=opts.scan
      if(tick===replay.duration && previousTick<tick && plan.missed.length &&
        (field||shared||scan&&radar.rings.some(r=>!r.rescued&&!scan.logged.includes(r.id)))){
        shakeAt=timeoutAt=now
        if(field)field.lossAt=now
        if(field&&!field.holding&&!reduced){cam.zoomAt(w*.6,h*.45,1.045);dirty=true}
        if(opts.sound) audio.flatline()
      }
      if(opts.surge&&previousTick<opts.surge&&tick>=opts.surge&&opts.sound&&
        (opts.scan||shared&&!opts.baseline)&&playing)audio.sting()
      previousTick=tick
      const shake=Math.max(0,1-(now-shakeAt)/(shakeAt===timeoutAt?150:520))
      if(shake>0&&!reduced) {
        const power=shake*shake*13
        scene.style.transform='translate3d('+((Math.random()-.5)*power)+'px,'+((Math.random()-.5)*power)+'px,0)'
      } else if(scene.style.transform) scene.style.transform=''
      const updateAudio=opts.sound&&now-lastAudio>45
      if(updateAudio) lastAudio=now
      if(opts.scan&&selected?.kind==='unit')unlock()
      if(unit&&(!opts.command||opts.command.ghosts))unlock()
      if(selected && inspected!==Math.floor(tick)){
        inspected=Math.floor(tick)
        const next=inspect(selected,replay,data,tick)
        if(!info||info.title!==next.title||info.context!==next.context||info.zone!==next.zone||info.status!==next.status||info.priority!==next.priority){
          info=next
          setCard(next)
        }
      }
      if(selected?.kind==='unit'){
        const t=replay.tracks[selected.index],f=motion(t,tick),i=Math.floor(f)
        const p=t.route.path[i],q=t.route.path[i+1]??p
        const x=p[0]+.5+(q[0]-p[0])*(f-i),y=p[1]+.5+(q[1]-p[1])*(f-i)
        const blend=reduced?1:1-Math.exp(-elapsed/115)
        const before=cam.zoom,dx=cam.dx,dy=cam.dy
        cam.zoom+=blend*(Math.max(2.25,cam.zoom)-cam.zoom)
        cam.pan(blend*(w/2-cam.left-X(x,y)*cam.scale),blend*(h/2-cam.top-Y(x,y)*cam.scale))
        if(Math.abs(dx-cam.dx)+Math.abs(dy-cam.dy)>.001||cam.zoom-before>.000001) dirty=true
      }
      const scale=cam.scale
      const intensity=Math.max(0,Math.min(1,opts.intensity))
      if(dirty) {
        clear(back);clear(buildings)
        back.imageSmoothingEnabled=buildings.imageSmoothingEnabled=scale<5
        back.drawImage(cache.ground,0,0,worldWidth,worldHeight)
        buildings.drawImage(cache.buildings,0,0,worldWidth,worldHeight)
        opts.onView?.()
        dirty=false
      }
      clear(low)
      weather.flood(low,seconds,tick/replay.duration,intensity)

      if(!opts.cinematic&&!reduced)traffic(low,seconds,scale)
      clear(high)
      if(opts.cinematic){
        const {point,start}=opts.cinematic
        const elapsed=now-start
        high.setTransform(ratio,0,0,ratio,0,0)
        high.fillStyle='rgba(1,5,14,.77)';high.fillRect(0,0,w,h)
        if(elapsed>2700){
          const p=cam.project(point[0]+.5,point[1]+.5)
          const pulse=reduced?.5:((elapsed-2700)%1200)/1200
          high.strokeStyle='#ff653b';high.lineWidth=2;high.globalAlpha=1-pulse
          high.beginPath();high.arc(p.x,p.y,9+42*pulse,0,Math.PI*2);high.stroke()
          high.globalAlpha=1;high.fillStyle='#ffac51'
          high.beginPath();high.arc(p.x,p.y,6,0,Math.PI*2);high.fill()
          high.font='bold 14px monospace';high.fillText('SOS',p.x-12,p.y-18)
        }
        frame=requestAnimationFrame(draw)
        return
      }
      if(activeLens.current||(!field&&opts.beacons)){
        // null caches failure for this payload. Never retry a broken layer every frame.
        try{
          const mode=activeLens.current?filter.current:-1
          if(mode!==lastChannel){
            lastChannel=mode
            texture=mode===2?missing:lensTexture(mode===1?plan.true_risk_grid:plan.priority_grid)
          }
          if(texture)drawLens(high,texture)
          if(missing&&mode!==1&&mode!==2)drawLens(high,missing)
        }catch{
          texture=null
        }
        if(field&&!texture){
          high.save();high.transform(1,.21,-.32,.77,X(0,0),Y(0,0))
          high.fillStyle='#14cfff66';high.fillRect(0,0,64,128)
          high.fillStyle='#ffad5833';high.fillRect(64,0,64,128);high.restore()
        }else if(!texture&&activeLens.current&&filter.current!==2){
          activeLens.current=false
          setLens(false)
        }
      } else if(opts.preview) high.drawImage(opts.preview,0,0,worldWidth,worldHeight)
      if(opts.roads){
        const flooded=opts.surge!==undefined&&tick>=opts.surge
        high.save()
        high.translate(X(64,72.5),Y(64,72.5))
        high.rotate(Math.atan(.21))
        high.fillStyle='#0a1525';high.fillRect(-6,-1.6,12,3.6)
        high.fillStyle=flooded?'#115682':'#4d6880';high.fillRect(-6,-1.6,12,3.1)
        high.fillStyle='#d6eaff'
        for(let k=-6;k<6;k+=2)high.fillRect(k,-.1,1,.2)
        if(flooded){
          const age=tick-opts.surge!
          const reach=reduced?10:Math.min(10,1+Math.floor(age/2))
          high.fillStyle='#03aaffae';high.fillRect(-reach,-2,reach*2,4)
          high.fillStyle='#94eeff'
          for(let j=-reach;j<reach;j++)high.fillRect(j,Math.round(Math.sin(j+(reduced?0:age*.16))),.8,.28)
        }
        for(let k=-6;k<6;k++){
          high.fillStyle=k%2?'#24394e':'#fab24a'
          high.fillRect(k,-1.8,1,.42);high.fillRect(k,1.2,1,.42)
        }
        if(opts.pontoon){
          for(let k=-7;k<=7;k++){
            high.fillStyle=k%2?'#85e2df':'#3fa2b0';high.fillRect(k,-1.9,.92,3.8)
            high.fillStyle='#ffbe55';high.fillRect(k,-2.15,.85,.4);high.fillRect(k,1.8,.85,.4)
          }
        }else if(bridgeClosed){
          for(let k=-3;k<=3;k++){
            high.fillStyle=k%2?'#ff2448':'white'
            high.fillRect(-.85,k*.72,1.7,.72)
          }
        }
        high.restore()
      }
      if(!opts.outcome&&!activeLens.current){
        medical(high,50,24,scale);medical(high,clinic.x,clinic.y,scale)
      }
      if(!opts.outcome&&scale>5&&!opts.scan&&!activeLens.current){
        high.save()
        high.translate(X(clinic.x,clinic.y),Y(clinic.x,clinic.y,6))
        high.scale(1/scale,1/scale)
        high.textAlign='center';high.font='bold 11px monospace'
        high.fillStyle='#04242bea';high.fillRect(-89,-15,178,20)
        high.fillStyle='#a6ffdf';high.fillText('WARD 14 MATERNITY CLINIC',0,0)
        high.restore()
      }
      if(field&&!field.holding){
        high.save()
        high.setTransform(ratio,0,0,ratio,0,0)
        field.shade(high,cam)
        high.restore()
      }
      if(opts.ghost) trails(high,opts.ghost,opts.outcome?opts.ghost.duration:tick,true,scale)
      if(field)field.routes(high,scale,!!opts.baseline)
      else trails(high,replay,tick,opts.baseline??opts.loop,scale)
      if(!opts.scan&&!opts.outcome)calls(high,data,replay,seconds,scale,tick,visible)
      if(opts.beacons&&(!field||opts.beacons[0]||opts.beacons[1]))beaconLight(high,dots,opts.beacons,!field)
      if(previewPath)trace(high,previewPath,scale,'#fff188')
      if(opts.command?.ghosts)for(const a of opts.command.ghosts)trace(high,a.path,scale,'#86fcff')
      if(selected?.kind==='sos'){
        const p=data.incidents[selected.index],x=X(p[0]+.5,p[1]+.5),y=Y(p[0]+.5,p[1]+.5)
        high.strokeStyle='#fff'
        high.lineWidth=2/scale
        high.beginPath()
        high.arc(x,y,Math.max(11/scale,1.2),0,Math.PI*2)
        high.stroke()
        high.strokeRect(x-15/scale,y-15/scale,30/scale,30/scale)
      }
      vehicles(high,replay,tick,seconds,scale,sprites,field)
      // A locator above the roofs keeps a unit visible even in a narrow alley.
      for(let n=0;n<replay.tracks.length;n++) {
        const t=replay.tracks[n], k=motion(t,tick), i=Math.floor(k)
        const p=t.route.path[i],q=t.route.path[i+1]??p
        const x=p[0]+.5+(q[0]-p[0])*(k-i),y=p[1]+.5+(q[1]-p[1])*(k-i)
        const u=X(field?.units[n].x??x,field?.units[n].y??y),v=Y(field?.units[n].x??x,field?.units[n].y??y)
        if(updateAudio){
          const dx=2*(cam.left+scale*u)/w-1,dy=2*(cam.top+scale*v)/h-1
          const step=Math.floor(tick)
          audio.siren(n+(shared&&opts.baseline?3:0),dx,dy,playing&&step<t.route.ticks&&t.steps[step+1]!==t.steps[step])
        }
        high.strokeStyle=selected?.kind==='unit'&&selected.index===n?'#fff':(opts.baseline??opts.loop)?red:green
        high.lineWidth=1.5/scale
        high.beginPath();high.arc(u,v,Math.max(12/scale,1.3),0,Math.PI*2);high.stroke()
        high.fillStyle='#05121e'
        high.fillRect(u-11/scale,v-30/scale,22/scale,14/scale)
        high.fillStyle='white'
        high.save();high.translate(u,v);high.scale(1/scale,1/scale)
        high.font='bold 10px monospace'
        high.fillText(labels[n],-6,-20)
        high.restore()
      }
      if(opts.flight)drone(high,opts.flight.point,data,now-opts.flight.start,scale,reduced,opts.flight.gaps)
      high.setTransform(ratio,0,0,ratio,0,0)
      if(opts.outcome)outcomeMarks(high,cam,data,replay,tick,opts.outcome)
      if(opts.dropGuide)wardGuide(high,cam)
      if(field&&opts.scan&&opts.beacons){
        if(!field.holding)field.overlay(high,cam,opts.scan.logged,opts.beacons,reduced)
      }else if(opts.scan&&!activeLens.current)radar.draw(high,cam,tick,reduced?0:seconds,opts.scan)
      else if(opts.scan){
        high.save()
        high.translate(cam.left,cam.top);high.scale(scale,scale)
        calls(high,data,replay,seconds,scale,tick)
        high.restore()
      }
      if(!field&&activeLens.current)compare(high,cam,gaps,reduced?0:now/1000)
      const flash=weather.sky(high,w,h,seconds,intensity,reduced)
      if(flash&&!flashing&&opts.sound&&(!shared||playing)) audio.thunder()
      flashing=flash
      const pulse=1-(now-timeoutAt)/750
      if(pulse>0){
        high.save()
        high.translate(w/2,h/2)
        high.scale(w,h)
        high.fillStyle=vignette
        high.globalAlpha=pulse*(reduced?.18:1)
        high.fillRect(-.5,-.5,1,1)
        high.restore()
      }
      frames++
      if(now-sample>=1000) {
        fps=Math.round(frames*1000/(now-sample));opts.onFps?.(fps);sample=now;frames=0;display=-1
      }
      if(display!==Math.floor(tick)) {
        display=Math.floor(tick)
        opts.readout(display,fps,playing)
      }
      frame=requestAnimationFrame(draw)
    }
    const labels=data.ambulances.map(a=>'A'+a.id)
    frame=requestAnimationFrame(draw)
    return ()=>{
      retained.current=selected?{replay,selection:selected}:null
      if(selected||unit)unlock()
      scene.style.transform=''
      cancelAnimationFrame(frame);observer.disconnect()
      top.removeEventListener('wheel',wheel)
      top.oncontextmenu=top.onauxclick=top.onpointercancel=null
      top.onpointerdown=top.onpointermove=top.onpointerup=top.onlostpointercapture=top.onpointerleave=top.ondblclick=null
    }
  },[city,data,replay,roads,heat,shared])
  return <div className="map" title={props.arcade||props.outcome?undefined:"Drag to pan · Wheel to zoom · Double-click to reset"}>
    <canvas ref={ground} aria-hidden/><canvas ref={street} aria-hidden/>
    <canvas ref={roofs} aria-hidden/><canvas ref={hud} aria-label="Nava-Nagara, 2029 night city and emergency fleet"/>
    {!props.arcade&&!props.shared&&!props.outcome&&!props.field&&!props.cinematic&&<button type="button" className="xray" aria-pressed={lens} title="SUTRA-9 priority lens (X)" onClick={()=>setLens(v=>!v)}>
      <ScanEye/> NEURAL X-RAY: {lens?'ON':'OFF'} <kbd>X</kbd>
    </button>}
    {hint&&<button className="orderHint" onClick={()=>close.current()}>{hint}</button>}
    {lens&&<><div className="filters">{['AI Perception','Actual Reality','Sensor Blackout'].map((label,i)=>
      <button key={label} aria-pressed={channel===i} onClick={()=>setChannel(i)}>{label}</button>)}</div>
      <div className="lensKey">{data.device?'OpenVINO':'Static'} / {channel===2?(data.observed_mask?data.observed_mask.some(row=>row.some(v=>v<255))?'Stripes = missing data':'All sensors online':'Mask unavailable'):'AI uncertainty / priority gap'}<i/></div></>}
    {card&&<section className="entity" aria-label="Map inspector">
      <button aria-label="Close inspector" onClick={()=>close.current()}><Close/></button>
      <strong>{card.title}</strong><b>{card.status}</b>
      <span>{card.zone} · {card.context}</span>
      <small>Grid priority {card.priority===null?'N/A':(card.priority/255).toFixed(2)} · Esc to close</small>
    </section>}
  </div>
}
