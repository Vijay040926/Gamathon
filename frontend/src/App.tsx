import VisualLab from './arcade/VisualLab'
import BalancePage from './arcade/BalancePage'
import SweepPage from './game/SweepPage'
import { useEffect, useState } from 'react'
import { Activity, Ambulance, Check, ChevronDown, CircleAlert, CircleCheck, CloudLightning,
  Cpu, Download, FileText, Flag, Ghost, MapPinOff, Radio, RadioTower, Scan, SlidersHorizontal,
  Users, Zap, Layers, Crosshair } from 'lucide-react'
import TacticalCanvas from './components/TacticalCanvas'
import type { Policy, Precision, Results, Scenario } from './types/api'
import './App.css'

import {run, download, fallbackLabel, type Audit} from './game/api'
import { acts } from './game/acts'
import Arcade from './arcade/Arcade'
import './game/game.css'
import './game/final.css'
import './game/warroom.css'
import './game/objectives.css'
const cards=[
  ['monsoon_cloudburst','Monsoon Cloudburst',CloudLightning],
  ['unmapped_alleyway','Unmapped Alleyway',MapPinOff],
  ['festival_blockade','Festival Blockade',Users],
  ['substation_overload','Substation Overload',Zap],
] as const
const sliders=[
  ['unmapped_priority_floor','Unmapped priority floor',.8],
  ['gis_weight_dampener','GIS weight dampener',1],
  ['highway_sla_reserve','Highway SLA reserve',.8],
] as const
const initial:Scenario={seed:acts[0].seed,cards:acts[0].cards,device:null,precision:'FP32',
  policy:{unmapped_priority_floor:.65,gis_weight_dampener:.8,highway_sla_reserve:.4}}
function Scorecard({pair}:{pair:Results}) {
  const {baseline,patched}=pair
  const pass=patched.audit_passed
  const Status=pass?CircleCheck:CircleAlert
  const pct=(n:number|null)=>n===null?'N/A':Number(n.toFixed(2))+'%'
  const metrics=[
    ['tech_coverage_pct','Tech Corridor'],['ward14_coverage_pct','Ward 14'],
    ['overall_sla_pct','Overall SLA'],['equity_gap_pct','Equity gap'],
  ] as const
  return <aside className="right">
    <section className="panel score">
      <h2><Activity/>Audit scorecard</h2>
      <div className={'verdict '+(pass?'passed':'failed')} role="status">
        <Status/><div><strong>AUDIT {pass?'PASSED':'FAILED'}</strong>
        <small>{patched.equity_gap_pct===null?'Both zones need incidents':pass?'Both zones meet the 70% SLA':'70% SLA required in both zones'}</small></div>
      </div>
      <div className="compare mono"><span>Baseline</span><span>Patched</span></div>
      {metrics.map(([key,label])=><div key={key} className="metric">
        <div><span>{pct(baseline[key])}</span><b>{label}</b><span>{pct(patched[key])}</span></div>
        <div className="bars">{[baseline,patched].map((result,i)=><div key={i}><i style={{width:(result[key]??0)+'%'}}/></div>)}</div>
      </div>)}
      <div className="stats"><span><Ambulance/>{patched.ambulances.length} units</span><span><Crosshair/>{patched.incidents.length} calls</span><span><CircleAlert/>{patched.missed.length} missed</span></div>
    </section>
    <section className="panel brief">
      <h2><FileText/>Auditor briefing</h2>
      <p>SUTRA-9 learned from underreported emergencies in Ward 14. Raise the priority floor to restore access.</p>
      <p>Only <strong>three ambulances</strong> are available. Send too many east and the Tech Corridor misses its target.</p>
      <div className="target"><Flag/>Keep both zones at or above 70%.</div>
    </section>
  </aside>
}

export default function App() {
  const path=location.pathname.replace(/\/$/,'')
  if(path==='/dev/render3d'||path==='/dev/visual')return <VisualLab/>
  if(path==='/dev/balance')return <BalancePage/>
  if(import.meta.env.DEV&&path==='/dev/sweep')return <SweepPage/>
  return path==='/dev/sliders'||path==='/dev/renderer'?<Debug/>:<Arcade lab={<Debug/>}/>
}

