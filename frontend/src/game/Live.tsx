import {useEffect,useReducer,useRef,useState,type PointerEvent} from 'react'
import {Pause,Play,ScanEye,MapPin,Radio,ShieldPlus,Split,Waves} from 'lucide-react'
import CityCanvas from '../render/CityCanvas'
import {run,local} from './api'
import {Storm,payload} from './storm'
import {stormSeconds,waves,validationWave,type Act} from './waves'
import {tuning,type Chip} from './chips'
import {Counter,Reset} from './Presentation'
import {score,WIN_THRESHOLD} from './scoring'
import type {Entry} from './Signed'
import Pins from './Pins'
import SplitReplay from './SplitReplay'
import {ReplayEngine} from '../engine/replay'
import type {Audit} from './api'
import {Sandbox} from './Sandbox'
import './live.css'

type Props={reset:()=>void;validated:(entry:Entry)=>void;wave:Act;muted:boolean;toggle:()=>void;launch:(wave:Act)=>void;next:(entry:Entry)=>void;complete:(entry:Entry)=>void}
const pad=(v:number)=>String(v).padStart(2,'0')
const cards=[
  ['floor',MapPin,'Lift all hidden calls'],['fleet',Split,'Keep a Tech crew'],
  ['flood',Waves,'Rely less on maps'],['clinic',ShieldPlus,'Shift help east'],
] as const
const pct=(n:number|null)=>n===null?'—':Number(n.toFixed(1))+'%'
export function Zone({label,value,threshold=WIN_THRESHOLD}:{label:string;value:number|null;threshold?:number}){
  const pass=value!==null&&value>=100*threshold
  const [previous,setPrevious]=useState(pass)
  const [flash,setFlash]=useState(false)
  if(previous!==pass){
    setPrevious(pass)
    setFlash(pass&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
  }
  return <div className="liveZone"  data-low={value!==null&&value<100*threshold}>
    <div>{flash?<span className="reached" onAnimationEnd={()=>setFlash(false)}>{threshold*100}% REACHED</span>:label}<Counter value={value}/></div>
    <div className="rail"><i style={{width:(value??0)+'%'}}/><b style={{left:threshold*100+'%'}}/></div>
  </div>
}
function Dock({storm:s,board}:{storm:Storm;board:HTMLDivElement}){
  const drag=useRef<{id:Chip;x:number;y:number;pointer:number}|null>(null)
  const preview=useRef<HTMLDivElement>(null)
  function move(e:PointerEvent){
    if(drag.current?.pointer!==e.pointerId)return
    const node=preview.current!
    node.style.left=e.clientX+'px';node.style.top=e.clientY+'px'
    node.hidden=false
  }
  function release(e:PointerEvent){
    const d=drag.current
    if(!d||d.pointer!==e.pointerId)return
    drag.current=null;preview.current!.hidden=true
    if(e.type!=='pointerup')return
    const slot=document.elementFromPoint(e.clientX,e.clientY)?.closest<HTMLElement>('[data-slot]')
    if(slot)s.chip(d.id,Number(slot.dataset.slot))
    else if(Math.hypot(d.x-e.clientX,d.y-e.clientY)<7)s.chip(d.id)
  }
  return <div className="hand">
    <div className="beaconHand">
      <small>DRAG TO WARD 14 ROADS</small>
      <Pins live roads={s.original.city.road_mask} pins={s.pins} camera={s.camera} board={board} drop={(i,p)=>s.beacon(i,p)}/>
    </div>
    {s.wave.slots>0&&<><div className="policies">{cards.map(([id,Icon,hint])=>
      <button key={id} aria-pressed={s.slots.includes(id)} title={hint}
        onPointerDown={e=>{
          if(!e.isPrimary||e.button!==0)return
          drag.current={id,pointer:e.pointerId,x:e.clientX,y:e.clientY}
          e.currentTarget.setPointerCapture(e.pointerId)
          preview.current!.textContent=tuning.chips[id].name
        }} onPointerMove={move} onPointerCancel={release} onLostPointerCapture={release} onPointerUp={release}
        onClick={e=>{if(e.detail===0)s.chip(id)}}>
        <span><Icon size={17}/>{s.slots.includes(id)?'IN USE':''}</span>
        <b>{tuning.chips[id].name}</b><small>{hint}</small>
      </button>)}</div>
    <div className="liveSlots">{s.slots.map((id,i)=><button key={i} data-slot={i}
      onClick={()=>{if(id)s.chip(id)}}>{id?tuning.chips[id].name+' ×':'+ DROP CHIP'}</button>)}</div>
    </>}
    <button className="lensHold" aria-pressed={s.field.holding}
      onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);s.hold(true)}}
      onLostPointerCapture={()=>s.hold(false)} onPointerUp={()=>s.hold(false)} onPointerCancel={()=>s.hold(false)}>
      <ScanEye/>HOLD X</button>
    <div hidden ref={preview} className="chipDrag"/>
  </div>
}
function World({storm:s,muted,toggle,launch,finish,retry,reset}:Props&{storm:Storm;finish:()=>void;retry:()=>void}){
  const [,refresh]=useReducer(v=>v+1,0)
  const [board,setBoard]=useState<HTMLDivElement|null>(null)
  const [sandbox,edit]=useState(false)
  const [fps,setFps]=useState(0)
  const [online,connect]=useState(navigator.onLine)
  const end=useRef(finish)
  useEffect(()=>{end.current=finish},[finish])
  useEffect(()=>s.start(refresh,()=>end.current()),[s])
  useEffect(()=>{
    function net(){connect(navigator.onLine)}
    function key(e:KeyboardEvent){
      if(sandbox||e.altKey||e.metaKey||e.ctrlKey||e.repeat)return
      if(e.code==='KeyX'){
        e.preventDefault()
        s.hold(e.type==='keydown')
      }
      if(e.type==='keyup')return
      if(e.code==='KeyP'||e.code==='Escape')s.pause()
    }
    function blur(){s.hold(false)}
    window.addEventListener('keydown',key);window.addEventListener('keyup',key)
    window.addEventListener('online',net);window.addEventListener('offline',net);window.addEventListener('blur',blur)
    return ()=>{
      window.removeEventListener('keydown',key);window.removeEventListener('keyup',key)
      window.removeEventListener('online',net);window.removeEventListener('offline',net);window.removeEventListener('blur',blur)
    }
  },[s,sandbox,retry])
  const p=s.audit.pair.patched
  const [hour,minute]=s.wave.time.split(':').map(Number)
  const start=hour*60+minute
  const mins=start+Math.floor((s.wave.number==='IV'?5:s.wave.number==='III'?30:45)*s.elapsed/stormSeconds)
  const line=s.queue[0],tip=s.tip
  return <main className="storm">
    <div className="world" ref={setBoard}>
      <CityCanvas field={s.field} data={s.original.pair.baseline} city={s.original.city} camera={s.camera}
        replay={s.field.engine} baseline={s.field.data===s.original.pair.baseline}
        scan={{logged:s.evidence,log:id=>s.log(id)}} beacons={s.pins}
        roads heat={false} loop={false} intensity={s.intensity} surge={s.wave.surge}
        sound onView={s.pins.some(Boolean)?refresh:undefined} readout={()=>s.tick()} onFps={setFps} pick={()=>{}}/>
    </div>
    <div className="stormTop">
      <div className="watchFace"><small>NAVA-NAGARA / 2029</small>
        <div>{pad(Math.floor(mins/60))}:{pad(mins%60)} <b>{Math.ceil(stormSeconds-s.elapsed)}s</b></div>
        <strong>{s.wave.number} / {s.wave.title}</strong></div>
      <div className="zones">
        <Zone label="WARD 14" value={p.ward14_coverage_pct}/><Zone label="TECH CORRIDOR" value={p.tech_coverage_pct}/>
        <small>80% to pass</small>
      </div>
      <Telemetry audit={s.audit} pulse={s.pulse} online={online} fps={fps}/>
    </div>
    <div className="stormTools">
      <button onClick={()=>s.pause()}><Pause size={15}/> PAUSE</button>
      {!s.locking&&!s.pending&&score(p).win&&<button onClick={()=>s.lock()}>Finish early</button>}
    </div>
    <div className="tally">SAVED <Counter value={s.saved} suffix=""/> / <span>LOST <Counter value={s.lost} suffix=""/></span></div>
    <section className="stormBottom">
      {(tip||line)&&<div className="subtitles" role="status">
        <Radio size={16}/><b>{tip?'Meera':line?.speaker??'Offline'}</b>
        {tip&&<span className="cue" aria-hidden>&#8599;</span>}{tip||line?.text}
        {tip&&<button onClick={()=>s.skip()}>Skip</button>}
      </div>}
      {board&&s.wave.beacons>0&&<Dock board={board} storm={s}/>}
    </section>
    {s.locking&&<div className="lockingLive">{s.pending?'Resolving final dispatch…':s.lost+' calls missed'}</div>}
    {s.paused&&!sandbox&&<div className="stormScrim"><section className="resultPanel">
      <small>GHOST WARD / STORM PAUSED</small><h2>{s.wave.title}</h2>
      <p>{s.wave.number!=='I'&&'Hold X for Neural X-Ray. '}R restarts the wave.</p>
      <button onClick={()=>launch(validationWave)}>Wave IV / Final Override</button>
      <button onClick={()=>s.pause()}><Play/>Resume (P)</button>
      <button onClick={toggle}>Sound {muted?'off':'on'} (M)</button>
      <Reset reset={reset}/>
      <button onClick={()=>edit(true)}>Sandbox</button>
    </section></div>}
    {sandbox&&<Sandbox source={s.wave} close={()=>edit(false)} launch={launch}/>}
  </main>
}
function Review({audit,wave,finish}:{audit:Audit;wave:Act;finish:()=>void}){
  const [engine]=useState(()=>new ReplayEngine(audit.pair.patched))
  const [ghost]=useState(()=>new ReplayEngine(audit.pair.baseline))
  return <div className="stormReview"><SplitReplay short engine={engine} baseline={ghost} audit={audit}
    intensity={wave.weather} surge={wave.surge} report={()=>{}} onFps={()=>{}} finish={finish}/></div>
}
function Round(props:Props&{retry:()=>void;attempt:number;previous?:Entry}){
  const {wave,retry,attempt}=props
  const [previous]=useState(props.previous)
  const [storm,set]=useState<Storm>()
  const [phase,show]=useState<'live'|'result'|'replay'|'choice'>('live')
  const intro=wave.number==='I'&&attempt===1
  useEffect(()=>{
    const controller=new AbortController()
    const delay=new Promise(resolve=>setTimeout(resolve,intro?3000:0))
    const prior=previous?.state
    const request=payload(wave,prior?.pins,prior?.chips,null,prior?.evidence.length)
    Promise.all([run(request,undefined,true,controller.signal).catch(()=>local(request)),delay]).then(([audit])=>{
      if(controller.signal.aborted)return
      const next=new Storm(wave,audit)
      if(prior){
        next.pins=[...prior.pins]
        prior.chips.forEach((id,i)=>next.slots[i]=id)
        next.evidence=[...prior.evidence]
        next.loggedCalls=new Set(prior.evidence)
        next.field.replace(audit.pair.patched)
      }
      set(next)
    })
    return ()=>controller.abort()
  },[wave,intro,previous])
  useEffect(()=>{
    if(phase!=='result')return
    const timer=setTimeout(()=>show('replay'),3400)
    return ()=>clearTimeout(timer)
  },[phase])
  if(!storm)return <main className="launchLive"><small>GHOST WARD / NAVA-NAGARA 2029</small>
    <h1>{intro?'06:00 AM. A 98% accurate system takes command of 42,000 lives.':wave.title}</h1></main>
  if(phase==='live')return <World {...props} storm={storm} finish={()=>{props.validated(storm.entry(attempt));show('result')}}/>
  const audit=storm.audit,{baseline:b,patched:p}=audit.pair
  const result=score(p),entry=storm.entry(attempt)
  if(phase==='replay')return <Review wave={wave} audit={audit} finish={()=>show('choice')}/>
  return <div className="stormScrim"><section className="resultPanel" role="dialog" aria-label="Wave result">
    <small>{wave.title} / ATTEMPT {attempt}</small>
    <h2>{result.win?'WIN':result.misses[0].message}</h2>
    {result.misses.slice(1).map(m=><strong key={m.message}>{m.message}</strong>)}
    <p>Meera / {result.win?wave.meera.pass:result.misses[0].advice}</p>
    <p>Ward 14 &nbsp; {pct(b.ward14_coverage_pct)} → {pct(p.ward14_coverage_pct)}<br/>
      Tech Corridor &nbsp; {pct(b.tech_coverage_pct)} → {pct(p.tech_coverage_pct)}</p>
    <p>{p.missed.length} calls missed · {storm.evidence.length} logged</p>
    {phase==='result'?<button onClick={()=>show('replay')}>Compare routes</button>:<>
      <button onClick={retry}>Retry with this plan</button>
      {result.win&&<button onClick={()=>wave===waves.at(-1)?props.complete(entry):props.next(entry)}>
        {wave===waves.at(-1)?'Signed Equity Audit':waves.includes(wave)?'Next Wave':'Back to Wave I'}</button>}
    </>}
  </section></div>
}
export default function Live(props:Props){
  const [previous,remember]=useState<Entry>()
  const [attempt,restart]=useReducer(n=>n+1,1)
  useEffect(()=>{
    function reset(e:KeyboardEvent){
      if(!e.repeat&&e.code==='KeyR'&&!e.ctrlKey&&!e.metaKey&&!document.querySelector('dialog[open]')){remember(undefined);restart()}
    }
    window.addEventListener('keydown',reset)
    return ()=>window.removeEventListener('keydown',reset)
  },[])
  return <Round key={attempt} {...props} attempt={attempt} previous={previous} retry={restart}
    validated={entry=>{remember(entry);props.validated(entry)}}/>
}

export function Telemetry({audit:a,pulse,online,fps,unavailable=false,baseline=false,fallback='STATIC FALLBACK'}:{
  audit:Audit;pulse:number;online:boolean;fps:number;baseline?:boolean;unavailable?:boolean;fallback?:string
}){
  const p=baseline?a.pair.baseline:a.pair.patched,fp=a.timings?.FP32,int=a.timings?.INT8,offline=unavailable||!a.health
  return <details className="liveTelemetry" key={pulse} onPointerEnter={e=>{if(e.pointerType==='mouse')e.currentTarget.open=true}}
        onPointerLeave={e=>{if(e.pointerType==='mouse')e.currentTarget.open=false}}>
        <summary>{offline?fallback:<>ON-DEVICE &middot; {p.device} &middot; {int!=null?'INT8 '+int:p.precision+' '+p.inference_ms} ms</>}</summary>
        <div>{offline?'NO OPENVINO':<>{p.device}<br/>FP32 {fp??'-'} ms<br/>INT8 {int??'-'} ms<br/>{fp&&int?fp/int+'x speedup':'Comparison unavailable'}</>}
          <small>{online?'LOCAL ONLY':'OFFLINE OK'} / {fps||'-'} FPS</small></div>
      </details>
}
