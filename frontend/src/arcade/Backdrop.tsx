import {useEffect,useRef} from 'react'
import {local} from '../game/api'
import {waves} from '../game/waves'
import {payload} from '../game/storm'
import {bakeCity} from '../render/city'
import {worldWidth,worldHeight} from '../render/projection'
let cache:Promise<ReturnType<typeof bakeCity>>|undefined
export function Backdrop(){
  const ref=useRef<HTMLCanvasElement>(null)
  useEffect(()=>{
    const canvas=ref.current!,ctx=canvas.getContext('2d')!
    let live=true
    const observer=new ResizeObserver(draw)
    const city=cache??=local(payload(waves[0])).then(a=>bakeCity(a.city,a.pair.baseline,true,false,true))
    function draw(){
      city.then(({ground,buildings})=>{
        if(!live)return
        const w=canvas.width=Math.round(canvas.clientWidth*devicePixelRatio)
        const h=canvas.height=Math.round(canvas.clientHeight*devicePixelRatio)
        const z=Math.max(w/worldWidth,h/worldHeight)*1.24
        ctx.setTransform(z,0,0,z,(w-worldWidth*z)/2,(h-worldHeight*z)/2)
        for(const layer of [ground,buildings])ctx.drawImage(layer,0,0,worldWidth,worldHeight)
      })
    }
    observer.observe(canvas)
    return ()=>{live=false;observer.disconnect()}
  },[])
  return <canvas className="cityBackdrop" ref={ref} aria-hidden/>
}
