import type {Pose} from '../render/vehicleMotion'
import {projectX,projectY,type Camera} from '../render/projection'
import type {Sim} from '../arcade/sim'
export type FX={time:number;dt:number;intensity:number;reduced:boolean;positions:Float64Array;headings:Float64Array;cars:(Pose & {kind:number;show:boolean;edge:number})[]}
export interface WorldRenderer {
  render(snapshot:Readonly<Sim>,camera:Camera,fxState:FX):number
  screenToGrid(x:number,y:number):{x:number;y:number}
  gridToScreen(x:number,y:number,z?:number):{x:number;y:number}
  resize():void
  dispose():void
}
export class ClassicWorld implements WorldRenderer {
  private projected={x:0,y:0}
  private cam:Camera
  render:WorldRenderer['render']
  constructor(cam:Camera,paint:WorldRenderer['render']){this.cam=cam;this.render=paint}
  screenToGrid(x:number,y:number){return this.cam.inverse(x,y)}
  gridToScreen(x:number,y:number,z=0){this.projected.x=this.cam.left+projectX(x,y)*this.cam.scale
    this.projected.y=this.cam.top+projectY(x,y,z)*this.cam.scale
    return this.projected}
  resize(){}
  dispose(){}
}
export const graphicsKey='ghostward.graphics.v2'
export function preference(storage?:Pick<Storage,'getItem'>){
  try{return (storage??localStorage).getItem(graphicsKey)!=='Classic'}
  catch{return true}
}
export function needsClassic(lost:boolean,scale:Scale,elapsed:number,tier:number,paused:boolean){
  return lost||(!paused&&scale.sample(elapsed,tier))
}
export class Scale {
  value=1
  ms=0
  frames=0
  slow=0
  sample(dt:number,tier:number){
    this.ms+=dt; this.frames++
    if(this.ms<500)return false
    const fps=1000*this.frames/this.ms
    if(tier===0&&fps<40)this.slow+=this.ms
    else this.slow=0
    if(fps<50)this.value=Math.max(.7,this.value-.1)
    else if(fps>58)this.value=Math.min(1,this.value+.05)
    this.ms=this.frames=0
    return this.slow>=3000
  }
}
