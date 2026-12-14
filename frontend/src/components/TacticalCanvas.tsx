import { useRef, useState } from 'react'
import { Eye, EyeOff, Pause, Play, RotateCcw, ScanLine } from 'lucide-react'
import type { City, Results } from '../types/api'
import { ReplayEngine } from '../engine/replay'
import CityCanvas from '../render/CityCanvas'

type Props = { city:City; pair:Results; autoplay:boolean; dev?:boolean }

export default function TacticalCanvas({city,pair,autoplay,dev=false}:Props) {
  const data=dev?pair.baseline:pair.patched
  const [engine]=useState(()=>{
    const clock=new ReplayEngine(data,25)
    if(autoplay) clock.play()
    else clock.seek(clock.duration)
    return clock
  })
  const [baseline]=useState(()=>new ReplayEngine(pair.baseline))
  const [playing,setPlaying]=useState(autoplay)
  const [speed,setSpeed]=useState(1)
  const [layers,setLayers]=useState({'Roads':true,'Heatmap':true,'Ghost Trails':!dev})
  const [intensity,setIntensity]=useState(data.cards.includes('monsoon_cloudburst')?1:.15)
  const slider=useRef<HTMLInputElement>(null), clock=useRef<HTMLSpanElement>(null)
  const fps=useRef<HTMLSpanElement>(null),coords=useRef<HTMLSpanElement>(null)
  const log=useRef<HTMLSpanElement>(null)
  const [text]=useState(()=>({
    ticks:Array.from({length:engine.duration+1},(_,i)=>String(i)),
    labels:Array.from({length:engine.duration+1},(_,i)=>i+' / '+engine.duration),
    events:engine.events.map(e=>'A'+e.ambulanceId+' / '+e.type.replaceAll('-',' ')),
    end:data.missed.length+' timed out'
  }))
  const shown=useRef(-1), measured=useRef(0)
  function readout(tick:number,rate:number,active:boolean) {
    if(slider.current) slider.current.value=text.ticks[tick]
    if(clock.current) clock.current.textContent=text.labels[tick]
    if(active!==playing) setPlaying(active)
    if(fps.current && rate && measured.current!==rate) {
      measured.current=rate
      fps.current.textContent=rate+' FPS'
    }
    if(log.current) {
      if(tick===engine.duration) {log.current.textContent=text.end;shown.current=-2}
      else {
        let i=engine.events.length-1
        while(i>=0 && engine.events[i].tick>tick) i--
        if(shown.current!==i) {
          shown.current=i
          log.current.textContent=text.events[i]??'Standby'
        }
      }
    }
  }
  function pick(x:number,y:number) {
    if(coords.current) coords.current.textContent=x<0||x>=128||y<0||y>=128?'Seed '+data.seed:'X '+x+'   Y '+y
  }
  function restart() {engine.seek(0);engine.play();setPlaying(true)}
  return <section className="panel radar">
    <div className="sectionHead">
      <h2><ScanLine/>{dev?'Baseline replay':'City dispatch'}</h2>
      {dev&&<span className="mono" ref={fps}>Measuring FPS</span>}
      <span className="mono" ref={coords}>Seed {data.seed}</span>
    </div>
    <div className="layers">{(Object.keys(layers) as (keyof typeof layers)[]).map(name=>{
      if(dev&&name==='Ghost Trails') return null
      const Icon=layers[name]?Eye:EyeOff
      return <button key={name} aria-pressed={layers[name]} onClick={()=>setLayers({...layers,[name]:!layers[name]})}><Icon/>{name}</button>
    })}
    {dev&&<label>Storm <input type="range" aria-label="Weather intensity" min={0} max={1} step={.05} value={intensity} onChange={e=>setIntensity(+e.target.value)}/></label>}
    </div>
    <div className="viewport">
      <CityCanvas data={data} city={city} replay={engine} ghost={layers['Ghost Trails']?baseline:undefined}
        intensity={intensity} heat={layers.Heatmap} roads={layers.Roads} loop={dev}
        readout={readout} pick={pick}/>
      <div className="districts mono"><span>{city.zones[0].name}</span><span>{city.zones[1].name}</span></div>
      <div className="navigation">Drag to pan · Scroll to zoom · Double-click to reset</div>
    </div>
    <div className="legend">
      <span hidden={!dev&&!layers['Ghost Trails']}><i/>Baseline</span>
      <span hidden={dev}><i/>Patched</span><span><i/>Incident</span><span><i/>Served</span>
      <span><i/>Timed out</span>
    </div>
    <div className="controls">
      <button className="play" aria-label={playing?'Pause':'Play'} onClick={()=>{
        if(playing) engine.pause()
        else engine.play()
        setPlaying(engine.playing)
      }}>{playing?<Pause/>:<Play/>}</button>
      <button aria-label="Replay" title="Replay" onClick={restart}><RotateCcw/></button>
      <input type="range" aria-label="Replay tick" min="0" max={engine.duration} ref={slider}
        defaultValue={autoplay?0:engine.duration} onChange={e=>{
          engine.pause();engine.seek(+e.target.value);setPlaying(false)
        }}/>
      <span className="mono" ref={clock}/>
      <button aria-label="Playback speed" onClick={()=>{engine.setSpeed(speed===1?2:1);setSpeed(engine.speed)}}>{speed}x</button>
    </div>
    {dev&&<div className="devLog mono"><span ref={log}/><span>{data.incidents.length} incidents / {data.ambulances.length} units</span></div>}
  </section>
}
