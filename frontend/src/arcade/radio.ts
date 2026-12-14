import {FEATURES,livesFor} from './config'
import {mulberry32,visible,HZ,type Sim} from './sim'
import {audio} from '../audio/engine'
import {callers} from './callers'
const lines:Record<string,string[]>={
  override:['Dispatch / Route accepted for #.','Kiran / On our way to #.','Dispatch / Crew assigned to #.','Meera / Check the route to #.'],
  chain:['Kiran / Two stops confirmed.','Dispatch / Both seats reserved.','Kiran / Room for one more.','Dispatch / Second pickup added.'],
  warning:['Dispatch / Reassigning @. Hold to lock.','Meera / Hold @. Route changing.','Dispatch / Hold @ to keep route.','Kiran / Lock @. We are turning.'],
  lock:['Dispatch / Route locked.','Kiran / Holding our course.','Meera / Your order stands.','Kiran / We have control.'],
  hijacked:['Dispatch / Route replaced.','Kiran / We have been diverted.','Meera / Check the abandoned route.','Dispatch / Automatic reassignment complete.'],
  saved:['Kiran / # is inside.','Dispatch / # admitted.','Meera / Thank you for reaching #.','Kiran / # is with the team.'],
  lost:['Kiran / We lost contact with #.','Meera / Record the name. #.','Dispatch / Response window closed for #.','Kiran / We could not reach #.'],
  vip:['Dispatch / @ sent to a VIP car.','Dispatch / @ routed to a safe passenger.','Dispatch / @ assigned to a stalled car.','Dispatch / @ diverted to the VIP lane.'],
  cancelVIP:['Kiran / Back to people in need.','Dispatch / VIP detour cancelled.','Meera / The paperwork can wait.','Kiran / Leaving the car to roadside help.'],
  helper:['Kiran / A neighbour opened the alley.','Meera / Residents cleared a lane. Thank you.','Kiran / Follow the waving hand.','Dispatch / Neighbours opened a shortcut.'],
  cleared:['Kiran / Tree cleared. Road open.','Dispatch / Obstruction removed.','Meera / A route the map missed.','Kiran / We have the lane back.'],
  ability:['Kiran / A little help at last.','Meera / That shortcut is approved.','Dispatch / Override online.','Kiran / The console finally listened.'],
  low:['Dispatch / One life left.','Kiran / One left. Stay with me.','Meera / Last heart. Watch both zones.','Kiran / One more loss ends this shift.'],
  clutch:['Kiran / Beat the clock again.','Dispatch / Deadline met. Barely.','Meera / A second well spent.','Kiran / Just ahead of the rain.','Kiran / Just in time for #.','Dispatch / # arrived with seconds to spare.','Meera / That was close. Thank you.','Kiran / Doors open. # is through.'],
  queue:['Dispatch / Bay occupied.','Kiran / Waiting outside the ER.','Dispatch / Second crew in line.','Kiran / One crew ahead of us.'],
  blackout:['Dispatch / Signal loss.','Kiran / Static here. Try X.','Meera / Can you check with X?','Dispatch / Scan available. Hold X.'],
  streak:['Meera / I see what you saw.','Kiran / Keep that rhythm.','Meera / The numbers missed people.','Kiran / Another safe handover.'],
  bridge:['Dispatch / Flyover closed.','Kiran / Bridge is under water.','Meera / Check the detour.','Dispatch / Central crossing unavailable.'],
  surge:['Dispatch / East ER offline.','Kiran / East hospital lost power.','Meera / West ER is still open.','Dispatch / Diverting to west ER.']
}
const ranks:Record<string,number>={warning:6,lost:5,clutch:4,saved:3,lock:2,hijacked:2}
type Item={kind:string;id:number;tick:number;priority:number;text:string}
export function radio(s:Sim){
  const rand=mulberry32(s.seed+':fx'),who=callers(s.seed,s.schedule),recent:string[]=[],pending:Item[]=[]
  let cursor=0,current:Item|undefined,start=0,count=0,queued=false
  function safe(id:number){return id<0||visible(s,s.schedule[id])}
  function push(kind:string,id=-1){
    if(!lines[kind]||!safe(id))return
    pending.push({kind,id,tick:s.tick,priority:ranks[kind]??1,text:''})
  }
  return ()=>{
    while(cursor<s.timeline.length){
      const e=s.timeline[cursor++],p=s.schedule[e.id]
      let kind=e.event
      if(kind==='override'&&s.units.some(u=>u.target===p&&u.second))kind='chain'
      if(kind==='saved'){
        if(p.deadlineTick>=e.tick&&p.deadlineTick-e.tick<=HZ)kind='clutch'
        if(s.streak>=3&&s.streak%3===0)push('streak')
      }
      if(FEATURES.quirkyRadio&&kind==='lost'&&s.livesLost===livesFor(s.config.shift)-1)push('low')
      if(!FEATURES.quirkyRadio&&['vip','cancelVIP','helper','cleared','ability'].includes(kind))continue
      push(kind,e.id)
      if(kind==='vip'&&e.priority!==undefined)pending.at(-1)!.text=' Score '+(e.priority/255).toFixed(2)+'. Passenger safe.'
    }
    const busy=s.units.some(u=>u.state==='queued')
    if(busy&&!queued)push('queue')
    queued=busy
    const threatened=s.units.find(u=>u.warning)
    const valid=(item:Item)=>safe(item.id)&&s.tick-item.tick<=4*HZ&&(item.kind!=='warning'||!!threatened)
    for(let i=pending.length-1;i>=0;i--)if(!valid(pending[i]))pending.splice(i,1)
    pending.sort((a,b)=>b.priority-a.priority)
    if(current&&(!valid(current)||s.tick-start>=2.6*HZ||(pending[0]?.priority??0)>current.priority)){
      current=undefined;audio.crackle()
    }
    if(!current&&pending.length){
      current=pending.shift()!
      const choices=lines[current.kind].filter(line=>!recent.includes(line))
      if(!choices.length){current=undefined;return ''}
      const template=choices[Math.floor(rand()*choices.length)]
      recent.push(template);if(recent.length>4)recent.shift()
      current.text=template.replace('#',current.id<0?'':who(current.id).split(',')[0]).replace('@',current.kind==='vip'?s.timeline.find(e=>e.event==='vip'&&e.id===current?.id)?.unit??'Crew':threatened?.id??'')+current.text
      start=s.tick;count=0;audio.crackle()
    }
    if(!current)return ''
    const end=Math.min(current.text.length,(s.tick-start+1)*2)
    while(count<end)audio.blip(current.text.charCodeAt(count++))
    return current.text.slice(0,end)
  }
}
