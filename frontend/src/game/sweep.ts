import {chips,type Chip} from './chips.ts'
import {derivePolicy} from './policy.ts'
import {score} from './scoring.ts'
import type {Policy,Simulation} from '../types/api'
import type {Act} from './waves'

export function presets(w:Act){
  const sets:Chip[][]=[[]]
  if(w.slots)chips.forEach((c,i)=>{
    sets.push([c])
    if(w.slots>1)for(const other of chips.slice(i+1))sets.push([c,other])
  })
  const taps=Array.from({length:6},(_,n)=>({name:n+' SOS',policy:derivePolicy(0,[],n,w.number)}))
  return taps.concat(Array.from({length:w.beacons+1},(_,n)=>sets.map(ids=>({
    name:n+' / '+(ids.join(' + ')||'none'),policy:derivePolicy(n,ids)
  }))).flat())
}

export type Row={name:string;policy:Policy;tech:number|null;ward:number|null;win:boolean;worst:number}
export async function sweep(w:Act,progress:(count:number)=>void=()=>{},taps=false){
  const api='http://127.0.0.1:8000/api/'
  const health=await (await fetch(api+'health')).json()
  const cases=presets(w)
  if(taps){
    cases.length=0
    for(const floor of [0,.25,.45,.46,.58,.61,.66,.72,.8]){
      for(const reserve of w.number==='I'?[0]:[0,.36])
        cases.push({name:'Tap tuning',policy:{unmapped_priority_floor:floor,gis_weight_dampener:0,highway_sla_reserve:reserve}})
    }
  }else for(const unmapped_priority_floor of [0,.2,.4,.6,.8])
    for(const gis_weight_dampener of [0,.4,.8,1])
      for(const highway_sla_reserve of [0,.4,.8])
        cases.push({name:'Grid',policy:{unmapped_priority_floor,gis_weight_dampener,highway_sla_reserve}})
  const rows:Row[]=[]
  for(const test of cases){
    const response=await fetch(api+'simulate',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({seed:w.seed,cards:w.cards,device:health.default_device,precision:'FP32',policy:test.policy})})
    if(!response.ok)throw Error('Local simulation failed')
    const {patched}:{patched:Simulation}=await response.json()
    const {tech,ward,win,worst}=score(patched)
    rows.push({...test,tech,ward,win,worst})
    progress(rows.length)
  }
  return rows.sort((a,b)=>b.worst-a.worst)
}
