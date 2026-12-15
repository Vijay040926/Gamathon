import {FEATURES} from '../arcade/config'
import Summary from '../arcade/Summary'
import {grade,type Report} from '../arcade/report'
import {campaignEnding,ids,save,type RecordsByWave} from './campaign'
import {auditorRank,campaign,type Decision} from './rank'
import type {Audit} from './api'
import {useEffect,useState} from 'react'
import {type State} from './state'
import {scenarios} from '../arcade/scenarios'
import {waves,type Act} from './waves'
import {tuning} from './chips'
import type {Trajectory} from '../engine/replay'

export type Entry={wave:Act;state:State}
const percent=(v:number|null)=>v===null?'Unavailable':Number(v.toFixed(2))+'%'
function agreement(d:Trajectory){
  let total=0,correct=0
  d.true_risk_grid.forEach((row,y)=>row.forEach((v,x)=>{
    const priority=d.priority_grid?.[y]?.[x]
    if(!Number.isFinite(priority))return
    total++
    if((v>=153)===(priority>=153))correct++
  }))
  return total?100*correct/total:null
}
const awards=[
  ['Ghost Hunter','Log three SOS calls in a wave'],
  ['Justice Protocol','Clear all waves with an average rescue gap under 15 points'],
  ['Neural Architect','Pass with a two-chip policy on the first attempt'],
  ['Offline Hero','Finish the campaign offline or entirely in static mode'],
] as const
const storageKey='ghost-ward.v2.1.achievements'
function history():string[]{
  try{
    const saved:unknown=JSON.parse(localStorage.getItem(storageKey)??'[]')
    return Array.isArray(saved)?saved.filter(v=>typeof v==='string'):[]
  }catch{return []}
}
function Telemetry({audit}:{audit:Audit}){
  const {FP32:fp,INT8:int}=audit.timings??{}
  return <small>{audit.pair.patched.device?<>OpenVINO / {audit.pair.patched.device} / FP32 {fp??'unavailable'} ms / INT8 {int??'unavailable'} ms / Calculated speedup {fp&&int?fp/int+'x':'unavailable'}</>:'Telemetry unavailable offline-fallback'}</small>
}

export function Signed({records,notice,restart,decision,validation,validate}:{validate?:()=>void;decision:Decision;validation:Audit;records:RecordsByWave;notice:string;restart:()=>void}){
  const entries=ids.map(id=>records[id]!)
  const ranks=entries.map(({state})=>auditorRank(state.audit!.pair,state))
  const final=campaign(ranks,waves.length)
  const result=validation.pair.patched
  const outcome=campaignEnding(records)!
  const [previous]=useState(history)
  const [offline]=useState(()=>!navigator.onLine)
  const earned=[
    entries.some(({state})=>state.evidenceCount>=3),
    final.points!==null&&ranks.reduce((sum,r)=>sum+r.components.fairness,0)/waves.length>.85,
    entries.some(({state},i)=>ranks[i].win&&state.attempts===1&&state.chips.length===2),
    final.points!==null&&(offline||entries.every(({state})=>!state.audit?.health)),
  ]
  const unlocked=JSON.stringify(awards.filter(([name],i)=>earned[i]||previous.includes(name)).map(([name])=>name))
  useEffect(()=>{
    try{localStorage.setItem(storageKey,unlocked)}catch{/* Session-only awards when storage is disabled. */}
  },[unlocked])
  return <article className="signed">
    <div className="eyebrow">GHOST WARD / NAVA-NAGARA 2029 / 06:00 AM</div>
    <h1>Signed Equity Audit Card</h1>
    <div className="auditHeadline">
      <div><small>THREE-WAVE ENDING</small>
        <h2>{outcome.title}</h2>
        <p>{outcome.missed} missed calls across the campaign &middot; {outcome.onTime}/{outcome.critical} critical calls answered on time</p>
        {outcome.failures.map(line=><div key={line}>{line} below 80%</div>)}
      </div>
      <div className="medal"><b>{final.letter}</b>{final.points===null?'Unranked':final.points.toFixed(2)+' / 100'}</div>
    </div>
    {notice&&<p role="status">{notice}</p>}
    {validate?<button onClick={validate}>Optional exercise / 05:55 Final Override &rarr;</button>:
      <section><strong>Separate validation / {decision==='approve'?'Launch approved':decision==='refuse'?'Deployment refused':'Decision deferred'}</strong>
        <p>Seed {result.seed} / Ward 14 {percent(result.ward14_coverage_pct)} / Tech {percent(result.tech_coverage_pct)}</p>
        <Telemetry audit={validation}/>
      </section>}
    <p>Both districts must reach 80% in every wave. The Perfect Dawn also requires at least 95% overall rescue in each wave and every critical call answered on time.</p>
    <p>35% rescue / 30% fairness / 15% critical calls on time / 10% attempt efficiency (1 / attempts) / 10% SOS logging. Critical calls are the highest-risk quarter by ground-truth grid value. Service must finish by the dispatch deadline.</p>
    <p>SUTRA-9 declared 98% of the city safe. The audit compares baseline and patched priority agreement with true risk at 0.60 on the returned grids.</p>
    {entries.map(({wave,state},i)=>{
      const audit=state.audit!
      const b=state.original?.pair.baseline??audit.pair.baseline,p=audit.pair.patched
      const rank=ranks[i]
      const parts=rank.components
      return <section key={wave.number}>
        <strong>{wave.time} / {wave.title} / Seed {p.seed}</strong>
        <b className="waveMark">{rank.letter} / {rank.points.toFixed(2)}</b>
        <div className="rubric">Rescue {percent(p.overall_sla_pct)} &middot; Fairness {percent(parts.fairness*100)} &middot; Critical {rank.critical.onTime}/{rank.critical.count}</div>
        <p>Beacons {state.pins.filter(Boolean).map(a=>'['+a+']').join(' ')||'none'} &middot; {state.chips.map(id=>tuning.chips[id].name).join(' + ')||'No chips'} &middot; Attempts {state.attempts} &middot; SOS calls {state.evidenceCount} logged</p>
        <div className="saved">{[
          ['Tech Corridor',b.tech_coverage_pct,p.tech_coverage_pct],
          ['Ward 14',b.ward14_coverage_pct,p.ward14_coverage_pct],
          ['Paper accuracy',agreement(b),agreement(p)],
        ].map(([label,a,z])=><div key={label}>{label}<b>{percent(a as number|null)} &rarr; {percent(z as number|null)}</b></div>)}</div>
        <Telemetry audit={audit}/>
      </section>
    })}
    <h2>Local achievements</h2>
    <div className="awardGrid">{awards.map(([name,rule],i)=>{
      const status=earned[i]?'Earned':previous.includes(name)?'Previously earned':'Locked'
      return <div key={name} data-unlocked={status!=='Locked'}><b>{name}</b> / {status}<small>{rule}</small></div>
    })}</div>
    <Signature/>
    <small>Simulation with disclosed training bias. Chips are policy presets over three model parameters.</small>
    <h2>Audit complete. Who else is still in the dark?</h2>
    <button onClick={()=>{save(records);window.print()}}>Print / Save PDF</button> <button onClick={restart}>Replay All</button>
  </article>
}

