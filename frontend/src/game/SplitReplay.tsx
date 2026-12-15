import {ReplayWipe} from '../arcade/ReplayWipe'
import {countText} from '../arcade/summaryText'
import {FEATURES,HZ} from '../arcade/config'
import {Telemetry} from './Live'
import Summary from '../arcade/Summary'
import Board from '../arcade/Board'
import type {Session} from '../arcade/session'
import {liveRate,Recording} from '../arcade/recording'
import type {compare} from '../arcade/report'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Pause, Play, SkipForward } from 'lucide-react'
import { counts, ReplayEngine, SharedClock } from '../engine/replay'
import CityCanvas from '../render/CityCanvas'
import type { Audit } from './api'

type Props={short?:boolean;onFps:(fps:number)=>void;pontoon?:boolean;surge?:number;report:(active:boolean)=>void;audit:Audit;engine:ReplayEngine;baseline:ReplayEngine;intensity:number;finish:()=>void}

export default function SplitReplay({short,onFps,pontoon,surge,report,audit,engine,baseline,intensity,finish}:Props) {
  const clock=useMemo(()=>new SharedClock(engine),[engine])
  useEffect(()=>{
    if(!short)return
    engine.setSpeed(engine.duration/6/engine.tickRate)
    engine.play()
    return ()=>engine.pause()
  },[engine,short])
  const [paused,setPaused]=useState(false)
  const [done,setDone]=useState(false)
  const scrub=useRef<HTMLInputElement>(null), time=useRef<HTMLSpanElement>(null), fps=useRef<HTMLSpanElement>(null)
  const left=useRef<HTMLSpanElement>(null), right=useRef<HTMLSpanElement>(null)
  const finishRef=useRef(finish)
  useEffect(()=>{finishRef.current=finish},[finish])
  const labels=useMemo(()=>[audit.pair.baseline,audit.pair.patched].map(data=>{
    const served=counts(data)
    return Array.from(served,(n,t)=>(t===data.budget_ticks?data.missed.length:0)+' lost / '+n+' served')
  }),[audit])
  function readout(tick:number,rate:number) {
    if(surge)report(tick>=surge&&tick<surge+65)
    if(scrub.current) scrub.current.value=String(tick)
    if(time.current) time.current.textContent=tick+' / '+engine.duration
    if(fps.current&&rate) fps.current.textContent=rate+' FPS'
    if(left.current) left.current.textContent=labels[0][tick]
    if(right.current) right.current.textContent=labels[1][tick]
    if(tick===engine.duration){setDone(true);setPaused(true)}
  }
  useEffect(()=>{
    if(!done) return
    const timer=setTimeout(()=>finishRef.current(),1850)
    return ()=>clearTimeout(timer)
  },[done])
  function toggle(){
    setDone(false)
    clock.toggle()
    setPaused(!engine.playing)
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.repeat||e.ctrlKey||e.metaKey||e.altKey) return
      if(e.code==='KeyP'||(e.code==='Space'&&!(e.target instanceof HTMLButtonElement))){
        e.preventDefault()
        setDone(false)
        clock.toggle()
        setPaused(!clock.engine.playing)
      }
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[clock])
  return <section className="tabletop duel">
    <div className="mapHead"><h2>Ghost replay</h2><span className="mono" ref={fps}/><span className="mono">Seed {audit.pair.baseline.seed}</span></div>
    <div className="twins">
      {[audit.pair.baseline,audit.pair.patched].map((data,i)=><div className="half" key={i}>
        <div className="sideTitle"><b>{i?'Patched':'Baseline'} {short&&<> / Ward {data.ward14_coverage_pct?.toFixed(1)??'-'}% / Tech {data.tech_coverage_pct?.toFixed(1)??'-'}%</>}</b><span ref={i?right:left}/></div>
        <div className="cityBoard">
          <CityCanvas onFps={i?onFps:undefined} pontoon={!!i&&pontoon} data={data} city={audit.city} surge={surge} shared={clock} replay={i?engine:baseline} loop={false}
            roads heat baseline={!i} sound intensity={intensity} readout={i?readout:()=>{}} pick={()=>{}}/>
        </div>
      </div>)}
    </div>
    <div className="controls">
      <button className="play" onClick={toggle} aria-label={paused?'Play':'Pause'} title="Pause / play (P)">{paused?<Play/>:<Pause/>}</button>
      <input ref={scrub} aria-label="Ghost replay tick" type="range" min={0} max={engine.duration} defaultValue={0}
        onChange={e=>{clock.seek(+e.target.value);setPaused(true);setDone(+e.target.value===engine.duration)}}/>
      <span ref={time} className="mono"/>
      <button aria-label="Show verdict" title="Show verdict" onClick={()=>{clock.seek(engine.duration);finish()}}><SkipForward/></button>
    </div>
    <div className="mapKey"><span>Lives lost = timed-out calls in this simulation</span><span>P · Pause / play</span></div>
  </section>
}

