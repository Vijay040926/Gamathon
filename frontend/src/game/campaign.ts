import type {Entry} from './Signed'
import type {Act} from './waves'
import {waves} from './waves.ts'
import {tuning} from './chips.ts'
import {criticalCalls} from './rank.ts'
import {WIN_THRESHOLD} from './scoring.ts'

export const ids=['wave1','wave2','wave3'] as const
export type WaveId=typeof ids[number]
export type RecordsByWave=Partial<Record<WaveId,Entry>>
export {save,restore,clearResults,hasBackups} from './save.ts'
export function waveId(wave:Act){
  const id=wave.number==='I'?'wave1':wave.number==='II'?'wave2':wave.number==='III'?'wave3':undefined
  return id&&waves[ids.indexOf(id)].seed===wave.seed?id:undefined
}
export function valid(id:WaveId,entry?:Entry):entry is Entry{
  try{
    if(!entry||entry.state.phase!=='VERDICT'||waveId(entry.wave)!==id)return false
    const {audit,chips,pins,orders}=entry.state
    if(!audit||!Array.isArray(pins)||pins.some(p=>p!==null&&(!Array.isArray(p)||p.length!==2))||!Array.isArray(orders)||!Array.isArray(chips)||
      !chips.every(chip=>Object.hasOwn(tuning.chips,chip)))return false
    for(const d of [audit.pair.baseline,audit.pair.patched]){
      if(d.seed!==entry.wave.seed||!Array.isArray(d.missed)||!d.incidents.length||
        ![d.ward14_coverage_pct,d.tech_coverage_pct,d.overall_sla_pct].every(p=>p!==null&&Number.isFinite(p)&&p>=0&&p<=100)||
        !d.ambulances.length||!d.true_risk_grid.length||!criticalCalls(d).count)return false
    }
    return true
  }catch{return false}
}
export function missing(records:RecordsByWave){
  return ids.filter(id=>!valid(id,records[id]))
}
export function record(records:RecordsByWave,entry:Entry){
  const id=waveId(entry.wave)
  return id&&valid(id,entry)?{...records,[id]:entry}:records
}

export function campaignEnding(records:RecordsByWave){
  if(missing(records).length)return null
  const failures:string[]=[]
  let missed=0,perfect=true,onTime=0,critical=0
  for(const id of ids){
    const {wave,state}=records[id]!
    const p=state.audit!.pair.patched
    const calls=criticalCalls(p)
    onTime+=calls.onTime
    critical+=calls.count
    missed+=p.missed.length
    const label='Wave '+wave.number+' / '+wave.title
    if(p.ward14_coverage_pct!<WIN_THRESHOLD*100)failures.push(label+' - Ward 14')
    if(p.tech_coverage_pct!<WIN_THRESHOLD*100)failures.push(label+' - Tech Corridor')
    if(p.overall_sla_pct!<95||calls.onTime!==calls.count)perfect=false
  }
  const title=!failures.length&&perfect?'The Perfect Dawn':
    !failures.length?'The Human Algorithm':'The Invisible City'
  return {title,missed,failures,critical,onTime}
}
