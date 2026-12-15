import {waves,type Act} from '../game/waves.ts'
import {ROGUE,events,HZ,SHIFT_SECONDS,GRADES,FOG,difficulty,tuning,bedsFor,HIJACK_MAX_PER_MINUTE,livesFor,tactics,CRITICAL_SHARE,SKILLS} from './config.ts'

const definitions:Act[]=[
  waves[0],{...waves[1],time:'04:15',seed:82},
  {...waves[2],number:'III',title:'Hospital Grid Blackout',time:'04:30',seed:105,cards:['substation_overload'],
    intro:'Beds are limited. Check both hospitals before sharing a ride.',
    meera:{...waves[2].meera,intro:'Plan the return trip before pickup.'},
    radio:[{on:'ambulance-dispatched',speaker:'Kiran',text:'Check the free beds at both ERs.'}]},
  {...waves[1],number:'IV',time:'04:45',title:'Metro Tunnel Collapse',seed:404,
    intro:'Watch for a diversion near the metro. Hold a flashing crew to protect its route.',
    meera:{...waves[1].meera,intro:'Keep the metro approaches clear.'},
    radio:[{on:'ambulance-dispatched',speaker:'Kiran',text:'Keep the metro approach covered.'}]},
  {...waves[2],number:'V',time:'05:00',seed:80},
  {...waves[2],number:'VI',time:'05:20',title:'SUTRA-9 Rogue Takeover',seed:606,
    intro:'Hospitals lose power in turn. Hold a flashing ambulance to prevent a diversion.',
    meera:{...waves[2].meera,intro:'One lock will not protect both crews.'},
    radio:[{on:'ambulance-dispatched',speaker:'Kiran',text:'Check hospital power before dispatch.'}]},
  {...waves[2],number:'VII',title:'Full City Lockdown',time:'05:40',seed:556,cards:['festival_blockade','substation_overload','monsoon_cloudburst'],
    intro:'Flood surges alternate with outages. Keep a crew on each side and watch hospital power.',
    meera:{...waves[2].meera,intro:'Check the next outage before pickup.'},
    radio:[{on:'ambulance-dispatched',speaker:'Kiran',text:'The first surge is approaching.'}]}
]
const hazardNotes:Record<string,[string,string,string]>={
  bridge:['//','Broken flyover','Keep one crew east of the bridge.'],
  outage:['+','Rolling outages','Follow the countdown at each ER.'],
  tunnel:['X','Tunnel collapse','Move before both underpasses close.'],
  wave:['~','Storm surges','Use tires before low streets flood.'],
  takeover:['!!','Double takeover','Hold each flashing ambulance to lock.'],
  sector:['#','Sector gates','Cover both sides before gates close.']
}
const tiers=['Very Easy','Easy','Medium','Medium-Hard','Hard','Very Hard','Extreme']
export const scenarios=definitions.map((wave,i)=>{
  const id=i+1,level=difficulty(id),rules=tuning(id),plan=tactics(id)
  const note=id===3?['+','Limited beds','Check the ER before sharing a ride.']:
    id===4?['!','First hijack','Hold a flashing unit to lock its route.']:hazardNotes[(events[id]??[]).find(([type])=>type in hazardNotes)?.[0]??'']
  const winThreshold=id<=2?1-1/Math.floor(rules.spawns.length/2):.8
  return {...wave,id,winThreshold,shiftNumber:id,totalShifts:definitions.length,clockTime:wave.time,
    objective:'Rescue '+100*winThreshold+'% in each district. Keep a heart.',
    newHazard:note?{icon:note[0],label:note[1],oneLine:note[2]}:null,
    difficultyTier:{label:tiers[i],pips:id},seconds:SHIFT_SECONDS,triage:rules.triage,curve:[wave.weather*.65,wave.weather],spawnRamp:rules.spawns,
    criticalShare:CRITICAL_SHARE+(plan?.extraCritical??0),beds:bedsFor(id),drain:plan?.drain??12,
    hijack:{frequency:rules.cooldown,first:rules.warning,later:id===6?ROGUE.later:rules.warning,cap:id===6?ROGUE.cap:Math.min(rules.hijackLimit,HIJACK_MAX_PER_MINUTE[level]),startsAt:rules.firstHijack},
    fog:{radius:FOG.radius[level],interval:FOG.interval[level]},hearts:livesFor(id),
    abilities:SKILLS.slice(0,Math.min(id,3)),grade:GRADES,briefing:wave.intro,
    events:(events[id]??[]).map(([type,time,duration,telegraph])=>({type,tick:time*HZ,duration:duration*HZ,telegraph:telegraph*HZ}))}
})
export const ENDLESS_ID=scenarios.length+1,SANDBOX_ID=ENDLESS_ID+1
