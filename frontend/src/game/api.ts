import type { City, Health, Replay, Results, Scenario, Precision } from '../types/api'
export const fallbackLabel='STATIC WEB FALLBACK (NO OPENVINO)'
const api=typeof location!=='undefined'&&location.port==='8000'?'/api/':'http://127.0.0.1:8000/api/'

export type Timings = Partial<Record<Precision, number>>
export interface Audit {timings?:Timings;city:City;health:Health|null;pair:Results;requested:Scenario}

export async function request<T>(path:string,body?:object,signal?:AbortSignal):Promise<T> {
  const response=await fetch(api+path,{signal:signal?AbortSignal.any([signal,AbortSignal.timeout(6000)]):AbortSignal.timeout(45000),...(body?{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
    }:{})})
  if(!response.ok) throw Error('API '+path+' returned '+response.status+'. Check the local backend and retry.')
  return response.json()
}

export async function local(scenario:Scenario):Promise<Audit> {
  const {city,fallbackSim}=await import('../utils/fallbackSim')
  return {health:null,city,pair:fallbackSim(scenario),requested:scenario}
}

export async function run(scenario:Scenario,previous?:Audit,compare=false,signal?:AbortSignal,side:'baseline'|'patched'='patched'):Promise<Audit> {
  if((typeof navigator!=='undefined'&&navigator.onLine===false)||(typeof location!=='undefined'&&new URLSearchParams(location.search).has('static'))) return local(scenario)
  try {
    const health=previous?.health??await request<Health>('health',undefined,signal)
    const requested={...scenario,device:scenario.device??health.default_device}
    const [city,pair]=await Promise.all([previous?.health?previous.city:request<City>('city',undefined,signal),request<Replay>('simulate',requested,signal)])
    const measured=pair[side]
    const timings:Timings={[measured.precision]:measured.inference_ms}
    if(compare){
      // Compare like-for-like patched inferences. Keep the selected run for gameplay.
      const precision=measured.precision==='FP32'?'INT8':'FP32'
      try {
        const other=(await request<Replay>('simulate',{...requested,precision},signal))[side]
        if(other.device===measured.device && other.precision===precision && other.seed===measured.seed)
          timings[precision]=other.inference_ms
      } catch {
        // The selected run remains valid even if the comparison device becomes unavailable.
      }
    }
    return {health,city,pair,requested,timings}
  } catch {
    signal?.throwIfAborted()
    return local(scenario)
  }
}

export function download(audit:Audit) {
  const report={mode:audit.health?'OpenVINO':fallbackLabel,exported_at:new Date().toISOString(),
    city_seed:audit.city.seed,patched_inference_ms:audit.timings,...audit.pair}
  const link=document.createElement('a')
  link.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}))
  link.download='ghost-ward-audit-'+audit.pair.patched.seed+'.json'
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),1000)
}

