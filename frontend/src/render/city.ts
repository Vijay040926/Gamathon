import {landmarks} from './bengaluru.ts'
import type { City } from '../types/api'
import type { Trajectory } from '../engine/replay'
import { type Camera, depth, projectX as X, projectY as Y, skew, slope, worldHeight, worldWidth } from './projection.ts'

export type Brush = CanvasRenderingContext2D
export function hash(x:number,y:number) {
  let n = Math.imul(x+17,374761393) + Math.imul(y+91,668265263)
  n = Math.imul(n^(n>>>13),1274126177)
  return ((n^(n>>>16))>>>0)/4294967296
}

function building(c:Brush,x:number,y:number,w:number,d:number,h:number,tech:boolean,dark:boolean) {
  const right=x+w, front=y+d
  const seed=hash(x*100,y*100)
  c.save()
  c.translate(X(right,y),Y(right,y,h))
  c.transform(-skew,depth,0,1,0,0)
  c.fillStyle=tech?'#0a1a32':'#211924'
  c.fillRect(0,0,d,h)
  c.fillStyle=dark?'#080e1a':tech?'#5998bb':'#b47042'
  for(let j=.54;j<h-.28;j+=.86) for(let i=.21;i<d-.34;i+=.68)
    if(hash(i*100+x,j*100+y)>.68) c.fillRect(i,j,.32,.22)
  c.restore()
  c.save()
  c.translate(X(x,front),Y(x,front,h))
  c.transform(1,slope,0,1,0,0)
  c.fillStyle=tech?'#102c45':'#39252a'
  c.fillRect(0,0,w,h)
  for(let j=.44;j<h-.32;j+=.86) {
    if(tech) {
      c.fillStyle='#081c32'
      c.fillRect(0,j,w,.4)
    }
    for(let i=.22;i<w-.42;i+=.72) {
      const light=hash(i*100+y,j*100+x)
      if(light<.47) continue
      c.fillStyle=dark?'#080e1a':tech?(light>.8?'#9bedff':'#2885c3'):(light>.83?'#ffd692':'#ba6d37')
      c.fillRect(i,j,.44,tech?.26:.35)
    }
  }
  if(tech && !dark) {
    c.fillStyle='#51daff'
    c.fillRect(.07,0,.11,h)
    c.fillRect(w-.17,0,.12,h)
  }
  c.restore()
  c.save()
  c.translate(X(x,y),Y(x,y,h))
  c.transform(1,slope,-skew,depth,0,0)
  c.fillStyle=tech?(seed>.5?'#315e82':'#234560'):(seed>.6?'#805044':'#52353a')
  c.fillRect(0,0,w,d)
  c.strokeStyle=tech?'#669aba':'#976654'
  c.lineWidth=.08
  c.strokeRect(0,0,w,d)
  if(w>1.6) {
    c.fillStyle=tech?'#18334a':'#392832'
    c.fillRect(.35,.32,w*.35,d*.31)
    if(tech && h>7&&!dark) {
      c.fillStyle='#ff5863'
      c.fillRect(.18,.18,.28,.28)
      c.fillStyle='#70deff'
      c.fillRect(0,d-.11,w,.11)
    }
  }
  c.restore()
}

// Build each parcel in local height slices. The picking plane stays at z=0.
type Lot={x:number;y:number;w:number;d:number;h:number;tech:boolean;order:number;clinic:boolean;dark:boolean;variant:number}
type Box={x:number;y:number;w:number;d:number;z:number;top:number}

// Inverse-project the pointer ray through each height interval. Return the
// closest visible block's footprint, so its roof cannot select a road behind it.
export function pickParcel(cam:Camera,sx:number,sy:number,boxes:Box[]){
  const ground=cam.inverse(sx,sy)
  const dy=1/(depth+slope*skew),dx=skew*dy
  let highest=-1
  for(const box of boxes){
    const exit=Math.min(box.top,(box.x+box.w-ground.x)/dx,(box.y+box.d-ground.y)/dy)
    if(exit>highest&&exit>=Math.max(box.z,(box.x-ground.x)/dx,(box.y-ground.y)/dy))highest=exit
  }
  return highest<0?ground:cam.inverse(sx,sy,highest)
}

