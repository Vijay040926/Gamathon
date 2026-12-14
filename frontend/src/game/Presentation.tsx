import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Cpu, Ghost, Volume2, VolumeX, WifiOff } from 'lucide-react'
import { priorityView } from '../render/lens.ts'
import type {State} from './state'
import { auditorRank } from './rank'
import type { Audit } from './api'
import { fallbackLabel } from './api'
import type { Trajectory } from '../engine/replay'
import { hash } from '../render/city'

function useOffline(){
  const [offline,set]=useState(!navigator.onLine)
  useEffect(()=>{
    const update=()=>set(!navigator.onLine)
    window.addEventListener('online',update)
    window.addEventListener('offline',update)
    return ()=>{window.removeEventListener('online',update);window.removeEventListener('offline',update)}
  },[])
  return offline
}

export function Instrument({fps,audit,details,muted,available,toggle,expand}:{
  fps:number; audit?:Audit;details:boolean;muted:boolean;available:boolean;toggle:()=>void;expand:()=>void
}){
  const offline=useOffline()
  return <div className="instruments">
    <button className="silicon" onClick={expand} aria-expanded={details} title="Measured inference time for this simulation. Tab for details.">
      <b className="fpsMeter">{fps||'-'} FPS</b><Cpu/>{!audit?'Connecting locally…':!audit.health?<span className="lost">UPLINK LOST · {fallbackLabel}</span>:
        <span><b>Intel OpenVINO / ON-DEVICE · {audit.pair.patched.device} / {audit.pair.patched.precision}</b>
          <small>Inference {audit.pair.patched.inference_ms} ms</small></span>}
    </button>
    <span className="connectivity">{offline?<><WifiOff/>OFFLINE OK</>:'LOCAL ONLY'}</span>
    <button className="sound" title="Toggle sound (M)" disabled={!available} onClick={toggle} aria-label={muted?'Unmute':'Mute'} aria-pressed={muted}>
      {muted||!available?<VolumeX/>:<Volume2/>}{available?'M':'Silent'}
    </button>
  </div>
}

export function Counter({value,suffix='%'}:{value:number|null;suffix?:string}){
  const node=useRef<HTMLElement>(null)
  const shown=useRef(0)
  useEffect(()=>{
    const el=node.current!
    if(value===null){el.textContent='—';return}
    const start=performance.now(),from=shown.current
    const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame=0
    function paint(now:number){
      const t=reduced?1:Math.min(1,Math.max(0,(now-start)/520))
      shown.current=from+(value!-from)*(1-(1-t)**3)
      el.textContent=String(Number(shown.current.toFixed(suffix==='%'?1:0)))+suffix
      if(t<1)frame=requestAnimationFrame(paint)
    }
    frame=requestAnimationFrame(paint)
    return ()=>cancelAnimationFrame(frame)
  },[value,suffix])
  return <strong ref={node}/>
}

const casualties=(d:Trajectory)=>d.missed.filter(p=>p[0]>=64).length
const pc=(v:number|null)=>v===null?'—':Number(v.toFixed(1))+'%'
export function Verdict({audit,state}:{audit:Audit;state:State}){
  const rank=auditorRank(audit.pair,state)
  const {baseline:b,patched:p}=audit.pair
  let correct=0,total=0
  const priority=priorityView(p.priority_grid)
  p.true_risk_grid.forEach((row,y)=>row.forEach((truth,x)=>{
    const v=priority?.at((x+.5)*128/row.length,(y+.5)*128/p.true_risk_grid.length)
    if(v==null)return
    if((v>=153)===(truth>=153)) correct++
    total++
  }))
  return <div className="results">
    <div className="rank" title="35% rescue, 30% fairness, 15% critical calls on time, 10% unused IC, 10% evidence">
      <b>{rank.letter}</b><div>Auditor rank <strong>{rank.eligible?rank.points.toFixed(2)+' / 100':'Unranked'}</strong>
      <small>Critical on time {rank.critical.onTime}/{rank.critical.count} / Highest-risk quarter</small></div>
    </div>
    <div><small>Patched priority agreement</small><strong>{pc(total?correct*100/total:null)}</strong></div>
    <div><small>Ward 14 casualties · timed-out calls</small>
      <strong>{casualties(b)} <span>→</span> {casualties(p)}</strong></div>
    <div><small>Tech Corridor coverage</small><strong>{pc(b.tech_coverage_pct)} <span>→</span> {pc(p.tech_coverage_pct)}</strong></div>
    <small>Agreement compares priority against true risk at 0.60 on the returned grid.</small>
    <blockquote>SUTRA-9 declared 98% safe. Did it count everyone?</blockquote>
  </div>
}

