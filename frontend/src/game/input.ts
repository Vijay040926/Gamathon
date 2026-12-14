import type { Camera } from '../render/projection'
import type { Pins } from './state'

// All pointer input is in CSS pixels. The renderer alone applies DPR.
export function target(camera:Camera,pins:Pins,slot:number,x:number,y:number) {
  const cell=camera.inverse(x,y)
  const gx=Math.floor(cell.x),gy=Math.floor(cell.y)
  const outside=x<0||x>=camera.width||y<0||y>=camera.height||gx<0||gy<0||gx>=128||gy>=128
  const valid=!outside&&gx>=64&&!pins.some((p,i)=>slot!==i&&p&&p[0]===gx&&p[1]===gy)
  return {gx,gy,valid,outside}
}

// A 270-degree sweep with a dead zone below the dial. Clamp at the
// mechanical stops instead of wrapping when atan2 crosses 180 degrees.
export function dialAngle(x:number,y:number,last:number,start:boolean) {
  if(Math.hypot(x,y)<8) return last
  const angle=Math.atan2(x,-y)*180/Math.PI
  if((start&&Math.abs(angle)>135)||(!start&&Math.abs(angle-last)>180)) return last
  return Math.max(-135,Math.min(135,angle))
}
export const trustAt=(angle:number)=>Math.round((angle+135)*100/270)
export const leverAt=(y:number,height:number)=>Math.max(0,Math.min(2,Math.round(2.5-3*y/height)))


export function intersection(roads:number[][],x:number,y:number){
  return x>=64&&!!roads[y]?.[x]&&
    [roads[y][x-1],roads[y][x+1],roads[y-1]?.[x],roads[y+1]?.[x]].filter(Boolean).length>=3
}
