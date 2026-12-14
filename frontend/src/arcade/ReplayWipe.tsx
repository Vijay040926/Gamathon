import {useEffect,useRef,useState} from 'react'
import Board from './Board'
import type {Recording} from './recording'
import type {Session} from './session'

export function ReplayWipe({clock,game,tick}:{clock:Recording;game:Session;tick:number}){
  const root=useRef<HTMLDivElement>(null),screen=useRef<HTMLCanvasElement>(null)
  const [split,set]=useState(50)
  const pos=useRef(50)
  useEffect(()=>{
    const out=screen.current!,c=out.getContext('2d')!
    const layers=root.current!.querySelectorAll('canvas')
    let frame=0
    function draw(){
      const w=layers[0].width,h=layers[0].height
      if(w&&h){
        if(out.width!==w||out.height!==h){out.width=w;out.height=h}
        const x=w*pos.current/100
        c.clearRect(0,0,w,h)
        for(let side=0;side<2;side++){
          c.save();c.beginPath();c.rect(side?x:0,0,side?w-x:x,h);c.clip()
          for(let j=0;j<4;j++)c.drawImage(layers[4*side+j],0,0,w,h)
          c.restore()
        }
      }
      frame=requestAnimationFrame(draw)
    }
    frame=requestAnimationFrame(draw)
    return ()=>cancelAnimationFrame(frame)
  },[])
  return <div style={{position:'relative',height:'46vh',overflow:'hidden',background:'#081528'}}>
    <div ref={root} style={{position:'absolute',inset:0,visibility:'hidden'}}>
      {clock.sides.map((v,i)=><div key={i} className="cityBoard" style={{position:'absolute',inset:0,width:'100%',height:'100%'}}><Board audit={game.initial} view={v}/></div>)}
    </div>
    <canvas ref={screen} style={{width:'100%',height:'100%'}}/>
    {clock.sides.map((v,i)=><div key={i} style={{position:'absolute',top:i?44:8,[i?'right':'left']:8,padding:6,background:'#061421ee',color:'white',borderRadius:12,fontSize:12,pointerEvents:'none'}}>
      <b>{i?'You + override':'SUTRA-9 alone'}</b>
      {(['ward14','tech'] as const).map(zone=>{
        let total=0,saved=0
        for(const e of v.tape??[]){
          if(e.tick>=tick)break
          if((e.event==='saved'||e.event==='lost')&&game.sim.schedule[e.id]?.zone===zone){total++;if(e.event==='saved')saved++}
        }
        for(const p of v.sim.active)if(p.countsTowardScore&&p.zone===zone)total++
        return <span key={zone}> / {zone==='tech'?'Tech':'Ward 14'} {total?Math.round(100*saved/total)+'%':'-'}</span>
      })}
    </div>)}
    <div style={{position:'absolute',left:split+'%',top:0,bottom:0,width:2,background:'white',pointerEvents:'none'}}/>
    <input aria-label="Compare dispatches" type="range" className="wipeGrip" min={0} max={100} value={split} onChange={e=>{pos.current=+e.target.value;set(pos.current)}}/>
  </div>
}
