import {useState} from 'react'
import {waves} from './waves'
import {sweep,type Row} from './sweep'

export default function SweepPage(){
  const [index,setIndex]=useState(0)
  const [rows,setRows]=useState<Row[]>([])
  const [status,setStatus]=useState('')
  const [busy,setBusy]=useState(false)
  return <article className="signed">
    <h1>OpenVINO / FP32 sweep</h1>
    <select disabled={busy} value={index} onChange={e=>{setIndex(+e.target.value);setRows([]);setStatus('')}}>
      {waves.map((w,i)=><option value={i} key={w.number}>{w.title} / {w.seed}</option>)}
    </select>
    <button disabled={busy} onClick={async()=>{
      setBusy(true);setRows([]);setStatus('Connecting locally')
      try{setRows(await sweep(waves[index],n=>setStatus(n+' measured')))}
      catch{setStatus('Local backend unavailable. Sweep disabled.')}
      finally{setBusy(false)}
    }}>Run sweep</button> {status}
    <table><thead><tr>{['Beacons / chips','Floor','Damp','Reserve','Ward 14 %','Tech %','Result'].map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{rows.map((r,i)=><tr key={i}><td>{r.name}</td>{Object.values(r.policy).map((v,j)=><td key={j}>{v}</td>)}<td>{r.ward}</td><td>{r.tech}</td><td>{r.win?'WIN':'FAIL'}</td></tr>)}</tbody>
    </table>
  </article>
}