function parcel(c:Brush,lot:Lot,boxes:Box[]){
  const {x,y,w,d,h,tech,variant,dark}=lot
  function tier(z:number,dx:number,dy:number,width:number,length:number,height:number){
    c.save()
    boxes.push({x:x+dx,y:y+dy,w:width,d:length,z,top:z+height})
    c.translate(0,-z)
    building(c,x+dx,y+dy,width,length,height,tech,dark)
    c.restore()
  }
  if(lot.clinic){
    tier(0,0,0,w,d,3)
    tier(3,.4,.3,w-.8,d-1,1.8)
    c.save()
    c.translate(X(x+w/2,y+d),Y(x+w/2,y+d,3.8))
    c.fillStyle='#06393e'
    c.fillRect(-1.6,-1.6,3.2,3.2)
    // The emergency sign is battery powered even during an outage.
    c.shadowColor='#23ffbf';c.shadowBlur=17;c.fillStyle='#bbfff0'
    c.fillRect(-.4,-1.28,.8,2.56);c.fillRect(-1.28,-.4,2.56,.8)
    c.restore()
    return
  }
  if(tech){
    // Curtain wall, recessed crown, twin glass shafts on a shared podium.
    const twin=variant===2&&w>3
    const base=twin?2:variant===1?h-2:h
    tier(0,0,0,w,d,base)
    if(twin){
      tier(base,0,.2,w*.45,d-.4,h-base)
      tier(base,w*.55,.2,w*.45,d-.4,h-base-1)
    }else if(base<h)tier(base,w*.12,d*.12,w*.76,d*.76,h-base)
    tier(h,.22,.35,Math.min(.95,w*.35),.85,.55)
    if(w>2&&!twin)tier(h,w-.95,.55,.55,.55,1)
    if(!dark){
      c.fillStyle='#8ffaff'
      c.fillRect(X(x+.45,y+.6)-.14,Y(x+.45,y+.6,h+.85),.28,.28)
    }
  }else{
    // Side stair, inset terrace, or a street shop with a striped canopy.
    tier(0,0,0,w,d,h)
    if(w<1.5)return
    const left=variant===0?.06:variant===1?.18:.4
    tier(h,w*left,.05,w*(variant===1?.66:.54),d*.78,variant===0?1.15:.76)
    if(variant===2){
      c.save()
      c.translate(X(x,y+d),Y(x,y+d,.92))
      c.transform(1,slope,-skew,depth,0,0)
      for(let i=0;i<6;i++){
        c.fillStyle=i%2?'#f7be87':'#b34c4a'
        c.fillRect(i*w/6,0,w/6,.56)
      }
      c.restore()
    }
  }
}

