import {useCallback,useEffect,useRef} from 'react'
import {audio} from '../audio/engine'
import {scenarios} from './scenarios'
import {TITLE_CARD_SECONDS,RETRY_CARD_SECONDS} from './config'
import type {Session} from './session'
import './deploy.css'

export default function Deploy({game,retry}:{game:Session;retry:boolean}){
  const row=scenarios[game.sim.config.shift-1], endless=game.sim.config.endless
  const note=endless?null:row.newHazard
  const arc=useRef<SVGCircleElement>(null),hover=useRef(false),focused=useRef(false),played=useRef(false)
  const deploy=useCallback(()=>{
    game.deploy()
  },[game])
  useEffect(()=>{
    if(!played.current){played.current=true;audio.sting()}
    let frame=0,last=performance.now(),elapsed=0
    const duration=1000*(retry?RETRY_CARD_SECONDS:TITLE_CARD_SECONDS)
    function countdown(now:number){
      if(!hover.current&&!focused.current&&!document.hidden)elapsed+=now-last
      last=now
      if(arc.current)arc.current.style.strokeDashoffset=String(Math.min(100,100*elapsed/duration))
      if(elapsed>=duration)deploy()
      else frame=requestAnimationFrame(countdown)
    }
    function key(e:KeyboardEvent){
      if(e.code==='Space'||e.code==='Enter'){e.preventDefault();deploy()}
    }
    frame=requestAnimationFrame(countdown)
    window.addEventListener('keydown',key)
    return ()=>{cancelAnimationFrame(frame);window.removeEventListener('keydown',key)}
  },[deploy,retry])
  return <div className="deployVeil">
    <section role="dialog" aria-label={game.wave.title} className={'deployPanel'+(retry?' quick':'')}
      onPointerEnter={e=>{hover.current=e.pointerType==='mouse'}} onPointerLeave={()=>{hover.current=false}}
      onFocus={()=>{focused.current=true}} onBlur={()=>{focused.current=false}}>
      <div className="deployTier">{endless?'ENDLESS':row.difficultyTier.label}
        {Array.from({length:7},(_,i)=><i key={i} className={endless||i<row.difficultyTier.pips?'lit':''}/>)}</div>
      <strong>{endless?'ENDLESS':'SHIFT '+row.shiftNumber+' / '+row.totalShifts}</strong>
      <time>{endless?game.wave.time:row.clockTime}</time>
      <h1>{game.wave.title}</h1>
      {!retry&&<p>{endless?'Keep going until five real calls are lost.':row.objective}</p>}
      {!retry&&note&&<div className="deployHazard"><b>{note.icon} NEW HAZARD / {note.label}</b><br/>{note.oneLine}</div>}
      <button onClick={deploy}>DEPLOY <svg viewBox="0 0 36 36" width="30" aria-hidden="true">
        <circle ref={arc} cx="18" cy="18" r="15" pathLength="100" fill="none" stroke="currentColor" strokeWidth="3" strokeDasharray="100"/></svg></button>
    </section>
  </div>
}
