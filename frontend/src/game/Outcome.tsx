import {useEffect,useMemo,useState} from 'react'
import {Download,RefreshCw,Search} from 'lucide-react'
import CityCanvas from '../render/CityCanvas'
import {Camera} from '../render/projection'
import {ReplayEngine} from '../engine/replay'
import {criticalPoints} from './rank'
import {download,type Audit} from './api'
import {waves,type Act} from './waves'
import {score} from './scoring'
import './outcome.css'

const pct=(value:number|null)=>value===null?'unavailable':Number(value.toFixed(2))+'%'
type Props={audit:Audit;wave:Act;retry:()=>void;next:()=>void}

export default function Outcome({audit,wave,retry,next}:Props){
  const {baseline,patched}=audit.pair
  const [camera]=useState(()=>new Camera())
  const [phase,setPhase]=useState<'ai'|'patched'|'done'>('ai')
  const [index,select]=useState(-1)
  const ai=phase==='ai',review=index>=0
  const data=ai?baseline:patched
  const original=useMemo(()=>new ReplayEngine(baseline),[baseline])
  const override=useMemo(()=>new ReplayEngine(patched),[patched])
  const engine=ai?original:override
  const critical=useMemo(()=>new Set(criticalPoints(data).map(([x,y])=>y*128+x)),[data])
  const missed=useMemo(()=>data.missed.slice().sort(([x,y],[u,v])=>
    Number(critical.has(v*128+u))-Number(critical.has(y*128+x))),[data,critical])
  useEffect(()=>{
    if(phase==='done')return
    engine.setSpeed(engine.duration/3.5/engine.tickRate)
    engine.play()
    return ()=>engine.pause()
  },[phase,engine])
  function skip(){
    original.seek(original.duration)
    override.seek(override.duration)
    setPhase('done')
  }
  const focus=missed[index]
  const result=score(patched)
  return <section className="outcomeReplay">
    <div className="routeHeading">
      <div><small>WAVE {wave.number} / {wave.title}</small>
        <h2>Ward 14 went from {pct(baseline.ward14_coverage_pct)} to {pct(patched.ward14_coverage_pct)} coverage</h2>
        <span>Tech Corridor {pct(baseline.tech_coverage_pct)} &rarr; {pct(patched.tech_coverage_pct)} &middot; &#10003; Rescued &middot; ! Missed</span>
      </div>
      <div className="traceLegend"><b>[AI]</b>{!ai&&<b>[PATCHED]</b>}</div>
    </div>
    <div className="comparisonStreet">
      <CityCanvas city={audit.city} data={data} replay={engine} camera={camera} baseline={ai}
        outcome={{critical,review,focus}} ghost={ai?undefined:original}
        roads heat={false} sound={false} intensity={0} loop={false}
        pick={()=>{}} readout={tick=>{
          if(tick>=engine.duration&&phase!=='done')setPhase(ai?'patched':'done')
        }}/>
      {phase!=='done'&&<button className="skipTrace" onClick={skip}>Skip animation</button>}
    </div>
    <div className="reviewFoot">
      {review&&focus?<div className="missedInfo" role="status">
        <button aria-label="Previous missed call" onClick={()=>select((index+missed.length-1)%missed.length)}>&larr;</button>
        <span>{index+1} / {missed.length} &middot; {focus[0]<64?'Tech Corridor':'Ward 14'} [{focus.join(', ')}]
          {' '}{critical.has(focus[1]*128+focus[0])?'! CRITICAL':' / MISSED'} &middot; No service by tick {patched.budget_ticks}</span>
        <button aria-label="Next missed call" onClick={()=>select((index+1)%missed.length)}>&rarr;</button>
      </div>:<div role="status">{ai?'Original dispatch':phase==='patched'?'Overlaying your dispatch':
        (result.win?'WIN':result.misses.map(m=>m.message).join(' / '))+' · '+patched.missed.length+' calls missed'}</div>}
      <div className="reviewActions">
        <button disabled={!patched.missed.length} aria-pressed={review} onClick={()=>{skip();select(review?-1:0)}}>
          <Search/>{review?'Close inspector':'Review missed calls'}</button>
        <button onClick={retry}><RefreshCw/>Replay wave</button>
        <button onClick={()=>download(audit)}><Download/>Download report</button>
        {phase==='done'&&<button className="continueRun" onClick={next}>
          {wave.number==='LAB'?'Campaign':wave===waves.at(-1)?'Sign audit':'Next wave'} &rarr;</button>}
      </div>
    </div>
  </section>
}
