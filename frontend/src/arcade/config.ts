export const ATMOSPHERE={ambientTraffic:true,wakes:true,crowds:true,brownout:true,windowRelight:true,ledger:true,radioReactive:true,doppler:true,thunderDelay:true,clutchSlowmo:true,erBeds:true,searchlight:true}
export const FEATURES={render3d:{enabled:true,windows:true,water:true,traffic:true,cones:true,spots:true,shadows:true,lightning:true,rain:true,splashes:true,fog:true,streaks:true,metro:true,brownouts:true},visual:{ambientTraffic:true,crowds:true,cameraChoreo:true,hijackFeedback:true,wetLight:true,lightbarBloom:true,metroPulse:true,windowGlow:true,rainLayers:true,splashRings:true,ripples:true,skylineLightning:true,ribbon:true,etaBadge:true,magnetRings:true,ghostHand:true,zoomToCursor:true,dropoffJuice:true,replaySlider:true,glassHud:true},...ATMOSPHERE,decoys:true,helperEvents:true,quirkyRadio:true,hospitalBeds:true,roadHazards:true,abilities:true,livesClock:true,multiStop:true,hijack:true,blackout:true,xrayBattery:true,hospitalContention:true,hazards:true}
export const AUTO_FPS=45, AUTO_WINDOW_MS=3000
// Per-frame caps in Low, Medium, High order. Rings cap each ambient water
// pool; spray and gold are fixed particle pools. Lamps and windows are visible sprites.
export const QUALITY=[
  {lamps:14,windows:12,rain:120,rings:10,gold:8,traffic:20,crowds:18,spray:12},
  {lamps:28,windows:24,rain:240,rings:22,gold:16,traffic:30,crowds:32,spray:24},
  {lamps:48,windows:44,rain:420,rings:36,gold:28,traffic:40,crowds:52,spray:48}
]
export const SHIFT_LIVES=3, FINAL_SECONDS=10, END_BANNER_MS=1200
export const HZ=20, SHIFT_SECONDS=90, AI_VISIBILITY_THRESHOLD=90
export const CAPACITY=2, UNLOAD_SECONDS=1.5, CRITICAL_SHARE=.22, ENDLESS_CRITICAL_FACTOR=.8
export const HIJACK_CHECK_SECONDS=.25, HIJACK_MAX_PER_MINUTE=[3,4,5,8]
export const HIJACK={gap:50,hold:.4,immunity:7,blend:1}
export const difficulty=(n:number)=>Math.min(2,Math.max(0,n-1))
export const XRAY_DRAIN_PER_SEC=16,XRAY_RECHARGE_PER_SEC=5,XRAY_UNLOCK=30
export const FOG={radius:[5,10,12],interval:[36,18,13],duration:[5,8,10],fade:2,spot:3,first:[20,12,6],jitter:3}
export const STORM={bridge:45,surge:42,outage:9,interval:15,water:.11,levels:[.14,.17,.2],
  closures:2,rain:.55,severityRamp:.2,bridgeCell:72*128+64}
export const ENDLESS={losses:5,life:12,minLife:5,lifeRamp:1.5,gap:3.8,minGap:1.2,gapRamp:.6,
  maxCritical:.7,waterRamp:.025,maxWater:.32,period:60}
export const TRAINING={seconds:60,calls:[[0,0,5],[5,1,20],[18,0,15],[26,1,18],[39,0,14]]}
export const DISPATCH={homeOffset:12,minDistance:10,maxDistance:58,bridgeMargin:6,
  attempts:40,recent:10,spacing:12,trainingRange:38,snap:32,select:30,drag:5}
export const BOT={seeds:20,skilled:.6,sloppy:3,error:.3}
export const FLOOD_FACTOR=.4, LOAD_SECONDS=.5
export const TACTICS={
  2:{enabled:true,cluster:true,surges:false,cascade:false,beds:[5,3],drain:13,extraCritical:.06},
  3:{enabled:true,cluster:false,surges:false,cascade:false,beds:[6,4],drain:10,extraCritical:.11},
  4:{enabled:true,cluster:false,surges:false,cascade:false,beds:[5,3],drain:12,extraCritical:.13},
  5:{enabled:true,cluster:false,surges:true,cascade:true,beds:[5,3],drain:11,extraCritical:.18},
  6:{enabled:true,cluster:false,surges:false,cascade:false,beds:[5,3],drain:12,extraCritical:.16},
  7:{enabled:true,cluster:false,surges:true,cascade:false,beds:[6,4],drain:10,extraCritical:.16},
  8:{enabled:true,cluster:false,surges:true,cascade:true,beds:[6,4],drain:10,extraCritical:.14}
}
export const tactics=(n:number)=>n===2||n===3||n===4||n===5||n===6||n===7||n===8?TACTICS[n]:undefined
export const EVENTS={reopen:63,lead:5,cluster:41,spacing:1,extraFog:1.45,
  waves:[13,36,60],endlessWaves:[6,25,44],jitter:3,drain:9,soak:2,rise:.16,closures:5,cap:.46}