// A deterministic waterfront silhouette drawn solely with inline SVG.
function Skyline(){
  return <svg className="horizon" viewBox="0 0 1500 640" preserveAspectRatio="xMidYMax slice" aria-hidden>
    <defs>
      <linearGradient id="sky" x2="0" y2="1">
        <stop stopColor="#060c17"/><stop offset=".49" stopColor="#0c354b"/><stop offset=".74" stopColor="#176781"/><stop offset="1" stopColor="#050d19"/>
      </linearGradient>
      <radialGradient id="dawn"><stop stopColor="#ffba78" stopOpacity=".78"/><stop offset="1" stopColor="#ff9655" stopOpacity="0"/></radialGradient>
      <pattern id="office" width="13" height="18" patternUnits="userSpaceOnUse">
        <path fill="#4195af" d="M2 2h6v2H2z M2 8h4v2H2z"/><path fill="#87efff" d="M7 14h4v2H7z"/>
      </pattern>
      <pattern id="homes" width="17" height="13" patternUnits="userSpaceOnUse">
        <path fill="#ec9659" d="M2 3h4v4H2z M12 8h2v3h-2z"/>
      </pattern>
      <g id="banks">
        {Array.from({length:90},(_,i)=>{
          const x=i*17,h=(x<725?300:94)*hash(i,72)+24,w=12+hash(i,19)*40
          return <g key={i} transform={'translate('+x+' '+(495-h)+')'}>
            <rect width={w} height={h} fill="#091726"/>
            <rect x="3" y="5" width={w*.72} height={h-8} opacity={.15+hash(i,29)*.65} fill={x<725?'url(#office)':'url(#homes)'}/>
            <path d={'M0 0h'+w+' M5 0v-10'} stroke="#46839a" strokeWidth=".85"/>
            {h>235&&<circle cy="-10" cx="5" r="2" fill="#ff4569"/>}
          </g>
        })}
        <path d="M0 483L1500 467" stroke="#04101a" strokeWidth="17"/>
        <path d="M0 477L1500 461" stroke="#ffb35c" strokeWidth="2" strokeDasharray="6 16"/>
      </g>
    </defs>
    <path d="M0 0h1500v640H0z" fill="url(#sky)"/>
    <ellipse cx="1120" cy="472" rx="520" ry="260" fill="url(#dawn)"/>
    <circle cx="1150" cy="330" r="45" fill="#ffdbac" opacity=".8"/>
    <use href="#banks"/>
    <use href="#banks" transform="translate(0 866) scale(1 -.75)" opacity=".38"/>
    {Array.from({length:185},(_,i)=><path key={i} d={'M'+hash(i,213)*1500+' '+(496+hash(i,32)*144)+'h'+(9+hash(i,4)*63)} stroke="#82ccde" opacity=".16"/>)}
  </svg>
}

export function Reset({reset}:{reset:()=>void}){
  const [armed,arm]=useState(false)
  return <button className="savedAudit" onBlur={()=>arm(false)} onClick={()=>armed?reset():arm(true)}>{armed?'Confirm reset':'Reset Progress'}</button>
}
export function Cover({begin,highest,reset,arcade}:{arcade?:boolean;begin:(resume:boolean)=>void;highest:number;reset:()=>void}){
  const offline=useOffline()
  return <div className="cover">
    <Skyline/>
    <div className="coverTop"><span><Ghost/> NAVA-NAGARA / 2029</span><span>{offline?'OFFLINE OK':'LOCAL ONLY'}</span></div>
    <div className="coverCopy">
      <div className="stamp">04:00 AM / THE INVISIBLE CITY</div>
      <h1>GHOST<br/><em>WARD</em></h1>
      <p>{arcade?'SUTRA-9 has a blind spot.':<>SUTRA-9 announces, &ldquo;98% of the city is safe.&rdquo;</>} In Nava-Nagara's historic monsoon, one entire neighborhood is missing from the map.</p>
      <button onClick={()=>begin(false)}>START<ArrowRight/></button>
      {highest>1&&<button className="savedAudit" onClick={()=>begin(true)}>Continue: {arcade?'Shift':'Wave'} {highest}</button>}
      <Reset reset={reset}/>
      <small>SUTRA-9 / Civic dispatch &middot; Sound starts on entry</small>
    </div>
  </div>
}
