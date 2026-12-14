import type { Ambulance, Scenario, Point } from '../types/api'
import {request,type Audit} from './api'
import {intersection} from './input'
import {policy,spent,type Loadout,type State} from './state'

interface Prediction {
  candidate_id:string
  label:string
  predicted_ward14_pct:number|null
  predicted_tech_pct:number|null
  missed_calls:number
  ic_cost:number
  trajectories:Ambulance[]
}
export type Future=Prediction & {loadout:Loadout;local:boolean}

export async function forecast(audit:Audit,scenario:Scenario,state:State):Promise<Future[]>{
  const {policy:base_policy,...context}=scenario
  const pins=state.pins.slice()
  // Keep one existing junction or choose the closest junction to the ward centre.
  let best:Point|null=pins.find(p=>p!==null)??null
  if(!best){
    let distance=Infinity
    for(let y=0;y<128;y++)for(let x=64;x<128;x++){
      const d=(x-96)**2+(y-64)**2
      if(d<distance&&intersection(audit.city.road_mask,x,y)){best=[x,y];distance=d}
    }
  }
  pins.fill(null)
  pins[0]=best
  const plans:Loadout[]=[
    {pins:pins.map(()=>null),chips:[]},
    {pins:pins.map(()=>null),chips:['flood']},
    {pins,chips:state.slots===1?['floor']:['floor','fleet']},
  ]
  // Focus uses all available beacons and aggressively prioritises unmapped calls.
  const focus=plans[1]
  for(let y=64;y<128&&focus.pins.includes(null);y++)for(let x=80;x<128&&focus.pins.includes(null);x++)
    if(intersection(audit.city.road_mask,x,y))focus.pins[focus.pins.indexOf(null)]=[x,y]
  if(state.slots>1)focus.chips.push('floor')
  const candidates=plans.map((plan,i)=>({
    candidate_id:['A','B','C'][i],label:['Original AI','Ward 14 Focus','Balanced Override'][i],
    policy:policy(plan),ic_cost:spent({...state,...plan})
  }))
  if(audit.health){
    try{
      const response=await request<{candidates:Prediction[]}>('forecast',{...context,base_policy,candidates})
      return candidates.map((c,i)=>{
        const result=response.candidates.find(r=>r.candidate_id===c.candidate_id)
        if(!result)throw Error('Incomplete forecast')
        return {...result,local:false,loadout:plans[i]}
      })
    }catch{/* The local model remains available after an uplink loss. */}
  }
  const {fallbackSim}=await import('../utils/fallbackSim')
  return candidates.map((c,i)=>{
    const p=fallbackSim({...context,policy:c.policy}).patched
    return {...c,local:true,loadout:plans[i],predicted_ward14_pct:p.ward14_coverage_pct,
      predicted_tech_pct:p.tech_coverage_pct,missed_calls:p.missed.length,trajectories:p.ambulances}
  })
}
