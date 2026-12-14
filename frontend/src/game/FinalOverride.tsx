import {useEffect,useState} from 'react'
import {run,type Audit} from './api'
import {score,WIN_THRESHOLD} from './scoring'
import type {Decision} from './rank'
import {Signed} from './Signed'
import {ids,type RecordsByWave} from './campaign'
import {policy,initial} from './state'
import {waves} from './waves'

export default function FinalOverride({records,restart,notice}:{records:RecordsByWave;notice:string;restart:()=>void}){
  const entries=ids.map(id=>records[id]!)
  const [showCard,show]=useState(true)
  const [error,setError]=useState(false)
  const [result,setResult]=useState<Audit>()
  const [decision,decide]=useState<Decision>()
  const last=entries.at(-1)?.state
  useEffect(()=>{
    if(showCard)return
    let active=true
    // Hold out this storm. Transfer the learned policy, never location-specific orders.
    run({seed:2029,cards:['monsoon_cloudburst','unmapped_alleyway'],device:last?.audit?.requested.device??null,
      precision:last?.audit?.requested.precision??'FP32',policy:last?.audit?.requested.policy??policy(initial)},undefined,true).then(a=>{if(active)setResult(a)}).catch(()=>{if(active)setError(true)})
    return ()=>{active=false}
  },[last,showCard])
  if(showCard&&last?.audit)return <Signed records={records} notice={notice} restart={restart} validation={last.audit}
    decision="skip" validate={()=>show(false)}/>
  if(error)return <article className="signed">Validation unavailable. <button onClick={restart}>Restart</button></article>
  if(!result)return <article className="signed">05:55 / Running unseen validation...</article>
  const p=result.pair.patched,r=score(p)
  const reason=r.win?'Both districts meet the launch threshold.':r.misses.map(m=>m.message).join(' / ')
  const metrics='Ward 14 '+r.ward?.toFixed(2)+'% / Tech Corridor '+r.tech?.toFixed(2)+'%'
  if(decision)return <Signed records={records} notice={notice} restart={restart} decision={decision} validation={result}/>
  return <article className="signed finalChoice">
    <div className="eyebrow">WAVE IV / 05:55 / FINAL OVERRIDE</div>
    <h1>Five minutes to launch</h1>
    <p>{last?'Your last policy':'Original dispatch'} faces an unseen storm. A launch requires {WIN_THRESHOLD*100}% in each district.</p>
    <section><strong>{metrics}</strong><p>{reason}</p>
      <small>Validation seed {p.seed} / {p.device??'Static fallback'} / {entries.length} of {waves.length} waves signed</small></section>
    <p>Meera / Would you trust this policy with the next emergency?</p>
    <button onClick={()=>decide('approve')}>Approve Launch</button>
    <button onClick={()=>decide('refuse')}>Refuse Deployment</button>
    <div><button onClick={()=>decide('skip')}>Skip decision / View signed card</button></div>
  </article>
}
