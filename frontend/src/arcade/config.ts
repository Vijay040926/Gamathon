export const ATMOSPHERE={ambientTraffic:true,wakes:true,crowds:true,brownout:true,windowRelight:true,ledger:true,radioReactive:true,doppler:true,thunderDelay:true,clutchSlowmo:true,erBeds:true,searchlight:true}
export const FEATURES={visual:{wetLight:true,lightbarBloom:true,metroPulse:true,windowGlow:true,rainLayers:true,splashRings:true,ripples:true,skylineLightning:true,ribbon:true,etaBadge:true,magnetRings:true,ghostHand:true,zoomToCursor:true,dropoffJuice:true,replaySlider:true,glassHud:true},...ATMOSPHERE,decoys:true,helperEvents:true,quirkyRadio:true,hospitalBeds:true,roadHazards:true,abilities:true,livesClock:true,multiStop:true,hijack:true,blackout:true,xrayBattery:true,hospitalContention:true,hazards:true}
export const AUTO_FPS=45, AUTO_WINDOW_MS=3000
export const QUALITY=[
  {windows:12,rain:120,rings:10,gold:8,traffic:20,crowds:18,spray:12},
  {windows:24,rain:240,rings:22,gold:16,traffic:30,crowds:32,spray:24},
  {windows:44,rain:420,rings:36,gold:28,traffic:40,crowds:52,spray:48}
]
export const SHIFT_LIVES=3, FINAL_SECONDS=10, END_BANNER_MS=1200
export const HZ=20, SHIFT_SECONDS=90, AI_VISIBILITY_THRESHOLD=90
export const CAPACITY=2, UNLOAD_SECONDS=1.5, CRITICAL_SHARE=.22, ENDLESS_CRITICAL_FACTOR=.8
export const HIJACK_CHECK_SECONDS=.25, HIJACK_MAX_PER_MINUTE=[3,4,5]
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
const standard={hijacksEnabled:true,streetHazardsEnabled:true,fogOpacity:1,maxActive:Infinity,triage:true}
const schedule=(count:number)=>Array.from({length:count},(_,i)=>Math.round(76*i/(count-1)*HZ)/HZ)
export const shifts=[
  {speed:30.375,life:28,criticalLife:28,firstHijack:0,cooldown:25,warning:5,
    hijacksEnabled:false,streetHazardsEnabled:false,fogOpacity:0.15,maxActive:2,triage:false,
    spawns:[0,7,9,18,25,32,39,46,53,60,67,74]},
  {...standard,speed:24.75,life:20,criticalLife:20,firstHijack:25,cooldown:25,warning:5,spawns:schedule(16)},
  {...standard,speed:23.75,life:16,criticalLife:16,firstHijack:0,cooldown:9,warning:2,spawns:schedule(20)}
]
export const tuning=(n:number)=>shifts[Math.max(0,Math.min(n-1,shifts.length-1))]

export const VIP={first:21,jitter:5,life:35}, HELPER_DURATION=12, HELP_AT=[36,66]

export const HOSPITAL_BEDS=[5,3],BED_DRAIN_SECONDS=12,HAZARD_WIRE_SECONDS=14
export const ROAD={tree:19,wire:38,cycle:60,clear:2,detour:1.5,wireCost:3,wait:3}

export const SKILLS=['Signal Preemption','Amphibious Tires','Loudspeaker Ping']
export const POWER={cooldown:[25,30,28],duration:[6,8,4],speed:1.5,radius:26,tiers:[3,5,8],rare:.08,traffic:11}
export const STREAK_COOLDOWN_CUT=3

export const LIVES_PER_SHIFT=[5,4,3],COMBO={base:100,max:5,fire:3}
export const livesFor=(shift:number)=>shift===4?ENDLESS.losses:FEATURES.livesClock?LIVES_PER_SHIFT[difficulty(shift)]:SHIFT_LIVES
