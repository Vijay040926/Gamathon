import {FEATURES,HZ} from './config'
import {mulberry32,type Sim} from './sim'
import {x,y} from './roads'
import {obscured} from './streets'
import {projectX as X,projectY as Y,type Camera} from '../render/projection'
import type {Brush,bakeCity} from '../render/city'

export function lighting(s:Sim,city:ReturnType<typeof bakeCity>){
  let last=-1
  let random=mulberry32(s.seed+':fx')
  const panes=(city.boxes??[]).filter(b=>b.x>=64).map(b=>({...b,on:false}))
  const tiles:{image:HTMLCanvasElement;a:number;b:number;start:number}[]=[]
  const candles:{cell:number;phase:number}[]=[]
  let cursor=0
  function light(a:number,b:number,start:number,initial=false){
    const size=initial?180:20,u=initial?0:X(a,b)-10,v=initial?0:Y(a,b)-10
    const image=document.createElement('canvas')
    image.width=image.height=size*6
    const brush=image.getContext('2d')!
    brush.scale(6,6);brush.translate(-u,-v)
    for(const box of panes){
      if(box.on||(initial?random()>.055:Math.hypot(box.x-a,box.y-b)>5))continue
      box.on=true
      for(let i=.25;i<box.w-.35;i+=.72){
        const px=X(box.x+i,box.y+box.d),py=Y(box.x+i,box.y+box.d,box.top)+.44
        brush.fillStyle='#ff902e38';brush.fillRect(px-.24,py-.2,.95,.8)
        brush.fillStyle='#ffdc91';brush.fillRect(px,py,.42,.34)
      }
    }
    tiles.push({image,a:u,b:v,start})
  }
  if(FEATURES.windowRelight)light(0,0,-Infinity,true)
  return (c:Brush,cam:Camera,events:Sim['timeline'],reduced:boolean)=>{
    if(!FEATURES.windowRelight)return
    if(last>s.tick){
      random=mulberry32(s.seed+':fx');cursor=0;tiles.length=candles.length=0
      for(const p of panes)p.on=false
      light(0,0,-Infinity,true)
    }
    last=s.tick
    while(cursor<events.length&&events[cursor].tick<s.tick){
      const event=events[cursor++],p=s.schedule[event.id]
      if(p?.zone!=='ward14')continue
      if(event.event==='saved')light(x(p.cell),y(p.cell),event.tick)
      if(event.event==='lost')candles.push({cell:p.cell,phase:random()*6})
    }
    c.save();c.translate(cam.left,cam.top);c.scale(cam.scale,cam.scale)
    for(const tile of tiles){
      c.globalAlpha=reduced?1:Math.min(1,(s.tick-tile.start)/(1.5*HZ))
      c.drawImage(tile.image,tile.a,tile.b,tile.image.width/6,tile.image.height/6)
    }
    for(const p of candles){
      if(obscured(s,x(p.cell),y(p.cell))&&s.tick<s.limit)continue
      const a=X(x(p.cell)+.5,y(p.cell)+.5),b=Y(x(p.cell)+.5,y(p.cell)+.5)
      c.globalAlpha=reduced?.65:.65+.06*Math.sin(s.tick*.4+p.phase)
      c.fillStyle='#ffa64b44';c.beginPath();c.arc(a,b,1.3,0,Math.PI*2);c.fill()
      c.fillStyle='#ffd480';c.fillRect(a-.16,b-.6,.32,.72)
    }
    c.restore()
  }
}
