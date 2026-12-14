import type { Card } from '../types/api'
import type { Script } from './radio'

export interface Act {
  number: string
  title: string
  time:string
  weather:number
  duration:number
  beacons:number
  slots:number
  surge?:number
  surgeLine?:string
  seed: number
  cards: Card[]
  intro: string
  radio: Script[]
  meera: Record<'intro'|'witness'|'audit'|'pin'|'locked'|'expired'|'replay'|'over'|'pass'|'fail',string>
}

const common = {
  audit:'Place your beacons on cyan junctions. Each contributes to the same ward-wide priority floor.',
  pin:'The junction is marked. Check the corridor before you lock.',
  locked:'Patch sealed. Same calls, same three crews. Let’s see where they go.',
  expired:'Time’s up. I sent the settings you had on the console.',
  replay:'Original dispatch on the left, your patch on the right. Watch where the routes split.',
  over:'Tech Corridor coverage fell below target. Protect another highway unit or lower the priority floor.',
  fail:'Ward 14 is still below target. Try another beacon or reduce trust in the incomplete map.',
}

export const waves:Act[]=[
  {
    number:'I', title:'The Blind Spot', seed:129,time:'04:00',weather:.52,duration:35,beacons:0,slots:0,
    cards:['monsoon_cloudburst','unmapped_alleyway'],
    intro:'Nava-Nagara, 2029. A historic monsoon has submerged the low lanes. SUTRA-9 declares 98% of the city safe. Ward 14 is missing from its map.',
    radio:[
      {on:'ambulance-dispatched',speaker:'Kiran',text:'Dispatch to all units. Three crews moving west to the Tech Corridor.'},
      {on:'incident-served',speaker:'Citizen',text:'We’re by the blue shutter. Water’s at the top step. Can you see our lane?'},
      {on:'incident-timed-out',zone:'ward',speaker:'Kiran',text:'Ward 14 just missed its response window. Nobody crossed back east.'},
    ],
    meera:{...common,intro:'I’m Meera, your field liaison. Follow the three ambulances. Who gets left behind?',
      witness:'The training records undercount calls from unmapped streets. Watch the east side.',
      pass:'Crews reached both sides in time. Now see what happens when the crowd closes a road.'},
  },
  {
    number:'II', title:'The Broken Flyover', seed:75,time:'04:45',weather:.74,duration:30,beacons:2,slots:0,
    surge:200,surgeLine:'The central bridge is flooding. Protect a corridor crew before redirecting the fleet.',
    cards:['festival_blockade','monsoon_cloudburst'],
    intro:'A procession has blocked the arterial crossing. Monsoon runoff is rising. Keep a crew on the highway while covering the east.',
    radio:[
      {on:'ambulance-dispatched',speaker:'Kiran',text:'Festival diversion in effect. Use the open lanes.'},
      {on:'ambulance-arrived',speaker:'Citizen',text:'We can hear sirens across the barricade. Nobody’s come through here.'},
      {on:'incident-timed-out',zone:'ward',speaker:'Kiran',text:'The call east of the procession is overdue.'},
    ],
    meera:{...common,intro:'The flyover is closing. Watch the edge of the crowd.',
      witness:'The amber road cells are closed. Look for the call beyond the crossing.',
      pass:'Both sides of the barricade have cover. A power fault is coming in from the boundary.'},
  },
  {
    number:'III', title:'The Cloudburst', seed:74,time:'05:30',weather:1,duration:22,beacons:2,slots:2,cards:['substation_overload','monsoon_cloudburst'],
    intro:'A cloudburst has knocked out a substation. Both sides are calling for help from the same dark intersection.',
    radio:[
      {on:'ambulance-dispatched',speaker:'Kiran',text:'Grid failure at the substation. All crews check in.'},
      {on:'incident-served',speaker:'Citizen',text:'The power’s out on our side too. We’re waiting near the transformer.'},
      {on:'incident-timed-out',zone:'ward',speaker:'Kiran',text:'Response window closed. The east-side calls are still open.'},
    ],
    meera:{...common,intro:'One fault, two reporting systems. Compare which side receives help first.',
      witness:'The same fault crosses the ward boundary. The model’s priorities don’t.',
      pass:'Both zones cleared the target. Your dispatch audit is ready for handover.'},
  },
]

export function sandboxAct(source:Act,seed=source.seed,cards=source.cards):Act {
  return {
    number:'LAB',time:'04:00',weather:cards.includes('monsoon_cloudburst')?1:0,duration:35,beacons:2,slots:2,title:'Sandbox',seed,cards,
    intro:'Inspect a custom dispatch. Experiment with any combination of hazards. Campaign progress stays separate.',
    radio:[
      {on:'ambulance-dispatched',speaker:'Kiran',text:'Dispatch test in progress. Units are moving to their first calls.'},
      {on:'incident-timed-out',speaker:'Kiran',text:'Response window closed. Check the open calls.'},
    ],
    meera:{...source.meera,intro:'Choose any seed and combine hazards. Some scenarios have calls in only one zone.',
      witness:'Compare the priority lens with the SOS markers. Can you see which calls might get skipped?',
      pass:'Both zones passed. Change the seed or combine more hazards to test your policy again.',
      fail:'Check both zones. A run needs incidents on both sides to qualify.'},
  }
}

export const stormSeconds=75

export const validationWave:Act={
  ...sandboxAct(waves[2],2029,['monsoon_cloudburst','unmapped_alleyway']),
  title:'Final Override',time:'05:55',number:'IV'
}
