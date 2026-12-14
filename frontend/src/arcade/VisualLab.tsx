import {useEffect,useState} from 'react'
import {waves} from '../game/waves'
import {payload} from '../game/storm'
import {FEATURES} from './config'
import {Session} from './session'
import Board from './Board'

function toggle(key:keyof typeof FEATURES.visual,on:boolean){FEATURES.visual[key]=on}
export default function VisualLab(){
  const [game,set]=useState<Session>()
  const [stats,read]=useState({fps:0,ms:0})
  useEffect(()=>{
    const w=waves[2],requested=payload(w)
    import('../utils/fallbackSim').then(({city,fallbackSim})=>{
      const session=new Session(w,{shift:3,seconds:90},{city,requested,health:null,pair:fallbackSim(requested)})
      session.lab=true
      // Lab runs on the local fixture, without campaign refreshes or progress writes.
      session.after=()=>{}
      const time=new URLSearchParams(location.search).get('still')
      if(time!==null){
        session.freezeWeather(time)
        session.after=()=>{if(session.sim.tick>=40)session.paused=true}
      }
      set(session)
    })
  },[])
  useEffect(()=>{
    const timer=setInterval(()=>read({fps:game?.fps??0,ms:game?.renderMs??0}),500)
    return ()=>clearInterval(timer)
  },[game])
  if(!game)return null
  const {fps,ms}=stats
  const flags=FEATURES.visual
  return <main className="storm arcade"><Board audit={game.initial} view={game}/>
    <aside style={{position:'absolute',top:10,left:10,zIndex:20,background:'#081626ed',padding:12,color:'white',maxHeight:'95vh',overflow:'auto'}}>
      <b>{fps} FPS / {fps?(1000/fps).toFixed(2):'-'} ms</b><br/><output>{ms.toFixed(3)} ms JS</output><br/><br/>
      <select aria-label="Quality" onChange={e=>game.setQuality(+e.target.value)}>{['Auto','Low','Medium','High'].map((q,i)=><option key={q} value={i-1}>{q}</option>)}</select>
      <label> Freeze weather at t <input type="number" style={{width:60}} onChange={e=>{game.freezeWeather(e.target.value)}}/></label>
      {(Object.keys(flags) as (keyof typeof flags)[]).map(k=><label key={k} style={{display:'block'}}><input type="checkbox" defaultChecked={flags[k]} onChange={e=>{toggle(k,e.target.checked)}}/> {k}</label>)}
    </aside></main>
}
