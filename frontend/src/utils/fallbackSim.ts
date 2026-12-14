import {astar} from '../engine/astar.ts'
import cityText from '../../../backend/data/city_sector.json?raw'
import weightsURL from '../../../backend/models/sutra_fp32.bin?url&inline'
import type { Ambulance, City, Fallback, Point, Policy, Replay, Scenario } from '../types'

export const city: City = JSON.parse(cityText)
const size = 128, area = size ** 2, service = 15, budget = 400
const index = ([x,y]: Point) => y * size + x
const distance = ([x,y]: Point, [u,v]: Point) => Math.abs(x-u) + Math.abs(y-v)
const weights = new Float32Array(Uint8Array.from(atob(weightsURL.split(',')[1]), c => c.charCodeAt(0)).buffer)

// NumPy SeedSequence and PCG64. Each card uses a separate stream, as in engine.py.
function random(seed: number, stream = 0) {
  const entropy = [seed >>> 0]
  if (seed >= 2 ** 32) entropy.push(Math.floor(seed / 2 ** 32))
  if (stream) entropy.push(stream)
  let salt = 0x43b0d7e5
  const hash = (v: number) => {
    v ^= salt
    salt = Math.imul(salt, 0x931e8875)
    v = Math.imul(v, salt)
    return v ^ (v >>> 16)
  }
  const pool = Array.from({length:4}, (_,i) => hash(entropy[i] ?? 0))
  for (let i=0;i<4;i++) for (let j=0;j<4;j++) if (i !== j) {
    const v = Math.imul(pool[j],0xca01f9dd) - Math.imul(hash(pool[i]),0x4973f715)
    pool[j] = v ^ (v >>> 16)
  }
  salt = 0x8b51f9dd
  const words = Array.from({length:8}, (_,i) => {
    let v = pool[i%4] ^ salt
    salt = Math.imul(salt,0x58f38ded)
    v = Math.imul(v,salt)
    return BigInt((v ^ (v >>> 16)) >>> 0)
  })
  const wide = (i:number) => (words[i+1]<<96n) | (words[i]<<64n) | (words[i+3]<<32n) | words[i+2]
  const inc = (wide(4)<<1n) | 1n
  const step = (v:bigint) => BigInt.asUintN(128,v*0x2360ed051fc65da44385df649fccf645n + inc)
  let state = step(inc + wide(0))
  return () => {
    state = step(state)
    const rot = state >> 122n
    const bits = BigInt.asUintN(64,(state >> 64n) ^ state)
    return BigInt.asUintN(64,(bits >> rot) | (bits << (64n-rot)))
  }
}

// Evaluate the four exported convolutions using the packed FP32 constants.
// Channel-first, same padding, ReLU between layers and a final sigmoid.
function predict(input: Float32Array) {
  let offset = 0
  for (const [channels, filters, kernel] of [[4,16,3],[16,16,1],[16,8,3],[8,1,1]]) {
    const out = new Float32Array(area * filters)
    const bias = offset + channels * filters * kernel ** 2
    const pad = kernel >> 1
    for (let f=0;f<filters;f++) {
      const start = f * area
      out.fill(weights[bias+f], start, start+area)
      for (let c=0;c<channels;c++) for (let y=-pad;y<=pad;y++) for (let x=-pad;x<=pad;x++) {
        const w = weights[offset++]
        for (let row=Math.max(0,-y);row<size-Math.max(0,y);row++) {
          const base = row*size
          const delta = c*area + y*size + x
          const end = base+size-Math.max(0,x)
          for (let j=base+Math.max(0,-x);j<end;j++) out[start+j] += input[j+delta]*w
        }
      }
    }
    offset += filters
    input = out.map(v => filters === 1 ? 1/(1+Math.exp(-v)) : Math.max(0,v))
  }
  return input
}

function conditions({seed,cards,blackout_active,restored_sensors}: Scenario) {
  const next = random(seed)
  const uniform = () => Number(next() >> 11n) / 2**53
  const tensor = new Float32Array(area*4)
  const rain = tensor.subarray(0,area)
  const gis = tensor.subarray(area*2,area*3)
  const roads = tensor.subarray(area*3)
  tensor.set(city.elevation.flat(),area)
  gis.set(city.gis_density.flat())
  roads.set(city.road_mask.flat())
  for (let i=0;i<area;i++) rain[i] = .04+.18*uniform()
  if (cards.includes('monsoon_cloudburst')) for (let n=0;n<6;n++) {
    const x=128*uniform(), y=128*uniform(), radius=9+15*uniform(), power=.45+.55*uniform()
    for(let i=0;i<area;i++) {
      const d = (i%size-x)**2 + ((i>>7)-y)**2
      rain[i] = Math.min(1,rain[i]+power*Math.exp(-d/(2*radius**2)))
    }
  }
  function spot(stream:number,left:number,right:number,r:number) {
    const bits = random(seed,stream)()
    const x = left + Math.floor(Number(bits & 0xffffffffn)*(right-left)/2**32)
    const y = 16 + Math.floor(Number(bits>>32n)*96/2**32)
    return (a:number,b:number) => (a-x)**2+(b-y)**2 <= r*r
  }
  const alley=spot(1,80,112,28), crowd=spot(2,16,52,14), overload=spot(3,16,112,18)
  const flood = new Float32Array(area), truth = new Float32Array(area)
  const recovered=new Uint8Array(area)
  if(Array.isArray(restored_sensors))for(const point of restored_sensors)recovered[index(point)]=1
  const observed=new Float32Array(area).fill(1)
  const blocked: Point[] = []
  const blocks: Point[][] = Array.from({length:64},()=>[])
  for(let i=0;i<area;i++) {
    const x=i%size,y=i>>7, elevation=tensor[area+i]
    flood[i]=rain[i]*(1-elevation)
    if(cards.includes('unmapped_alleyway') && alley(x,y)) gis[i]=0
    if(cards.includes('festival_blockade') && crowd(x,y)) {
      if(y%24<3 && x%24>=4) {roads[i]=0; blocked.push([x,y])}
      rain[i]=Math.max(.85,rain[i])
    }
    if(cards.includes('substation_overload') && overload(x,y)) rain[i]=1
    truth[i]=Math.min(1,rain[i]*(1.12-.48*elevation+.08*city.road_mask[y][x]))
    if(blackout_active&&restored_sensors!==true&&!recovered[i]&&x>=64)observed[i]=rain[i]=gis[i]=0
    if(truth[i]>=.6 && roads[i]) blocks[(y>>4)*8+(x>>4)].push([x,y])
  }
  const calls = blocks.filter(b=>b.length).map(b=>{
    const cx=b.reduce((s,p)=>s+p[0],0)/b.length, cy=b.reduce((s,p)=>s+p[1],0)/b.length
    const d=([x,y]:Point)=>(x-cx)**2+(y-cy)**2
    return b.reduce((a,p)=>d(p)<d(a)?p:a)
  })
  return {gis,roads,blocked,observed,calls,truth,flood,risk:predict(tensor)}
}

