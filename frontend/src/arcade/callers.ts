import {mulberry32,type Sim} from './sim'
const residents=`Lakshmi, 28, labour pains
Mohan, 64, trapped on ground floor
Ravi, 52, chest pain
Farah, 36, cut by broken glass
Isha, 19, stranded at bus stop
Manoj, 62, needs dialysis
Noor, 44, caught in lift
Prema, 70, stairs submerged
Anil, 33, difficulty breathing
Lina, 41, fractured wrist
Dev, 24, marooned on platform
Tara, 57, needs insulin
Pavan, 38, ankle injury
Nisha, 23, stranded in car
Salim, 48, shop exit flooded
Mary, 69, oxygen running low
Neha, 32, trapped in basement
Prakash, 55, fell on stairs
Asha, 45, severe dizziness
Vijay, 31, swept off bicycle
Joseph, 73, needs mobility support
Aditi, 21, separated from family
Arjun, 34, leg injury
Hema, 60, stranded upstairs
Leela, 46, waiting on terrace
Kabir, 18, shoulder injury
Anu, 27, contractions
Rahul, 51, generator fumes
Ritu, 39, water rising indoors
Vivek, 58, missed medication
Sara, 20, caught in underpass
Ashok, 66, needs walking aid
Vinay, 35, arm injury
Radha, 71, unable to stand
Rohan, 22, stranded in workshop
Kavya, 29, needs inhaler
Deepa, 43, debris blocks door
Amir, 56, disoriented
Suman, 61, wet dressing
Joan, 42, roof leak near wiring
Hari, 37, trapped in office
Gita, 65, low blood sugar
Bina, 54, knee injury
Ajay, 26, stranded on footbridge
Yusuf, 30, cold exposure
Priya, 49, severe headache
Sunil, 59, shelter ramp blocked
Maya, 40, needs transport to clinic
Ibrahim, 71, insulin running low
Jaya, 29, stranded by the library steps
Nitin, 42, lift stopped between floors
Alia, 33, needs a ride to dialysis
Reva, 54, waiting with a splinted wrist
David, 39, caught behind a jammed door
Sana, 46, guiding neighbours from a rooftop
Kunal, 22, injured at the bus shelter
Esha, 37, breathing trouble at the station
Surya, 67, mobility scooter stalled in water
Rani, 31, stranded after a nursing shift
Joel, 51, deep cut on his hand`.split('\n')

export const archetypes=residents.map((line,i)=>{
  const [name,age,situation]=line.split(', ')
  return {name,age:Number(age),situation,severity:i%3===0?'CRITICAL':'STANDARD',tag:i%7===0?'neighbour':undefined}
})
export function callers(seed:string,schedule:Sim['schedule']=[]){
  const random=mulberry32(seed+':fx'),list=archetypes.slice()
  for(let i=list.length-1;i>0;i--){
    const j=Math.floor(random()*(i+1))
    ;[list[i],list[j]]=[list[j],list[i]]
  }
  const assigned:string[]=[]
  return (id:number)=>{
    for(let i=assigned.length;i<=id;i++){
      const call=schedule[i]
      if(call&&!call.countsTowardScore){assigned.push('VIP car, passenger safe');continue}
      const j=list.findIndex(p=>p.severity===call?.severity)
      const [person]=list.splice(Math.max(0,j),1)
      assigned.push([person.name,person.age,person.situation].join(', '))
      if(!list.length)list.push(...archetypes)
    }
    return assigned[id]
  }
}
export function ledger(s:Sim,ai:Sim['timeline']){
  const who=callers(s.seed,s.schedule)
  return (['ward14','tech'] as const).map(zone=>{
    const rows=s.timeline.filter(e=>(e.event==='saved'||e.event==='lost')&&s.schedule[e.id]?.zone===zone)
      .map(e=>({id:e.id,person:who(e.id),event:e.event,tick:e.tick}))
    const lost=rows.filter(r=>r.event==='lost').map(r=>r.person.split(',')[0])
    const alone=ai.filter(e=>e.event==='lost'&&s.schedule[e.id]?.zone===zone).map(e=>who(e.id).split(',')[0])
    return {zone,rows,lost,alone,saved:rows.length-lost.length}
  })
}
