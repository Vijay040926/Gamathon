import {MeshStandardMaterial} from 'three'
import {STORM} from '../arcade/config'
import type {WorldRenderer3D} from './WorldRenderer3D'

const center=STORM.bridgeCell%128,row=(STORM.bridgeCell>>7)+.5
export const metroHeight=5.5
export function roadHeight(x:number,z:number){
  return Math.abs(z-row)<.65?Math.min(2.4,Math.max(0,(13-Math.abs(x-center))*.4)):0
}

export function viaducts(world:WorldRenderer3D){
  const spans=world.batch(new MeshStandardMaterial({roughness:.36}),180)
  spans.castShadow=spans.receiveShadow=true
  const block=(x:number,h:number,z:number,w:number,y:number,d:number,color:number)=>
    world.place(spans,spans.count,x,h,z,w,y,d,color)
  for(let j=-13;j<13;j++){
    const x=center+j+.5,h=roadHeight(x,row)
    block(x,h-.16,row,1,.32,1.36,0x475770)
    if(j%2===0)block(x,h+.02,row,.48,.04,.08,0xffda8a)
    for(const side of [-1,1])block(x,h+.12,row+side*.66,1,.22,.09,0x94abc6)
    if(j%4===0)block(x,h/2,row,.48,h,.76,0x384557)
  }
  block(60.2,metroHeight-.25,64,1.56,.5,128,0x354159)
  for(const side of [-1,1])block(60.2+side*.56,metroHeight,64,.11,.15,128,0x6ea4b3)
  for(let z=4;z<128;z+=8){
    block(60.2,metroHeight/2,z,.54,metroHeight,.62,0x415167)
    block(60.2,metroHeight-.75,z,1.4,.56,.68,0x617189)
  }
}
