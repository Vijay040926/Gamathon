import {END_BANNER_MS,FINAL_SECONDS,FEATURES} from './config'
import {radio} from './radio'
import {View} from './view'
import {createSim,reveal,HZ,snapshot,type Frame,type Config,type Sim} from './sim.ts'
import type {Act} from '../game/waves'
import {run,type Audit} from '../game/api'
import {payload} from '../game/storm'
import {audio} from '../audio/engine'

export function percent(s:Sim,z:'ward14'|'tech'){
  const resolved=s.spawned[z]
  return resolved?100*s.saved[z]/resolved:null
}
export class Session extends View{
  transmission=""
  transmit:ReturnType<typeof radio>
  wave:Act
  initial:Audit
  audit:Audit
  frames:Frame[]=[]
  grids=new Map<number,Sim['grid']>()
  deploying=false
  deploy(){
    if(!this.deploying)return
    this.paused=this.deploying=false
    this.notify()
  }
  pulse=0
  online=navigator.onLine
  unavailable=false
  pending?:Audit
  timer=0
  controller?:AbortController
  messages:string[]=[]
  until=0
  captionTime=0
  frame=(now:number)=>{
    if(this.sim.config.tutorial&&Math.floor(now/2500)!==Math.floor(this.captionTime/2500)){
      this.captionTime=now;this.notify()
    }
  }
  finishTimer=0
  hasEnded=false
  finish=()=>{}
  constructor(wave:Act,config:Config,a:Audit){
    super(createSim(String(wave.seed),config,a.pair.baseline.priority_grid,a.city),wave.weather)
    this.transmit=radio(this.sim)
    this.frames.push(snapshot(this.sim))
    this.wave=wave;this.initial=this.audit=a
    if(!config.tutorial)this.say(config.shift===1?'Meera / Drag through both amber rings to share a ride.':'Meera / Drag a crew to an amber call.')
  }
  say(text:string){
    if(!this.messages.length)this.until=this.sim.tick+HZ*4
    this.messages.push(text)
  }
  hold(value:boolean){reveal(this.sim,value&&!this.paused);this.notify()}
  pause(){
    this.paused=!this.paused;this.hold(false)
    if(this.paused){audio.weather(0);audio.quietFleet()}
  }
  refresh(){
    if(!this.online||!this.audit.health)return
    this.pending=undefined;this.controller?.abort();clearTimeout(this.timer)
    const controller=this.controller=new AbortController()
    this.timer=window.setTimeout(async()=>{
      const a=await run(payload(this.wave,[],[],this.audit.requested.device),this.audit,true,controller.signal,'baseline').catch(()=>null)
      if(controller.signal.aborted)return
      if(!a?.health||!a.pair.baseline.priority_grid?.length){this.unavailable=true;this.notify();return}
      this.pending=a
    },150)
  }
  before=()=>{
    if(this.pending){
      this.unavailable=false;this.audit=this.pending;this.pending=undefined
      this.sim.grid=this.audit.pair.baseline.priority_grid;this.grids.set(this.sim.tick,this.sim.grid);this.pulse++;this.notify()
    }
  }
  after=()=>{
    const s=this.sim
    if(FEATURES.radioReactive&&!s.config.tutorial){
      const line=this.transmit()
      if(line!==this.transmission){this.transmission=line;this.notify()}
    }
    if(!s.config.endless&&!s.config.tutorial)this.frames.push(snapshot(s))
    if(this.messages.length&&s.tick>=this.until){this.messages.shift();this.until=s.tick+HZ*4}
    const event=s.timeline.at(-1)
    if(event?.tick===s.tick-1){
      for(let i=s.timeline.length-1;i>=0&&s.timeline[i].tick===s.tick-1;i--){
        const e=s.timeline[i]
        if(e.event==='collapse')this.say('Kiran / Underpass gone. Use the service lanes.')
        if(e.event==='warning'&&s.config.shift===6)this.say(s.countered?'Dispatch / Another diversion. Hold '+e.unit:'Meera / Lock '+e.unit+' before the next takeover.')
        if(e.event==='restored')this.say('Kiran / Hospital power restored.')
        if(e.event==='bridge'||e.event==='surge'){
          this.say(e.event==='bridge'?'Meera / Flyover closed. Water is rising.':'Kiran / Power cut. Divert to the lit hospital.')
          audio.sting();this.refresh()
        }
      }
    }
    if(!s.config.tutorial&&s.tick===HZ*12)this.say('Meera / Chain two single rings. Double rings need both slots.')
    if(!s.config.tutorial&&s.tick===HZ*(s.config.shift===1?9:6))this.say(s.config.shift===1?'Kiran / Chain both amber calls. Crews return automatically.':'Kiran / Patients count when they reach a hospital.')
    if(s.tick%(HZ*8)===0&&!s.done)this.refresh()
    const remaining=s.limit-s.tick
    if(!s.done&&!s.config.endless&&!s.config.tutorial&&remaining<=FINAL_SECONDS*HZ&&remaining%HZ===0)audio.countdown()
    if(s.done&&!this.hasEnded){this.hasEnded=true;audio.quietFleet();audio.weather(0);this.finishTimer=window.setTimeout(()=>this.finish(),END_BANNER_MS)}
  }
  connect(refresh:()=>void,finish:()=>void){
    this.notify=refresh;this.finish=finish
    const net=()=>{this.online=navigator.onLine;if(!this.online)this.unavailable=true;refresh()}
    const blur=()=>this.hold(false)
    window.addEventListener('online',net);window.addEventListener('offline',net);window.addEventListener('blur',blur)
    return ()=>{
      window.removeEventListener('online',net);window.removeEventListener('offline',net);window.removeEventListener('blur',blur)
      clearTimeout(this.finishTimer);clearTimeout(this.timer);this.controller?.abort();audio.weather(0);audio.quietFleet()
    }
  }
}
