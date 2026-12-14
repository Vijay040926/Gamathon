import type { Ambulance, Fallback, Point, Simulation } from '../types/api'

export type Trajectory = Simulation | Fallback
export type ReplayEvent = {
  type: 'ambulance-dispatched' | 'ambulance-arrived' | 'incident-served' | 'incident-timed-out'
  tick: number
  point: Point
  ambulanceId?: number
}
type Listener = (event: ReplayEvent) => void

// Expand service intervals once. Each waypoint after path[0] costs one tick.
export function track(route: Ambulance, service: number, budget: number) {
  const steps = new Uint32Array(budget + 1)
  let step = 0, stop = 0
  for (let tick = 1; tick <= route.ticks; tick++) {
    const next = route.stops[stop]
    if (next && tick > next.completed_tick - service) {
      if (tick === next.completed_tick) stop++
    } else step++
    steps[tick] = step
  }
  steps.fill(step, route.ticks + 1)
  return { route, steps }
}

export class ReplayEngine {
  readonly tracks: ReturnType<typeof track>[]
  readonly events: ReplayEvent[] = []
  readonly servedAt = new Map<number,number>()
  readonly duration: number
  readonly tickRate: number
  private listeners: Listener[] = []
  private cursor = 0
  private time = 0
  private rate = 1
  private running = false

  constructor(data: Trajectory, tickRate = 25) {
    if (!(tickRate > 0 && Number.isFinite(tickRate))) throw Error('Invalid tick rate')
    this.tickRate = tickRate
    this.duration = data.budget_ticks
    this.tracks = data.ambulances.map(a => track(a,data.service_ticks,this.duration))
    for (const a of data.ambulances) {
      let start = 0
      for (const stop of a.stops) {
        const point = stop.point
        const arrival = stop.completed_tick - data.service_ticks
        this.events.push(
          {type:'ambulance-dispatched', tick:start, point, ambulanceId:a.id},
          {type:'ambulance-arrived', tick:arrival, point, ambulanceId:a.id},
          {type:'incident-served', tick:stop.completed_tick, point, ambulanceId:a.id},
        )
        this.servedAt.set(point[1]*128 + point[0],stop.completed_tick)
        start = stop.completed_tick
      }
    }
    for (const point of data.missed)
      this.events.push({type:'incident-timed-out', tick:this.duration, point})
    this.events.sort((a,b) => a.tick-b.tick)
  }

  // Live re-plan simulates from tick zero, resumes here and blends visible units for one second.
  replacePlan(next:ReplayEngine){
    if(next.duration!==this.duration)throw Error('Storm clock mismatch')
    this.tracks.splice(0,this.tracks.length,...next.tracks)
    this.events.splice(0,this.events.length,...next.events)
    this.servedAt.clear()
    next.servedAt.forEach((value,key)=>this.servedAt.set(key,value))
    this.seek(this.time)
  }

  get currentTick() { return this.time }
  get playing() { return this.running }
  get speed() { return this.rate }
  setSpeed(value: number) {
    if (!Number.isFinite(value) || value <= 0) throw Error('Invalid speed')
    this.rate = value
  }
  subscribe(listener: Listener) {
    this.listeners.push(listener)
    return () => { this.listeners = this.listeners.filter(fn => fn !== listener) }
  }
  private emitDue() {
    while (this.cursor < this.events.length && this.events[this.cursor].tick <= this.time) {
      const event = this.events[this.cursor++]
      for (let i=0; i<this.listeners.length; i++) this.listeners[i](event)
    }
  }
  play() {
    if (this.time >= this.duration) this.seek(0)
    this.running = true
    this.emitDue()
  }
  pause() { this.running = false }
  // Scrubbing is silent. Rewinding re-arms future events including tick-zero dispatch.
  seek(tick: number) {
    if (!Number.isFinite(tick)) return
    this.time = Math.max(0, Math.min(this.duration,tick))
    this.cursor = 0
    if (this.time) while (this.cursor < this.events.length && this.events[this.cursor].tick <= this.time) this.cursor++
    if (this.time === this.duration) this.pause()
  }
  advance(elapsedMs: number) {
    if (!this.running || elapsedMs <= 0 || !Number.isFinite(elapsedMs)) return
    this.time = Math.min(this.duration, this.time + elapsedMs*this.tickRate*this.rate/1000)
    if (this.time === this.duration) this.pause()
    this.emitDue()
  }
}

// Both canvases receive the same browser RAF timestamp. Only the first advances
// the authoritative replay. The other reads the same fractional tick.
export class SharedClock {
  private previous = -1
  readonly engine:ReplayEngine
  constructor(engine:ReplayEngine){ this.engine=engine }
  frame(now:number) {
    if(now!==this.previous) {
      if(this.previous>=0) this.engine.advance(now-this.previous)
      this.previous=now
    }
    return this.engine.currentTick
  }
  seek(tick:number) {
    this.engine.pause()
    this.engine.seek(tick)
    this.previous=-1
  }
  toggle() {
    this.previous=-1
    if(this.engine.playing) this.engine.pause()
    else this.engine.play()
  }
}

export function counts(data:Trajectory){
  const served=new Uint16Array(data.budget_ticks+1)
  for(const a of data.ambulances) for(const stop of a.stops) served[stop.completed_tick]++
  for(let i=1;i<served.length;i++) served[i]+=served[i-1]
  return served
}
