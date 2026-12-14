import {FEATURES,HZ} from './config'
import {View} from './view'
import type {Frame} from './sim.ts'
import type {Session} from './session'

export class Recording{
  sides:View[]
  start=-1
  tick=0
  setSpeed(speed:number){this.speed=speed}
  setFlight(start:number){this.fly=start}
  speed=1
  fly=-1
  paused=false
  seek(t:number){
    this.tick=t;this.paused=true;this.finished=false;this.ending=-1
    for(const v of this.sides)v.ending=-1
  }
  last=-1
  duration:number
  ending=-1
  finished=false
  constructor(game:Session,frames:Frame[],timeline:Session['sim']['timeline']){
    const s=game.sim
    this.duration=s.tick
    this.sides=[frames,game.frames].map((tape,i)=>{
      // A separate presentation object per tape. No dispatch simulation during playback.
      const roads=Object.assign(Object.create(Object.getPrototypeOf(s.roads)),s.roads)
      const v=new View({...s,roads,tick:0,done:false,active:[],timeline:[]},game.intensity)
      v.setQuality(game.quality<0?game.tier:game.quality)
      v.tape=i?game.sim.timeline:timeline
      v.renderOnly=true;v.baseline=i===0
      v.frame=now=>{
        if(this.start<0)this.start=now
        if(!this.paused&&now!==this.last){
          this.tick=Math.min(this.duration,this.tick+(now-this.start)*this.speed*HZ/1000)
          if(this.tick>=this.duration){
            if(this.ending<0)this.ending=now
            this.finished=!FEATURES.windowRelight||now-this.ending>=3000
          }
        }
        this.start=this.last=now
        v.weatherTime=this.tick/HZ
        v.flight=this.fly<0?-1:Math.min(1,(now-this.fly)/4000)
        const f=tape[Math.min(tape.length-1,Math.floor(this.tick))]
        v.sim.patches=f.patches;v.sim.lens=f.lens;v.sim.grid=f.grid
        v.sim.ping=f.ping;v.sim.pingUntil=f.pingUntil;v.sim.beds=f.beds;v.sim.roads.tree=f.tree;v.sim.roads.wire=f.wire;v.sim.roads.helper=f.helper;v.sim.roads.wet=f.wet;v.sim.tick=f.tick;v.sim.units=f.units;v.sim.active=f.active
        v.sim.roads.closed=f.closed;v.sim.offline=f.offline
      }
      return v
    })
  }
  toggle(){if(this.tick>=this.duration)this.seek(0);this.paused=!this.paused}
}
