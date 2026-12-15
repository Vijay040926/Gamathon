import {useState} from 'react'
import {bots,measure} from './balance'
import {scenarios as waves} from './scenarios'
import {payload} from '../game/storm'
import {run} from '../game/api'
import {trials} from './config'

export default function BalancePage(){
  const [rows,set]=useState<ReturnType<typeof measure>[]>([])
  const [busy,start]=useState(false)
  async function check(){
    start(true);set([])
    try{
      for(const [i,w] of waves.entries()){
        const a=await run(payload(w))
        for(const bot of bots){
          await new Promise(r=>setTimeout(r,0))
          const result=measure(a.city,a.pair.baseline.priority_grid,i+1,w.seed,bot,3,trials)
          set(old=>[...old,result])
        }
      }
    }finally{start(false)}
  }
  return <main className="stormScrim"><section className="resultPanel balancePage"><h2>Dispatch balance</h2>
    <button disabled={busy} onClick={check}>{busy?'Measuring…':'Run '+trials+' seeds per shift'}</button>
    <table cellPadding={6}><thead><tr>{['Shift','Bot','Ward 14 %','Tech %','Win %','Idle %','Calls','Deadline (s)'].map(x=><th key={x}>{x}</th>)}</tr></thead>
    <tbody>{rows.map(r=><tr key={r.shift+r.bot}>{Object.entries(r).map(([k,v])=><td key={k}>{v}</td>)}</tr>)}</tbody></table>
  </section></main>
}