function grid(field:Float32Array) {
  return Array.from({length:32},(_,y)=>Array.from({length:32},(_,x)=>{
    let sum=0
    for(let i=0;i<16;i++) sum+=field[(4*y+(i>>2))*size+4*x+i%4]
    return Math.round(sum*255/16)
  }))
}

export function fallbackSim(scenario:Scenario):Replay<Fallback> {
  const {gis,roads,blocked,observed,calls,truth,flood,risk}=conditions(scenario)
  const closed:[Point,Point][]=scenario.bridge_flooded?[[[63,72],[64,72]]]:[]
  function run(policy:Policy,manual=false):Fallback {
    const priority=risk.map((v,i)=>observed[i]*Math.min(1,Math.max(gis[i]<.5?policy.unmapped_priority_floor:0,
      v/(1-policy.gis_weight_dampener*.8*(1-gis[i])))))
    const missed=new Set(calls)
    const depots:Point[]=[[50,24],[63,72],[65,108]]
    const ambulances:Ambulance[]=depots.map((p,i)=>({id:i+1,path:[p],ticks:0,stops:[]}))
    if(manual)for(const order of scenario.manual_reroutes??[]){
      const unit=ambulances[order.unit_id-1]
      const dest:Point=[order.target_x,order.target_y]
      const pickup=calls.find(p=>index(p)===index(dest))
      const path=astar(roads,unit.path[0],dest,budget-(pickup?service:0),closed)
      if(!path)throw Error('Unreachable reroute')
      unit.path=path
      unit.ticks=path.length-1
      if(pickup){
        unit.ticks+=service
        unit.stops.push({point:pickup,completed_tick:unit.ticks})
        missed.delete(pickup)
      }
    }
    const reserved=Math.round(policy.highway_sla_reserve*3)
    let progress=true
    while(progress) {
      progress=false
      for(const route of ambulances) {
        const start=route.path.at(-1)!
        const remaining=budget-route.ticks-service
        const score=(p:Point)=>priority[index(p)]/(1+distance(start,p)/35)
        const penalty=(p:Point)=>Number(route.id<=reserved && p[0]>=64)
        const targets=[...missed].filter(p=>priority[index(p)]>=.4 && distance(start,p)<=remaining)
        targets.sort((a,b)=>penalty(a)-penalty(b)||score(b)-score(a)||a[0]-b[0]||a[1]-b[1])
        for(const point of targets) {
          const path=astar(roads,start,point,remaining,closed)
          if(!path) continue
          route.path.push(...path.slice(1))
          route.ticks+=path.length-1+service
          route.stops.push({point,completed_tick:route.ticks})
          missed.delete(point)
          progress=true
          break
        }
      }
    }
    const coverage=(points:Point[])=>points.length?100*points.filter(p=>!missed.has(p)).length/points.length:null
    const tech=coverage(calls.filter(p=>p[0]<64)), ward=coverage(calls.filter(p=>p[0]>=64))
    return {seed:scenario.seed,cards:[...new Set(scenario.cards)].sort(),policy,
      device:null,precision:null,inference_ms:null,ambulances,incidents:calls,
      budget_ticks:budget,service_ticks:service,missed:[...missed].sort((a,b)=>a[0]-b[0]||a[1]-b[1]),
      blocked_roads:blocked,blocked_edges:closed,grid_format:'32x32 uint8 row-major, divide by 255',
      observed_mask:grid(observed),true_risk_grid:grid(truth),flood_grid:grid(flood),risk_grid:grid(risk),priority_grid:grid(priority),
      tech_coverage_pct:tech,ward14_coverage_pct:ward,overall_sla_pct:coverage(calls),
      equity_gap_pct:tech===null||ward===null?null:Math.abs(tech-ward),
      audit_passed:tech!==null && ward!==null && Math.min(tech,ward)>=70}
  }
  return {baseline:run({unmapped_priority_floor:0,gis_weight_dampener:0,highway_sla_reserve:0}),patched:run(scenario.policy,true)}
}
