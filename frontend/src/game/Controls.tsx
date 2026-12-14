import {dialAngle,trustAt,leverAt} from './input'
import { useRef, type PointerEvent } from 'react'

type Control={value:number;change:(n:number)=>void}

export function TrustDial({value,change}:Control) {
  const last=useRef(0)
  function rotate(e:PointerEvent<HTMLDivElement>,start=false) {
    const el=e.currentTarget
    if(!el.hasPointerCapture(e.pointerId)) return
    const box=el.getBoundingClientRect()
    const x=e.clientX-box.left-box.width/2, y=e.clientY-box.top-box.height/2
    last.current=dialAngle(x,y,last.current,start)
    change(trustAt(last.current))
  }
  return <div className="hardware">
    <h3>GIS trust</h3>
    <div className="dial" tabIndex={0} role="slider" aria-label="GIS trust" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value}
      onKeyDown={e=>{
        if(['ArrowLeft','ArrowDown','ArrowRight','ArrowUp','Home','End'].includes(e.key)){
          e.preventDefault()
          change(e.key==='Home'?0:e.key==='End'?100:value+(['ArrowLeft','ArrowDown'].includes(e.key)?-1:1))
        }
      }}
      onPointerDown={e=>{if(!e.isPrimary)return;last.current=value*2.7-135;e.currentTarget.setPointerCapture(e.pointerId);rotate(e,true)}}
      onPointerMove={e=>rotate(e)}>
      <svg viewBox="0 0 120 120" aria-hidden>
        <defs><linearGradient id="brass" x2="0" y2="1"><stop stopColor="#58738a"/><stop offset=".5" stopColor="#243547"/><stop offset="1" stopColor="#101623"/></linearGradient></defs>
        {Array.from({length:31},(_,i)=><path key={i} transform={'rotate('+(i*9-135)+' 60 60)'} d={i%5?'M60 6v5':'M60 4v10'} strokeWidth="2" stroke={i<=value*.3?'#00e5ff':'#566779'}/>)}
        <circle cx="60" cy="60" r="42" fill="url(#brass)" stroke="#7895aa"/>
        <circle cx="60" cy="60" r="35" fill="#132334" stroke="#070c14" strokeWidth="2"/>
        <path transform={'rotate('+(value*2.7-135)+' 60 60)'} d="M60 19V36" stroke="#00e5ff" strokeWidth="5" strokeLinecap="round"/>
        <text x="60" y="66" textAnchor="middle" fill="white" fontSize="16">{value}%</text>
        <text x="60" y="116" textAnchor="middle" fill="#9eb4c6" fontSize="10">0 — 100</text>
      </svg>
    </div>
    <small>Turn to adjust</small>
  </div>
}

export function ReserveLever({value,change}:Control) {
  function slide(e:PointerEvent<HTMLDivElement>) {
    if(!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const box=e.currentTarget.getBoundingClientRect()
    change(leverAt(e.clientY-box.top,box.height))
  }
  return <div className="hardware">
    <h3>Highway reserve</h3>
    <div className="lever" role="slider" aria-label="Reserved ambulances" aria-orientation="vertical" aria-valuemin={0}
      aria-valuemax={2} aria-valuenow={value} tabIndex={0}
      onKeyDown={e=>{
        if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();change(value+(e.key==='ArrowUp'?1:-1))}
      }}
      onPointerDown={e=>{if(!e.isPrimary)return;e.currentTarget.setPointerCapture(e.pointerId);slide(e)}} onPointerMove={slide}>
      <i style={{top:((2-value)+.5)*100/3+'%'}}/>
      {[2,1,0].map(i=><span key={i} className={value===i?'lit':''}>{i}</span>)}
    </div>
    <small>{value} of 3 units</small>
  </div>
}