export function ArcadeReplay({game,comparison,finish}:{game:Session;comparison:ReturnType<typeof compare>;finish:()=>void}){
  const [clock]=useState(()=>new Recording(game,comparison.frames,comparison.timeline))
  const [paused,setPaused]=useState(false)
  const [tick,seek]=useState(0),[speed,setSpeed]=useState(1),[flying,fly]=useState(false)
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.code==='KeyP'&&!e.repeat){clock.toggle();setPaused(clock.paused)}
    }
    window.addEventListener('keydown',key)
    const timer=setInterval(()=>{
      seek(Math.floor(clock.tick))
      if(clock.fly>=0&&performance.now()-clock.fly>=4000){clock.setFlight(-1);fly(false)}
      if(clock.finished)finish()
    },100)
    return ()=>{clearInterval(timer);window.removeEventListener('keydown',key)}
  },[clock,finish])
  return <main className="stormReview"><section className="tabletop duel">
    <Telemetry baseline audit={game.audit} pulse={0} online={game.online} fps={game.fps} fallback="Telemetry unavailable (offline fallback)"/>
    {FEATURES.visual.replaySlider&&game.tier>0?<ReplayWipe game={game} clock={clock} tick={tick}/>:<div className="twins">{clock.sides.map((v,i)=><div className="half" key={i}>
      <div className="sideTitle"><b>{i?'Your dispatch':'SUTRA-9 alone'}</b>
        {comparison.report.districts.map(d=><span key={d.zone}>{d.zone==='tech'?'Tech':'Ward 14'} {liveRate(v,d.zone,tick,tick===clock.duration)?.toFixed(1).concat('%')??'--'}</span>)}</div>
      <div className="cityBoard"><Board view={v} audit={game.initial}/></div>
    </div>)}</div>}
    <time className="replayClock">{Math.floor(tick/HZ/60)}:{String(Math.floor(tick/HZ)%60).padStart(2,'0')}</time>
    <div className="controls replayBar"><button aria-label={paused?'Play':'Pause'} onClick={()=>{clock.toggle();setPaused(clock.paused)}}>{paused?<Play size={16}/>:<Pause size={16}/>}<span>{paused?'Play':'Pause'}</span></button>
      <input type="range" min={0} max={clock.duration} value={tick} aria-label="Replay progress" onChange={e=>{clock.seek(+e.target.value);seek(clock.tick);setPaused(true)}}/>
      <button onClick={()=>{clock.setSpeed(speed===1?2:1);setSpeed(clock.speed)}}>{speed}x</button>
      <button aria-label={flying?'Skip flight':'Camera fly-over'} onClick={()=>{clock.setFlight(flying?-1:performance.now());fly(!flying)}}>&#9992;<span>{flying?'Skip flight':'Camera fly-over'}</span></button>
      <button aria-label="Skip to results" onClick={finish}><SkipForward size={16}/><span>Skip to results</span></button></div>
    <details className="reviewDrawer"><summary>Details</summary><Summary stats={comparison.report.stats}/>
    <div className="mapKey">{comparison.report.districts.map(d=><span key={d.zone}>{d.zone==='tech'?'Tech Corridor':'Ward 14'} {d.player>=d.ai?'+':''}{countText(+(d.player-d.ai).toFixed(1),'point')}</span>)}</div></details>
  </section></main>
}
