import {ids,valid,type WaveId,type RecordsByWave} from './campaign.ts'
import {waves} from './waves.ts'
import {scenarios} from '../arcade/scenarios.ts'
export const SAVE_VERSION=4
const arcadeKeys=['ghostward.arcade.v2.tutorial','ghostward.arcade.v2.best','ghostward.arcade.v4.reports','ghostward.arcade.v3.score','ghostward.arcade.v3.streak','ghostward.arcade.v3.guide']
const key='ghostward.save.v2', prefix=key+'.audit.', tutorial=key+'.tutorial'
export function resetProgress(){
  clearResults()
  try{
    for(const k of [key,tutorial,...arcadeKeys,'ghostward.arcade.v3.reports','ghost-ward.field-intro.1',...['results','city',...ids].map(i=>'ghost-ward.campaign.v3.'+i)])localStorage.removeItem(k)
  }catch{/* session only */}
}
export function progress():number{
  try{
    const raw=localStorage.getItem(key)
    if(!raw)return 1
    const data=JSON.parse(raw)
    if(data.version===SAVE_VERSION&&scenarios.some(s=>s.id===data.maxWaveReached))return data.maxWaveReached
  }catch{/* discard malformed saves */}
  resetProgress()
  return 1
}
export function unlock(wave:number){
  const maxWaveReached=Math.min(scenarios.length,Math.max(progress(),wave))
  try{localStorage.setItem(key,JSON.stringify({version:SAVE_VERSION,maxWaveReached}))}catch{/* session only */}
  return maxWaveReached
}
export function first(){try{return localStorage.getItem(tutorial)!=='seen'}catch{return true}}
export function seen(){try{localStorage.setItem(tutorial,'seen')}catch{/* session only */}}
if(typeof window!=='undefined'&&typeof location!=='undefined'){
  const url=new URL(location.href)
  if(url.searchParams.get('reset')==='1'){
    resetProgress()
    url.searchParams.delete('reset')
    history.replaceState(null,'',url)
  }
}
// The static city is shared. Storing it twice per audit would exhaust browser quotas.
export function save(records:RecordsByWave){
  try{
    const city=ids.map(id=>records[id]?.state.audit?.city).find(Boolean)
    if(!city)return false
    const packed:Partial<Record<WaveId,unknown>>={}
    for(const id of ids){
      const entry=records[id]
      if(!valid(id,entry))continue
      const {state}=entry,audit=state.audit!
      const baseline=state.original?.pair.baseline??audit.pair.baseline
      packed[id]={wave:entry.wave,state:{...state,original:undefined,audit:{...audit,city:undefined,pair:{...audit.pair,baseline}}}}
    }
    localStorage.setItem(prefix+'city',JSON.stringify(city))
    const snapshot=JSON.stringify(packed)
    localStorage.setItem(prefix+'results',snapshot)
    // Independent per-wave copies allow recovery from a damaged campaign snapshot.
    for(const id of ids)if(packed[id])localStorage.setItem(prefix+id,JSON.stringify(packed[id]))
    return true
  }catch{return false}
}
export function restore(recover?:WaveId):RecordsByWave{
  const records:RecordsByWave={}
  try{
    const city=JSON.parse(localStorage.getItem(prefix+'city')??'null')
    if(!city?.gis_density?.length)return records
    const data=recover?{[recover]:JSON.parse(localStorage.getItem(prefix+recover)??'null')}:
      JSON.parse(localStorage.getItem(prefix+'results')??'{}')
    for(const id of ids){
      const entry=data?.[id]
      if(!valid(id,entry))continue
      entry.state.audit!.city=city
      entry.wave=waves[ids.indexOf(id)]
      records[id]=entry
    }
  }catch{resetProgress();return {}}
  return records
}
export function hasBackups(){
  try{return ids.some(id=>localStorage.getItem(prefix+id)!==null)}catch{return false}
}
export function clearResults(){
  try{for(const key of ['results',...ids,'city'])localStorage.removeItem(prefix+key)}catch{/* session only */}
}

export function arcadeRead(i:number){
  try{return localStorage.getItem(arcadeKeys[i])}catch{return null}
}
export function arcadeWrite(i:number,v:string){
  try{localStorage.setItem(arcadeKeys[i],v)}catch{/* In-memory session only. */}
}