export const trials=30
export const bedsFor=(n:number)=>tactics(n)?.enabled?tactics(n)!.beds:HOSPITAL_BEDS
export const BASE_SPEED=22.5
const standard={speed:BASE_SPEED,hijacksEnabled:true,hijackLimit:Infinity,streetHazardsEnabled:true,
  fogOpacity:1,maxActive:Infinity,triage:true,decoy:true}
const schedule=(count:number,ramp:number,life:number)=>Array.from({length:count},(_,i)=>{
  const f=i/(count-1)
  // Leave the final caller a full pickup window before the shift ends.
  return Math.round((SHIFT_SECONDS-life)*f*(1+ramp*(1-f))*HZ)/HZ
})
export const shifts=[
  {...standard,speed:BASE_SPEED*1.30,life:30,criticalLife:30,firstHijack:0,cooldown:25,warning:5,
    hijacksEnabled:false,hijackLimit:0,streetHazardsEnabled:false,fogOpacity:.15,maxActive:2,triage:false,decoy:false,
    spawns:[0,7,9,17,25,32,39,46,53,60]},
  {...standard,speed:23,life:11,criticalLife:9,firstHijack:10,cooldown:14,warning:4,spawns:schedule(34,.12,10)},
  {...standard,speed:24.5,life:10.5,criticalLife:8.5,firstHijack:7,cooldown:12,warning:3,spawns:schedule(34,.16,10)},
  {...standard,speed:22,life:11,criticalLife:9,firstHijack:5,cooldown:11,warning:3,spawns:schedule(36,.18,10)},
  {...standard,speed:25,life:11,criticalLife:9,firstHijack:0,cooldown:8,warning:3,spawns:schedule(36,.22,10)},
  {...standard,speed:21.5,life:10.5,criticalLife:8.5,firstHijack:5,cooldown:6,warning:3,spawns:schedule(36,.2,10)},
  {...standard,speed:25,life:12,criticalLife:10,firstHijack:5,cooldown:12,warning:3,spawns:schedule(36,.2,10)},
  {...standard,speed:26,life:13,criticalLife:11,firstHijack:0,cooldown:8,warning:3,spawns:[]}
]
export const tuning=(n:number)=>shifts[Math.max(0,Math.min(n-1,shifts.length-1))]

export const VIP={first:21,jitter:5,life:35}, HELPER_DURATION=12, HELP_AT=[36,66]

export const HOSPITAL_BEDS=[5,3],BED_DRAIN_SECONDS=12,HAZARD_WIRE_SECONDS=14
export const ROAD={tree:19,wire:38,cycle:60,clear:2,detour:1.5,wireCost:3,wait:3}

export const SKILLS=['Signal Preemption','Amphibious Tires','Loudspeaker Ping']
export const POWER={cooldown:[25,30,28],duration:[6,8,4],speed:1.5,radius:26,tiers:[3,5,8],rare:.08,traffic:11}
export const STREAK_COOLDOWN_CUT=3

export const LIVES_PER_SHIFT=[5,5,6,6,7,7,7],COMBO={base:100,max:5,fire:3}
export const livesFor=(shift:number)=>shift>=8?ENDLESS.losses:FEATURES.livesClock?LIVES_PER_SHIFT[Math.max(0,shift-1)]:SHIFT_LIVES

// Minimum district coverage sets the ceiling (S requires both >=90% on every shift).
// Hearts, hijacks, ER refusals, hazards cleared and VIP trips adjust within that ceiling.
export const GRADES={
  bands:[['S',90],['A',80],['B',70],['C',60],['D',0]],
  hearts:.4,countered:1,suffered:-2,refused:-1,cleared:1,diverted:-1,cap:6
} as const

export const BARRIERS={width:32,regions:[6,9,10],gates:12,closedCap:23}
export const STREET_CAP=24
export const events:Record<number,[string,number,number,number][]>={
  2:[['bridge',STORM.bridge,EVENTS.reopen-STORM.bridge,5],['pair',41,9,5]],
  3:[['outage',15,20,5],['outage',40,20,5],['outage',65,20,5]],
  4:[['tunnel',28,62,5],['tunnel',57,33,5]],
  5:[['wave',13,9,5],['wave',36,9,5],['wave',60,9,5],['outage',42,9,5]],
  6:[['takeover',23,6,5],['takeover',54,6,5]],
  7:[['sector',12,23,5],['sector',36,23,5],['sector',60,23,5],['outage',23,14,5],['outage',67,14,5],['wave',47,9,5]]
}

export const TITLE_CARD_SECONDS=3,RETRY_CARD_SECONDS=1.2

export const TUNNEL={x:50,rows:[40,88],span:7,closings:5}
export const ROGUE={stagger:1.25,later:2,cap:HIJACK_MAX_PER_MINUTE[3]}