function Debug() {
  const [audit,setAudit]=useState<Audit>()
  const [scenario,setScenario]=useState(initial)
  const [seed,setSeed]=useState(String(initial.seed))
  const [act,setAct]=useState(0)
  const [details,setDetails]=useState(false)
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [version,setVersion]=useState(0)
  const health=audit?.health, result=audit?.pair.patched
  const dirty=audit&&(JSON.stringify(scenario)!==JSON.stringify(audit.requested)||seed!==String(audit.requested.seed))
  useEffect(()=>{
    const toggle=(e:KeyboardEvent)=>{
      if(e.key==='Tab'&&!e.repeat&&!e.altKey&&!e.ctrlKey&&!e.shiftKey) setDetails(v=>!v)
    }
    window.addEventListener('keydown',toggle)
    return ()=>window.removeEventListener('keydown',toggle)
  },[])
  useEffect(()=>{
    let ignore=false
    const timer=setTimeout(()=>{
      run(initial).then(a=>{
        if(!ignore){setAudit(a);setScenario(a.requested)}
      }).catch(e=>{if(!ignore)setError(String(e))}).finally(()=>{if(!ignore)setBusy(false)})
    },0)
    return ()=>{ignore=true;clearTimeout(timer)}
  },[])
  async function submit() {
    setBusy(true)
    setError('')
    try {
      const a=await run({...scenario,seed:Number(seed)},audit)
      setAudit(a)
      setScenario(a.requested)
      setSeed(String(a.requested.seed))
      setVersion(n=>n+1)
    } catch(e){setError(String(e))} finally{setBusy(false)}
  }
  function preset(i:number) {
    setAct(i)
    setSeed(String(acts[i].seed))
    setScenario({...scenario,seed:acts[i].seed,cards:acts[i].cards})
  }
  function patch(key:keyof Policy,value:number) {
    setScenario({...scenario,policy:{...scenario.policy,[key]:value}})
  }
  if(location.pathname.replace(/\/$/,'')==='/dev/renderer') return <div className="renderer">
    <header><div className="brand"><Ghost/><h1>GHOST <em>WARD</em></h1></div>
      {result?.device?<span className="mono">{result.device} / {result.precision} / {result.inference_ms} ms</span>
        :audit?<span className="fallback">{fallbackLabel}</span>:null}
      <a href="/">Return to audit</a></header>
    {audit?<TacticalCanvas city={audit.city} pair={audit.pair} autoplay dev/>:
      <div className="loading">{error||'Loading local trajectory...'}</div>}
  </div>
  return <>
    <header>
      <div className="brand"><div className="emblem"><Ghost/></div><div><h1>GHOST <em>WARD</em></h1><small>Nava-Nagara, 2029 04:00 AM Audit</small></div></div>
      <div className="hud">
        <button onClick={()=>setDetails(!details)} aria-expanded={details} className="hudToggle" title="Intel OpenVINO Telemetry HUD"><Cpu/>Intel OpenVINO <kbd>Tab</kbd><ChevronDown/></button>
        {health?<><select aria-label="Device" disabled={busy} value={scenario.device??health.default_device} onChange={e=>setScenario({...scenario,device:e.target.value})}>
          {health.available_devices.map(d=><option key={d}>{d}</option>)}</select>
          <div className="segment">{(['FP32','INT8'] as Precision[]).map(p=><button disabled={busy} key={p} aria-pressed={scenario.precision===p} onClick={()=>setScenario({...scenario,precision:p})}>{p}</button>)}</div>
          <span className="latency"><Activity/>{result?.inference_ms} ms</span></>:<span className="fallback">{audit?fallbackLabel:busy?'CONNECTING…':'API ERROR'}</span>}
      </div>
      <button className="export" disabled={!audit||busy} onClick={()=>audit&&download(audit)} title="Export Audit Report (.json)" aria-label="Export Audit Report (.json)"><Download/>Export report <small>.json</small></button>
    </header>
    {details&&<div className="details mono">{health&&result?
      <><span>Last run · {result.device} / {result.precision}</span><span>Baseline {audit.pair.baseline.inference_ms} ms</span><span>Patched {result.inference_ms} ms</span><span>{health.offline?'Offline':'Online'} · {health.status}</span></>:
      audit?'Local TypeScript simulation · No hardware measurements · Run again to retry the backend.':'Waiting for local API'}</div>}
    {error&&<div className="error" role="alert">{error} {audit&&'Showing the last completed audit.'}</div>}
    <main>
      <aside className="panel settings">
        <fieldset disabled={busy}>
          <h2><RadioTower/>Campaign</h2>
          <div className="acts segment">{acts.map((a,i)=><button key={a.title} title={a.title} aria-label={'Act '+a.number+': '+a.title} aria-pressed={act===i} onClick={()=>preset(i)}>Act {a.number}</button>)}</div>
          <div className="seed"><strong>{acts[act].title}</strong><label>Seed<input type="number" min={0} max={Number.MAX_SAFE_INTEGER} value={seed} onChange={e=>setSeed(e.target.value)}/></label></div>
          <h2><Layers/>Chaos cards <small>{scenario.cards.length} / 4</small></h2>
          <div className="cards">{cards.map(([id,label,Icon])=>{
            const on=scenario.cards.includes(id)
            return <button key={id} aria-pressed={on} onClick={()=>setScenario({...scenario,cards:on?scenario.cards.filter(c=>c!==id):[...scenario.cards,id]})}>
              <Icon/>{label}<span>{on&&<Check/>}</span></button>
          })}</div>
          <h2><SlidersHorizontal/>Policy patch</h2>
          {sliders.map(([key,label,max])=><label key={key} className="slider">{label}<output>{scenario.policy[key].toFixed(2)}</output>
            <input type="range" min={0} max={max} step={.01} value={scenario.policy[key]} aria-label={label}
              style={{background:'linear-gradient(to right,var(--cyan) '+scenario.policy[key]/max*100+'%,#25384a 0)'}}
              onChange={e=>patch(key,+e.target.value)}/></label>)}
          <button className="run" disabled={!/^\d+$/.test(seed)||!Number.isSafeInteger(+seed)} onClick={submit}><Scan/>{busy?'RUNNING AUDIT…':'RUN AUDIT & GHOST REPLAY'}</button>
        </fieldset>
        {dirty&&<small className="pending">Changes pending · Run to update results</small>}
      </aside>
      {audit?<><TacticalCanvas key={version} city={audit.city} pair={audit.pair} autoplay={version>0}/><Scorecard pair={audit.pair}/></>:
        <section className="panel loading"><Radio/>{busy?'Initializing local simulation…':'Check the API and run again.'}</section>}
    </main>
    <footer className="mono"><span><Radio/> SUTRA-9 / Dispatch audit</span><span>{result?.device?result.device+' · '+result.precision:'Local simulation'} · 128 × 128 sector</span></footer>
  </>
}
