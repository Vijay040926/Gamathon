import { useEffect, useRef, useState } from 'react'
import { CloudLightning, MapPinOff, Users, Zap, X, Shuffle } from 'lucide-react'
import type { Card } from '../types/api'
import { sandboxAct, type Act } from './acts'

const options=[
  ['monsoon_cloudburst','Monsoon Cloudburst',CloudLightning],
  ['unmapped_alleyway','Unmapped Alleyway',MapPinOff],
  ['festival_blockade','Festival Blockade',Users],
  ['substation_overload','Substation Overload',Zap],
] as const

export function Sandbox({source,close,launch}:{source:Act;close:()=>void;launch:(a:Act)=>void}){
  const [seed,setSeed]=useState(String(source.seed))
  const [cards,setCards]=useState<Card[]>(source.cards)
  const dialog=useRef<HTMLDialogElement>(null)
  const valid=/^\d+$/.test(seed)&&Number.isSafeInteger(Number(seed))
  useEffect(()=>{
    const el=dialog.current!
    el.show()
    return ()=>el.close()
  },[])
  return <dialog ref={dialog} className="sandbox" aria-label="Sandbox" onCancel={close}>
    <form onSubmit={e=>{
      e.preventDefault()
      if(valid)launch(sandboxAct(source,Number(seed),cards))
    }}>
      <div className="mapHead"><h2><Shuffle/>Sandbox</h2><button type="button" onClick={close} aria-label="Close sandbox"><X/></button></div>
      <label>Disaster seed<input inputMode="numeric" value={seed} onChange={e=>setSeed(e.target.value)}/></label>
      {!valid&&<p role="alert">Use a whole number from 0 to {Number.MAX_SAFE_INTEGER}.</p>}
      <h3>Chaos cards · {cards.length} / 4</h3>
      <div className="cards">{options.map(([id,name,Icon])=>{
        const on=cards.includes(id)
        return <button type="button" key={id} aria-pressed={on} onClick={()=>setCards(on?cards.filter(c=>c!==id):[...cards,id])}>
          <Icon/>{name}<b>{on?'ON':'OFF'}</b>
        </button>
      })}</div>
      <p>Combine any cards. A rank requires calls in both zones.</p>
      <button className="run" disabled={!valid}>LOAD SCENARIO</button>
    </form>
  </dialog>
}
