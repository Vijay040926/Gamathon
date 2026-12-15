import {useEffect,useState} from 'react'
import {scenarios} from './scenarios'
import {waves} from '../game/waves'
import {driver} from './balance'
import Play from './Play'
import {percent} from './session'
const params=new URLSearchParams(globalThis.location?.search)
const demo=globalThis.location?.pathname==='/dev/render3d'
const play=demo&&params.has('play')
const shift=scenarios.find(w=>w.id===Number(params.get('shift')))??scenarios[2]
import {payload} from '../game/storm'
import {FEATURES} from './config'
import {Session} from './session'
import Board from './Board'

function toggle(flags:Record<string,boolean>,key:string,on:boolean){flags[key]=on}
function exportScene(session:Session){
  session.capture=layers=>{
    const sheet=document.createElement('canvas')
    sheet.width=layers[0].clientWidth;sheet.height=layers[0].clientHeight
    const c=sheet.getContext('2d')!
    c.fillStyle='#070B14';c.fillRect(0,0,sheet.width,sheet.height)
    for(const layer of layers)c.drawImage(layer,0,0,sheet.width,sheet.height)
    const file='shift-'+shift.id+'-'+(session.three?'3d':'classic')+'.jpg'
    sheet.toBlob(blob=>{
      if(!blob)return
      const link=document.createElement('a')
      link.href=URL.createObjectURL(blob);link.download=file;link.click()
      setTimeout(()=>URL.revokeObjectURL(link.href),1000)
    },'image/jpeg',.96)
  }
}
export default function VisualLab(){
  const [finished,finish]=useState(false)
  const [game,set]=useState<Session>()
  const [stats,read]=useState({fps:0,ms:0,tier:2,costs:[] as {name:string,ms:number}[]})
  useEffect(()=>{
    const w=demo?shift:waves[2],requested=payload(w)
    import('../utils/fallbackSim').then(({city,fallbackSim})=>{
      const session=new Session(w,{shift:shift.id,seconds:shift.seconds},{city,requested,health:null,pair:fallbackSim(requested)})
      session.lab=true
      if(!play||params.has('classic'))session.three=demo&&!params.has('classic')
      if(demo)session.setQuality(Math.min(2,Math.max(0,Math.floor(Number(params.get('tier')??1)||0))))
      if(play){
        session.paused=session.deploying=true
        if(params.has('pilot'))session.before=driver(session.sim,'skilled')
        set(session)
        return
      }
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
    const timer=setInterval(()=>read({fps:game?.fps??0,ms:game?.renderMs??0,tier:game?.tier??2,costs:game?.profile?.snapshot()??[]}),500)
    return ()=>clearInterval(timer)
  },[game])
  if(!game)return null
  if(play){
    const exit=()=>location.reload()
    if(finished)return <div className="stormScrim"><section className="resultPanel">
      <h2>{shift.title} / {game.three?'3D':'Classic'}</h2>
      Ward 14 {percent(game.sim,'ward14')}% / Tech {percent(game.sim,'tech')}% / Hijacks countered {game.sim.countered}
    </section></div>
    return <Play game={game} controls={{finish:()=>finish(true),skip:exit,quit:exit,restart:exit,reset:exit,sound:()=>{},lab:exit,muted:true}}/>
  }
  const {fps,ms}=stats
  const flags=demo?FEATURES.render3d:FEATURES.visual
  return <main className="storm arcade"><Board audit={game.initial} view={game}/>
    <aside style={{position:'absolute',top:10,left:10,zIndex:20,background:'#081626ed',padding:12,color:'white',maxHeight:'95vh',overflow:'auto'}}>
      {demo&&<><strong>{game.three?'3D':'Classic'} / {shift.title}</strong><br/></>}
      <b>{fps} FPS / {fps?(1000/fps).toFixed(2):'-'} ms</b><br/><output>{ms.toFixed(3)} ms JS</output><br/><br/>
      {demo&&<div>
        <button onClick={()=>game.graphics(!game.three,false)}>Switch graphics</button>
        <button onClick={()=>exportScene(game)}>Save scene</button>
        {game.three&&<p>{game.calls} draws / {game.triangles} triangles / {Math.round(game.resolution*100)}%</p>}
      </div>}
      <select value={game.quality} aria-label="Quality" onChange={e=>game.setQuality(+e.target.value)}>{['Auto','Low','Medium','High'].map((q,i)=><option key={q} value={i-1}>{q}</option>)}</select>
      <label> Freeze weather at t <input type="number" style={{width:60}} onChange={e=>{game.freezeWeather(e.target.value);game.profile?.reset()}}/></label>
      {(Object.keys(flags) as (keyof typeof flags)[]).map(k=><label key={k} style={{display:'block'}}><input type="checkbox" defaultChecked={flags[k]} onChange={e=>{toggle(flags,k,e.target.checked);if(k==="enabled")game.graphics(e.target.checked,false);game.profile?.reset()}}/> {k}</label>)}
      <table style={{font:'12px monospace',width:'100%'}}>
        <caption>{['Low','Medium','High'][stats.tier]} · mean CPU ms/frame</caption>
        <tbody>{stats.costs.filter(row=>!demo||row.ms>0).map(row=><tr key={row.name}><th style={{textAlign:'left'}}>{row.name}</th>
          <td style={{textAlign:'right'}}>{row.ms.toFixed(4)}</td></tr>)}</tbody>
      </table>
    </aside></main>
}