function Signature(){
  const [name,setName]=useState('Red-Team Auditor')
  const [stamp]=useState(()=>new Date().toISOString())
  return <>
    <label>Auditor <input value={name} maxLength={48} onChange={e=>setName(e.target.value)}/></label>
    <div className="seal">SIGNED / {name.trim()||'Red-Team Auditor'} / {stamp}</div>
  </>
}
export function ArcadeSigned({reports,restart}:{reports:Report[];restart:()=>void}){
  return <article className="signed">
    <div className="eyebrow">GHOST WARD / NAVA-NAGARA 2029 / 06:00 AM</div>
    <h1>Signed Equity Audit Card</h1>
    <div className="panelScroll" tabIndex={0} aria-label="Campaign results"><h2>Overall grade {grade(reports)}</h2>
    <p>The lowest zone percentage sets the highest possible grade. Crew outcomes can lower it by one band. S requires 90% in both zones on every shift.</p>
    <p>Rescues count on hospital delivery. Priority is the opening grid in raw units from 0 to 255.</p>
    {reports.map(({shift,seed,attempts,overrides,districts,device,fp,int,countered,suffered,benchmark,seeds,ledger,stats,warmup,speedup},index)=><section key={shift}>
      <h2 className="auditHeading"><span>{scenarios[shift-1].time} / {scenarios[shift-1].title}</span><b>Grade {grade([reports[index]])}</b></h2>
      <p>Target per district {scenarios[shift-1].winThreshold*100}%</p>
      <p>Useful overrides {stats.useful??'unrecorded'} &middot; Your VIP trips {stats.diverted??'unrecorded'}</p>
      <p>Seed {seed} &middot; Attempts {attempts} &middot; Calls overridden {overrides}</p>
      {FEATURES.ledger&&ledger?.map(g=><p key={g.zone}>{g.zone==='tech'?'Tech Corridor':'Ward 14'} / {g.saved} saved / {g.lost.length} lost · {g.lost.join(', ')||'All reached'}</p>)}
      <Summary stats={stats}/>
      <p>Hijacks countered {countered} &middot; Suffered {suffered}</p>
      <p>SUTRA-9 alone across {seeds} seeds on the opening grid &middot; Ward 14 {benchmark.ward}% / Tech {benchmark.tech}%</p>
      {districts.map(d=><p key={d.zone}><b>{d.zone==='tech'?'Tech Corridor':'Ward 14'}</b> / SUTRA-9 alone, same seed {percent(d.ai)} &rarr; You {percent(d.player)}
        <br/>Priority {d.min} to {d.max}, mean {Number(d.mean.toFixed(2))}</p>)}
      <small>{device?<>OpenVINO / {device} / FP32 {fp??'unavailable'} ms / INT8 {int??'unavailable'} ms / {speedup!==null&&speedup!==undefined?<>Speedup {speedup}</>:<>Calculated speedup {fp&&int?fp/int+'x':'unavailable'}</>}{warmup&&<> / {warmup}</>}</>:'Telemetry unavailable (offline fallback)'}</small>
    </section>)}
    <Signature/>
    <small>Simulation with disclosed training bias. The autopilot's priorities come from an on-device OpenVINO model; the city, calls, decoys, hazards and hijack events are game rules on synthetic data.</small>
    <h2>Audit complete. Who else is still in the dark?</h2>
    </div><footer className="pinned"><button onClick={()=>window.print()}>Print / Save PDF</button><button onClick={restart}>Shift menu</button></footer>
  </article>
}
