import {audio} from '../audio/engine'
import {Field} from '../render/field'
import {Camera} from '../render/projection'
import type {Point,Scenario} from '../types/api'
import {local,run,type Audit} from './api'
import type {Chip} from './chips'
import {derivePolicy} from './policy'
import {radioFeed} from './radio'
import {initial,type Pins} from './state'
import {stormSeconds,type Act} from './waves'
import type {Entry} from './Signed'

export function payload(wave:Act,pins:Pins=[],chips:Chip[]=[],device:string|null=null,loggedCount=0):Scenario{
  return {seed:wave.seed,cards:wave.cards,policy:derivePolicy(pins.filter(Boolean).length,chips,loggedCount,wave.number),device,precision:'FP32'}
}
type Line={speaker:string;text:string}
import {first,seen} from './save'
export class Storm{
  wave:Act
  original:Audit
  audit:Audit
  field:Field
  camera=new Camera()
  pins:Pins=[null,null]
  slots:(Chip|null)[]
  loggedCalls=new Set<number>()
  evidence:number[]=[]
  pulse=0
  elapsed=0
  lost=0
  paused=false
  locking=false
  pending=false
  offline=false
  tutorial=false
  queue:Line[]=[]
  until=0
  nextAlert=13
  surge=false
  controller?:AbortController
  timer=0
  endTimer=0
  notify=()=>{}
  finish=()=>{}
  constructor(wave:Act,original:Audit){
    this.wave=wave
    this.original=this.audit=original
    this.offline=!original.health
    this.field=new Field(original.pair.baseline,stormSeconds)
    this.slots=Array(wave.slots).fill(null)
    this.tutorial=wave.number==='I'&&first()
  }
  get chips(){return this.slots.filter((id):id is Chip=>id!==null)}
  get saved(){
    if(this.locking&&!this.pending)return this.field.data.incidents.length-this.field.data.missed.length
    let count=0
    for(const end of this.field.engine.servedAt.values())if(end<=this.field.engine.currentTick)count++
    return count
  }
  get intensity(){return this.wave.weather*(.46+.54*this.elapsed/stormSeconds)}
  get tip(){
    if(!this.tutorial)return ''
    return this.loggedCalls.size===0?"SUTRA-9 can't see this ward. Tap a glowing ring.":
      this.loggedCalls.size===1?'Now it knows. Watch the ambulance turn.':'Push both bars past the line.'
  }
  start(notify:()=>void,finish:()=>void){
    this.notify=notify;this.finish=finish
    const engine=this.field.engine
    const radio=radioFeed(this.wave.radio,line=>this.say(line.text,line.speaker))
    const unsubscribe=engine.subscribe(event=>{
      radio(event)
      if(event.type==='incident-served'){
        audio.success()
        if(!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)this.field.stopUntil=performance.now()+70
      }
    })
    if(this.tutorial)seen()
    engine.play()
    return ()=>{
      unsubscribe();engine.pause();this.controller?.abort()
      clearTimeout(this.timer);clearTimeout(this.endTimer)
      audio.weather(0);audio.quietFleet()
      this.notify=()=>{};this.finish=()=>{}
    }
  }
  say(text:string,speaker='Meera'){
    if(this.queue.length<4&&!this.queue.some(m=>m.text===text))this.queue.push({speaker,text})
  }
  skip(){this.tutorial=false;this.notify()}
  pause(){
    if(this.locking)return
    this.paused=!this.paused
    this.hold(false)
    if(this.paused){this.field.engine.pause();audio.quietFleet();audio.weather(0)}
    else this.field.engine.play()
    this.notify()
  }
  hold(value:boolean){
    this.field.holding=value&&!this.paused&&!this.locking
    this.notify()
  }
  tick(){
    if(this.locking||this.paused)return
    const engine=this.field.engine,t=engine.currentTick/engine.tickRate
    this.elapsed=t
    if(this.loggedCalls.size>=3)this.tutorial=false
    audio.weather(this.intensity)
    if(this.wave.surge&&!this.surge&&engine.currentTick>=this.wave.surge){
      this.surge=true;this.say(this.wave.surgeLine!)
    }
    // No arrival timestamps in the API. Escalate radio attention, never alter call deadlines.
    if(t>=this.nextAlert){
      this.nextAlert=t+11-7*t/stormSeconds
      const call=this.field.focus(this.evidence)
      if(call)this.say(call.label+'. Still waiting in Ward 14.','Kiran')
    }
    if(!this.tutorial&&this.queue.length&&t>=this.until){
      if(this.until)this.queue.shift()
      this.until=this.queue.length?t+3:0
      if(this.queue.length)audio.crackle()
    }
    if(!this.queue.length)this.until=0
    if(engine.currentTick>=engine.duration)this.lock()
    this.notify()
  }
  log(id:number){
    if(this.loggedCalls.has(id)||!this.field.data.incidents[id]||this.field.data.incidents[id][0]<64||this.paused||this.locking)return
    this.loggedCalls.add(id);this.evidence.push(id)
    this.field.signal(id)
    audio.pin();this.plan()
  }
  beacon(index:number,p:Point|null){
    if(this.paused||this.locking)return
    if(index<0||index>=this.wave.beacons)return
    this.pins[index]=p
    this.field.drops[index]=this.elapsed
    audio.pin();this.plan()
  }
  chip(id:Chip,index?:number){
    if(!this.wave.slots||index!==undefined&&(index<0||index>=this.wave.slots))return
    const existing=this.slots.indexOf(id)
    const slot=index??(existing>=0?existing:this.slots.indexOf(null))
    if(slot<0){this.say('Drop onto an occupied slot to replace its chip.');return}
    if(existing>=0&&index!==undefined)return
    if(this.paused||this.locking)return
    this.slots[slot]=existing>=0?null:id
    audio.clunk();this.plan()
  }
  plan(){
    this.pending=true
    this.notify()
    this.controller?.abort()
    clearTimeout(this.timer)
    this.timer=window.setTimeout(()=>void this.resolve(false),150)
  }
  lock(){
    if(this.locking)return
    this.locking=true;this.field.holding=false
    this.field.engine.pause();audio.quietFleet();audio.clunk()
    clearTimeout(this.timer);this.controller?.abort()
    this.notify()
    if(this.pending)void this.resolve(true)
    else this.end()
  }
  async resolve(final:boolean){
    const controller=this.controller=new AbortController()
    const request=payload(this.wave,this.pins,this.chips,this.audit.requested.device,this.loggedCalls.size)
    const result=this.offline?await local(request):await run(request,this.audit,true,controller.signal).catch(()=>null)
    if(!result||controller.signal.aborted)return
    if(!result.health){
      if(!this.offline)this.say('Uplink lost. Switching to local simulation.')
      this.offline=true
    }else this.pulse++
    // Re-simulate from t=0, resume at the current tick and blend positions for one second.
    this.audit=result;this.pending=false
    this.field.replace(result.pair.patched)
    this.notify()
    if(final)this.end()
  }
  end(){
    this.lost=this.audit.pair.patched.missed.length

    this.notify()
    this.endTimer=window.setTimeout(()=>this.finish(),1100)
  }
  entry(attempts:number):Entry{
    return {wave:this.wave,state:{...initial,phase:'VERDICT',audit:this.audit,original:this.original,
      attempts,pins:this.pins,chips:this.chips,slots:this.slots.length,
      evidence:this.evidence,evidenceCount:this.evidence.length}}
  }
}