export const clinic={x:98,y:65.8}
// Keep water beneath the skyline. Unit sprites remain readable above tall towers.
export const parcelHeight=(tech:boolean,v:number)=>tech?4+Math.floor(8*v*v):1+Math.floor(v*3)*.45
export function bakeCity(city:City,data:Trajectory,roads:boolean,heat:boolean,darkWard=false) {
  const density=13
  function plane() {
    const canvas=document.createElement('canvas')
    canvas.width=Math.ceil(worldWidth*density)
    canvas.height=Math.ceil(worldHeight*density)
    const ctx=canvas.getContext('2d')!
    ctx.scale(density,density)
    return ctx
  }
  const c=plane(), skyline=plane()
  const mask=city.road_mask, split=city.zones[1].columns[0]
  c.save()
  c.transform(1,slope,-skew,depth,X(0,0),Y(0,0))
  c.fillStyle='#0e2030'
  c.fillRect(0,0,128,128)
  c.fillStyle='#221e29'
  c.fillRect(split,0,128-split,128)
  const lots:Lot[]=[]
  for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
    const tech=x<split
    if(mask[y][x]) {
      if(!roads) continue
      c.fillStyle=tech?'#172b3c':'#201e29'
      c.fillRect(x,y,1.04,1.04)
      c.fillStyle=tech?'#3e6074':'#50404a'
      if(!mask[y-1]?.[x]) c.fillRect(x,y,1,.1)
      if(!mask[y][x-1]) c.fillRect(x,y,.1,1)
      if(tech){
        // Parallel markings on the four-cell boulevards.
        c.fillStyle='#ffa557'
        if(y%24===1)c.fillRect(x,y+.94,1,.12)
        if(x%24===1)c.fillRect(x+.94,y,.12,1)
        c.fillStyle='#addefc'
        if(y%24===0&&x%3)c.fillRect(x,y+.9,.9,.1)
        if(x%24===0&&y%3)c.fillRect(x+.9,y,.1,.9)
      }
      c.fillStyle=tech?'#88b5c480':'#ce9a7350'
      if(x%2===0 && mask[y][x+1] && (!tech || y%24===2)) c.fillRect(x,y+.48,.82,.09)
      if(y%2===0 && mask[y+1]?.[x] && (!tech || x%24===2)) c.fillRect(x+.48,y,.09,.82)
      continue
    }
    if(x>=53&&x<64&&y>=76&&y<95)continue
    // Survey-grid parcels, clipped to the road mask and sector edges.
    if(!tech && x%5!==1 && x!==split) continue
    if(tech ? (x%24-4)%5!==0 || (y%24-4)%5!==0 : y%3!==1) continue
    const lot=tech?5:4
    let w=1,d=1
    while(w<lot && x+w<(tech?split:city.width) && mask[y][x+w]===0) w++
    while(d<(tech?5:2) && mask[y+d]?.[x]===0) d++
    const v=hash(x,y)
    const clinic=x===96&&y===61
    if(x===96&&y===64)continue
    if(clinic)d=5
    if(v<.09&&!clinic)continue
    const dark=(!tech&&darkWard)||data.observed_mask?.[y>>2]?.[x>>2]===0
    const variant=Math.floor(hash(y+90,x)*3)
    const gap=tech?.55:.18
    lots.push({x:x+gap,y:y+gap,w:w-gap*2,d:d-gap*2,h:parcelHeight(tech,v),clinic,dark,variant,
      tech,order:Y(x+w,y+d)})
  }
  if(roads)landmarks(c)
  if(heat) {
    for(let y=0;y<32;y++) for(let x=0;x<32;x++) {
      c.fillStyle='rgba(232,45,76,'+Math.max(0,data.true_risk_grid[y][x]/255-.54)*.52+')'
      c.fillRect(x*4,y*4,4,4)
    }
  }
  c.fillStyle='#ffb44e'
  for(const [x,y] of data.blocked_roads) c.fillRect(x,y,.93,.93)
  c.fillStyle='#99daee88'
  for(let y=0;y<128;y+=3) c.fillRect(split-.09,y,.18,1.7)
  c.restore()
  const lamps:number[]=[]
  if(roads) for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
    if(data.observed_mask?.[y>>2]?.[x>>2]===0||!mask[y][x] || hash(x+45,y)<.91 || (mask[y-1]?.[x] && mask[y][x-1])) continue
    if(x<split)lamps.push(y*128+x)
    const u=X(x+.4,y+.4), v=Y(x+.4,y+.4)
    const light=c.createRadialGradient(u,v,0,u,v,2.6)
    light.addColorStop(0,x<split?'#69daffaa':'#ffb051af')
    light.addColorStop(1,'#00000000')
    c.fillStyle=light
    c.fillRect(u-2.6,v-2.6,5.2,5.2)
    c.fillStyle=x<split?'#dffaff':'#ffda96'
    c.fillRect(u-.13,v-.13,.26,.26)
  }
  lots.sort((a,b)=>a.order-b.order)
  const boxes:Box[]=[]
  for(const lot of lots) parcel(skyline,lot,boxes)
  return {boxes,lamps,ground:c.canvas,buildings:skyline.canvas}
}
