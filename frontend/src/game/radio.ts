import type { ReplayEvent } from '../engine/replay'

export interface Script {
  on: ReplayEvent['type']|'override'
  zone?: 'ward'|'tech'
  speaker: 'Kiran'|'Citizen'|'VayuGrid'
  text: string
}

// Match once per line, even if a whole batch of timeouts arrives in one frame.
export function radioFeed(script:Script[], enqueue:(line:Script)=>void) {
  const sent = new Set<Script>()
  return (event:ReplayEvent)=>{
    const zone=event.point[0]>=64?'ward':'tech'
    for(const line of script) {
      if(sent.has(line)||line.on!==event.type||(line.zone&&zone!==line.zone)) continue
      sent.add(line)
      enqueue(line)
    }
  }
}
