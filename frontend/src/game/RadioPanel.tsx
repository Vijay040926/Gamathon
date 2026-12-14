import {audio} from '../audio/engine'
import { useEffect, useState } from 'react'
import { Radio } from 'lucide-react'
import type { Script } from './radio'

export default function RadioPanel({queue}:{queue:Script[]}) {
  const [index,setIndex]=useState(0)
  const [length,setLength]=useState(0)
  const line=queue[index]
  useEffect(()=>{
    if(line) audio.crackle()
  },[line])
  const complete=!!line&&length===line.text.length
  useEffect(()=>{if(complete) audio.crackle()},[complete])
  const more=index+1<queue.length
  useEffect(()=>{
    if(!line) return
    if(length<line.text.length) {
      const t=setTimeout(()=>setLength(n=>n+1),28)
      return ()=>clearTimeout(t)
    }
    if(more) {
      const t=setTimeout(()=>{setLength(0);setIndex(n=>n+1)},1500)
      return ()=>clearTimeout(t)
    }
  },[line,length,more])
  return <section className={line?.speaker==='VayuGrid'?'receiver intercepted':'receiver'}>
    <div className="rxTitle"><Radio/>112 / FIELD RADIO
      <span className="signal" aria-label="Radio signal">{[4,7,10,13,16].map(h=><i key={h} style={{height:h}}/>)}</span>
    </div>
    <div className="crt">
      <strong>{line?.speaker??'Dispatch'} <small>{line?'RX '+String(index+1).padStart(2,'0'):'STANDBY'}</small></strong>
      <p aria-label={line?.text}>{line?line.text.slice(0,length):'Listening for calls…'}<b/></p>
    </div>
  </section>
}
