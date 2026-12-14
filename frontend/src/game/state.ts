import {score} from './scoring.ts'
import { derivePolicy } from './policy.ts'
import type { Chip } from './chips.ts'
import { intersection } from './input.ts'
export const reconSeconds=35
import type { Order, Point, Policy, Scenario } from '../types/api'
import type { Act } from './acts'
import type { Audit } from './api'

export type Phase='BRIEFING'|'RECON'|'OVERRIDE'|'LOCKED'|'REPLAY'|'VERDICT'
export type Pins=(Point|null)[]
export interface Loadout {pins:Pins;chips:Chip[]}
export interface Settings extends Loadout {balance?:number;drone?:Point;bridge?:boolean;orders:Order[]; restored:boolean}
export const price={beacon:15,chip:25,order:5,sensors:15,drone:20,bridge:25}
export function spent(s:Settings){
  if(s.balance!==undefined)return 100-s.balance
  return s.pins.filter(Boolean).length*price.beacon+s.chips.length*price.chip+
    s.orders.length*price.order+Number(s.restored)*price.sensors+
    (s.drone?price.drone:0)+(s.bridge?price.bridge:0)
}
function purchase(s:State,change:Partial<Settings>){
  const next={...s,...change,feedback:''}
  const shortage=spent(next)-100
  return shortage>0?{...s,feedback:'Insufficient IC. Free '+shortage+' IC first.'}:next
}
export interface State extends Settings {
  feedback:string
  forecasts:number
  phase:Phase
  audit?:Audit
  original?:Audit
  slots:number
  attempts:number
  seconds:number
  evidence:number[]
  evidenceCount:number
}
export const initial:State={orders:[],restored:false,feedback:'',forecasts:0,phase:'BRIEFING',slots:2,attempts:0,seconds:reconSeconds,pins:[null,null],chips:[],evidence:[],evidenceCount:0}

export function policy({pins,chips}:Loadout):Policy {
  return derivePolicy(pins.filter(Boolean).length,chips)
}

export const scanRadius=14
export function scanCells([cx,cy]:Point){
  const cells:Point[]=[]
  for(let y=Math.max(0,cy-scanRadius);y<=Math.min(127,cy+scanRadius);y++)
    for(let x=Math.max(64,cx-scanRadius);x<=Math.min(127,cx+scanRadius);x++)
      if((x-cx)**2+(y-cy)**2<=scanRadius**2)cells.push([x,y])
  return cells
}

export function scenario(act:Act, settings:Settings, device:string|null, precision:Scenario['precision']):Scenario {
  return {seed:act.seed,cards:act.cards,policy:policy(settings),device,precision,
    ...(act.number==='III'?{blackout_active:true,restored_sensors:settings.restored||!!settings.drone&&scanCells(settings.drone)}:{}),
    ...(act.surge?{bridge_flooded:!settings.bridge}:{}),
    ...(settings.orders.length?{manual_reroutes:settings.orders}:{})}
}

type Action=
  | {type:'loaded';audit:Audit}
  | {type:'start'|'skip'|'restore'|'forecast'}
  | {type:'drone';point?:Point}
  | {type:'bridge'}
  | {type:'notice';message:string}
  | {type:'commit';loadout:Loadout}
  | {type:'order';unit:number;point?:Point}
  | {type:'finish'|'lock'; now:number}
  | {type:'pin';index:number;point:Point|null}
  | {type:'chip';id:Chip}
  | {type:'log';id:number}
  | {type:'timer';seconds:number}

export function reducer(s:State,a:Action):State {
  if(a.type==='loaded'){
    if(s.phase==='BRIEFING') return {...s,audit:a.audit,original:a.audit}
    if(s.phase==='LOCKED') return {...s,audit:a.audit,phase:'REPLAY'}
  }
  if(a.type==='start'&&s.phase==='BRIEFING'&&s.audit) return {...s,phase:'RECON'}
  if(s.phase==='RECON'){
    if(a.type==='timer')return {...s,seconds:Math.max(0,Math.min(s.seconds,a.seconds))}
    if(a.type==='log'&&s.seconds>0&&s.evidenceCount<3&&!s.evidence.includes(a.id))
      return {...s,evidence:[...s.evidence,a.id],evidenceCount:s.evidenceCount+1}
    if(a.type==='skip'||(a.type==='finish'&&(s.seconds===0||s.evidenceCount===3)))return {...s,phase:'OVERRIDE'}
  }
  if(a.type==='finish'&&s.phase==='REPLAY'&&s.audit)
    return {...s,phase:score(s.audit.pair.patched).win?'VERDICT':'OVERRIDE'}
  if(s.phase!=='OVERRIDE')return s
  if(a.type==='notice')return {...s,feedback:a.message}
  if(a.type==='drone'){
    const p=a.point
    if(p&&(p[0]<64||p[0]>=128||p[1]<0||p[1]>=128))return {...s,feedback:'Choose a sector inside Ward 14.'}
    return purchase(s,{drone:p})
  }
  if(a.type==='bridge')return purchase(s,{bridge:!s.bridge})
  if(a.type==='forecast')return s.forecasts<2?{...s,forecasts:s.forecasts+1}:s
  if(a.type==='restore')return purchase(s,{restored:!s.restored})
  if(a.type==='commit'){
    const {pins,chips}=a.loadout
    if(chips.length>s.slots||pins.length!==s.pins.length)return s
    return purchase(s,{pins,chips})
  }
  if(a.type==='order'){
    const orders=s.orders.filter(o=>o.unit_id!==a.unit)
    if(a.point){
      const [target_x,target_y]=a.point
      if(orders.some(o=>o.target_x===target_x&&o.target_y===target_y))
        return {...s,feedback:'Another crew already has this destination.'}
      orders.push({unit_id:a.unit,target_x,target_y})
    }
    return purchase(s,{orders})
  }
  if(a.type==='lock')return {...s,phase:'LOCKED',attempts:s.attempts+1}
  if(a.type==='chip'){
    if(s.chips.includes(a.id))return purchase(s,{chips:s.chips.filter(id=>id!==a.id)})
    return s.chips.length<s.slots?purchase(s,{chips:[...s.chips,a.id]}):s
  }
  if(a.type==='pin'){
    const p=a.point
    if(a.index<0||a.index>=s.pins.length||!Number.isInteger(a.index)) return s
    if(p&&(!s.audit||!intersection(s.audit.city.road_mask,p[0],p[1])||p[0]<64||p[0]>=128||p[1]<0||p[1]>=128||
      !Number.isInteger(p[0])||!Number.isInteger(p[1])||
      s.pins.some((q,i)=>i!==a.index&&q&&q[0]===p[0]&&q[1]===p[1]))) return s
    const pins=s.pins.slice()
    pins[a.index]=p
    return purchase(s,{pins})
  }
  return s
}
