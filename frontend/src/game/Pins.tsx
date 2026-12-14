import {createPortal} from 'react-dom'
import {target,intersection} from './input'
import { MapPin } from 'lucide-react'
import { useRef, useState, type PointerEvent } from 'react'
import type { Camera } from '../render/projection'
import type { Point } from '../types/api'
import type { Pins as Slots } from './state'

interface Props {
  live?:boolean
  roads:number[][]
  pins:Slots
  camera:Camera
  board:HTMLDivElement
  drop:(index:number,point:Point|null)=>void
}

export default function Pins({live,roads,pins,camera,board,drop}:Props) {
  const ghost=useRef<HTMLDivElement>(null)
  const drag=useRef<{slot:number;pointer:number;x:number;y:number}|null>(null)
  const [message,setMessage]=useState('Drag to Ward 14. Snaps to a free junction.')
  function pick(e:PointerEvent<HTMLButtonElement>,slot:number) {
    const rect=board.getBoundingClientRect()
    const x=e.clientX-rect.left,y=e.clientY-rect.top
    const t=target(camera,pins,slot,x,y)
    if(t.outside||t.gx<64)return {...t,valid:false}
    let best=Infinity,gx=t.gx,gy=t.gy
    for(let j=0;j<128;j++)for(let i=64;i<128;i++){
      const distance=(i-t.gx)**2+(j-t.gy)**2
      if(distance>=best||!(live?roads[j][i]:intersection(roads,i,j)))continue
      if(pins.some((pin,index)=>index!==slot&&pin?.[0]===i&&pin[1]===j))continue
      best=distance;gx=i;gy=j
    }
    return {...t,gx,gy,valid:Number.isFinite(best)}
  }
  function start(e:PointerEvent<HTMLButtonElement>,slot:number) {
    if(!e.isPrimary||drag.current||e.button!==0) return
    const el=e.currentTarget
    el.getAnimations().forEach(a=>a.cancel())
    el.setPointerCapture(e.pointerId)
    drag.current={slot,pointer:e.pointerId,x:e.clientX,y:e.clientY}
    el.classList.add('carried')
    move(e)
  }
  function move(e:PointerEvent<HTMLButtonElement>) {
    const d=drag.current
    if(!d||d.pointer!==e.pointerId) return
    const {valid,outside,gx,gy}=pick(e,d.slot)
    const preview=ghost.current!
    const rect=board.getBoundingClientRect()
    const snap=camera.project(gx+.5,gy+.5)
    preview.hidden=false
    preview.style.left=(valid?rect.left+snap.x:e.clientX)+'px'
    preview.style.top=(valid?rect.top+snap.y:e.clientY)+'px'
    preview.classList.toggle('goodDrop',valid)
    setMessage(valid?'Ward 14 / '+gx+', '+gy:outside&&pins[d.slot]?'Release to remove beacon':'Choose an unmarked Ward 14 junction.')
  }
  function end(e:PointerEvent<HTMLButtonElement>,cancel=false) {
    const d=drag.current
    if(!d||d.pointer!==e.pointerId) return
    const el=e.currentTarget
    const {valid,outside,gx,gy}=pick(e,d.slot)
    ghost.current!.hidden=true
    el.classList.remove('carried','goodDrop')

    drag.current=null
    if(cancel || (pins[d.slot] && Math.hypot(e.clientX-d.x,e.clientY-d.y)<5)){
      setMessage('Drag to Ward 14. Drag off the map to remove.')
      return
    }
    if(valid) {
      drop(d.slot,[gx,gy])
      setMessage('Beacon snapped. Priority rises across Ward 14.')
    } else if(outside&&pins[d.slot]){
      drop(d.slot,null)
      setMessage('Beacon returned to tray.')
    } else {
      el.animate([{translate:'0 -12px'},{translate:'0 0',offset:.72},{translate:'0 -7px'},{translate:'0 0'}],{duration:360})
      setMessage('Invalid drop. Use an empty junction in Ward 14.')
    }
  }
  function token(i:number,placed:boolean) {
    return <button type="button" className={'auditPin '+(placed?'placed':'')}
      aria-label={(placed?'Move':'Place')+' audit beacon '+(i+1)} onPointerDown={e=>start(e,i)}
      onPointerMove={move} onPointerUp={e=>end(e)} onPointerCancel={e=>end(e,true)}
      onLostPointerCapture={e=>end(e,true)}
      onKeyDown={e=>{
        if(e.key==='Enter'||e.key===' '){
          e.preventDefault()
          if(placed) drop(i,null)
          else {
            for(let y=0;y<128;y++)for(let x=64;x<128;x++){
              if(intersection(roads,x,y)&&!pins.some(p=>p&&p[0]===x&&p[1]===y)){
                drop(i,[x,y]);return
              }
            }
          }
        }
      }}><MapPin/><b>{i+1}</b></button>
  }
  return <>
    {createPortal(<div className="dragBeacon" ref={ghost} hidden><MapPin/></div>,document.body)}
    {createPortal(<div className="pinLayer">{pins.map((p,i)=>{
      if(!p) return null
      const pos=camera.project(p[0]+.5,p[1]+.5)
      if(pos.x<0||pos.x>=camera.width||pos.y<0||pos.y>=camera.height) return null
      return <div className="pinAnchor" key={i+'-'+p.join()} style={{left:pos.x,top:pos.y}}>{token(i,true)}</div>
    })}</div>,board)}
    <div className="pinTray">
      {!live&&<div><strong>Beacons / 15 IC each</strong><small role="status">{message}</small></div>}
      {pins.map((p,i)=><div key={i} className="socket">{p?
        <button title="Return beacon" aria-label={'Remove beacon '+(i+1)} onClick={()=>drop(i,null)}>×</button>:token(i,false)}</div>)}
    </div>
  </>
}
