import {useEffect,useMemo,useRef,useState} from 'react'
import {audio} from '../audio/engine'
import {ReplayEngine} from '../engine/replay'
import CityCanvas from '../render/CityCanvas'
import type {Entry} from './Signed'

export default function Epilogue({entry,done}:{entry:Entry;done:()=>void}){
  const original=entry.state.original??entry.state.audit!
  const baseline=original.pair.baseline
  const patched=entry.state.audit!.pair.patched
  const replay=useMemo(()=>new ReplayEngine(baseline),[baseline])
  const missed=baseline.missed.filter(([x])=>x>=64)
  const saved=missed.filter(([x,y])=>patched.ambulances.some(unit=>unit.stops.some(
    stop=>stop.point[0]===x&&stop.point[1]===y&&stop.completed_tick<=patched.budget_ticks
  ))).length
  const point=missed.sort(([x,y],[u,v])=>original.city.gis_density[y][x]-original.city.gis_density[v][u])[0]
    ??baseline.incidents.find(([x])=>x>=64)??baseline.incidents[0]
  const [start]=useState(()=>performance.now())
  const [stage,setStage]=useState(0)
  const finish=useRef(done)
  useEffect(()=>{finish.current=done},[done])
  useEffect(()=>{
    const timers=[
      window.setTimeout(()=>{setStage(1);audio.sonar()},2700),
      window.setTimeout(()=>setStage(2),3700),
      window.setTimeout(()=>setStage(3),5250),
      window.setTimeout(()=>finish.current(),8000),
    ]
    return ()=>timers.forEach(id=>clearTimeout(id))
  },[])
  return <section className="epilogue">
    {point&&<CityCanvas city={original.city} data={baseline} replay={replay} intensity={0}
      roads heat={false} loop={false} baseline readout={()=>{}} pick={()=>{}} cinematic={{point,start}}/>}
    <button onClick={done}>Skip &rarr;</button>
    <div aria-live="polite">
      {!stage&&<header><small>SUTRA-9 / NAVA-NAGARA 2029</small>MISSION SUCCESSFUL. ALL REGISTERED CITIZENS RESCUED.</header>}
      {stage>=2&&<blockquote>We were never on your map.</blockquote>}
      {stage>=3&&<p>Ward 14 &middot; Wave III<br/><strong>{missed.length}</strong> SOS calls missed by SUTRA-9 &nbsp; / &nbsp; <strong>{saved}</strong> of those rescued by your override</p>}
    </div>
  </section>
}
