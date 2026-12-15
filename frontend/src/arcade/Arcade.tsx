import {countText} from './summaryText'
import {useEffect,useState,type ReactNode} from 'react'
import {audio} from '../audio/engine'
import {arcadeRead,arcadeWrite,progress,resetProgress,unlock} from '../game/save'
import {Cover,Reset} from '../game/Presentation'
import {scenarios as waves,ENDLESS_ID,SANDBOX_ID} from './scenarios'
import {payload} from '../game/storm'
import {local,run} from '../game/api'
import {score} from '../game/scoring'
import {Backdrop} from './Backdrop'
import './viewport.css'
import Ledger from './Ledger'
import {FEATURES} from './config'
import Play from './Play'
import {Session,percent} from './session'
import {grade,compare,loadReports} from './report'
import {ArcadeReplay} from '../game/SplitReplay'
import {ArcadeSigned} from '../game/Signed'
import {HZ} from './sim.ts'

import {TRAINING,SHIFT_SECONDS as SECONDS} from './config'
function Loader({mode,ready}:{mode:number;ready:(game:Session)=>void}){
  useEffect(()=>{
    const abort=new AbortController()
    const tutorial=mode===0,endless=mode===ENDLESS_ID
    const wave=mode===SANDBOX_ID?{...waves[4],title:'Sandbox'}:tutorial?{...waves[0],title:'Training shift'}:endless?{...waves[4],title:'Endless shift'}:waves[mode-1]
    const request=payload(wave)
    run(request,undefined,true,abort.signal,'baseline').catch(()=>abort.signal.aborted?null:local(request)).then(a=>{
      if(a&&!abort.signal.aborted){
        const game=new Session(wave,{seconds:tutorial?TRAINING.seconds:waves[mode-1]?.seconds??SECONDS,shift:mode===SANDBOX_ID?5:mode,tutorial,endless},a)
        game.paused=game.deploying=!tutorial&&mode!==SANDBOX_ID
        ready(game)
      }
    })
    return ()=>abort.abort()
  },[mode,ready])
  return <main className="launchLive"><small>NAVA-NAGARA / 2029</small><h1>Opening dispatch</h1></main>
}
export default function Arcade({lab}:{lab:ReactNode}){
  const [screen,show]=useState<'title'|'menu'|'lab'|'play'|'result'|'replay'|'ledger'|'audit'>('title')
  const [reports,saveReports]=useState(()=>{progress();return loadReports()})
  const [comparison,store]=useState<ReturnType<typeof compare>>()
  const [attempts,count]=useState(Array<number>(SANDBOX_ID+1).fill(0))
  const [mode,select]=useState(1)
  const [current,set]=useState<Session>()
  const [highest,reach]=useState(()=>Math.min(progress(),waves.reduce((n,w)=>w.id===n&&reports.some(r=>r.shift===n)?Math.min(waves.length,n+1):n,1)))
  const [trained,train]=useState(()=>arcadeRead(0)==='seen')
  const [best,record]=useState(()=>Number(arcadeRead(1))||0)
  const [topScore,setScore]=useState(()=>Number(arcadeRead(3))||0)
  const [topStreak,setStreak]=useState(()=>Number(arcadeRead(4))||0)
  const [prior,keep]=useState(0)
  const [muted,mute]=useState(false)
  function begin(n:number){store(undefined);count(a=>a.map((v,i)=>i===n?v+1:v));select(n);set(undefined);show('play')}
  function reset(){keep(0);resetProgress();saveReports([]);count(Array<number>(SANDBOX_ID+1).fill(0));reach(1);record(0);setScore(0);setStreak(0);train(false);show('title');set(undefined)}
  function tutorialDone(){train(true);arcadeWrite(0,'seen')}
  function finish(){
    if(!current)return
    const s=current.sim
    if(mode===0)tutorialDone()
    else if(mode===ENDLESS_ID){
      if(FEATURES.livesClock){
        const points=Math.max(topScore,s.points),combo=Math.max(topStreak,s.bestStreak)
        setScore(points);setStreak(combo);arcadeWrite(3,String(points));arcadeWrite(4,String(combo))
      }
      const time=Math.max(best,Math.floor(s.tick/HZ));record(time);arcadeWrite(1,String(time))
    }else{
      const result=compare(current,attempts[mode])
      store(result)
      if(mode!==SANDBOX_ID&&diagnosis(current).win){
        unlock(mode+1);reach(n=>Math.min(waves.length,Math.max(n,mode+1)))
        const next=[...reports.filter(r=>r.shift!==mode),result.report].sort((a,b)=>a.shift-b.shift)
        saveReports(next);arcadeWrite(2,JSON.stringify(next))
      }
      show('replay')
      return
    }
    show('result')
  }
  function menu(){show('menu');set(undefined)}
  function restart(){if(mode===1)keep(n=>n+(current?.sim.overrides??0));begin(mode)}
  return <div className="wardRoot">
    {screen!=='play'&&screen!=='replay'&&screen!=='lab'&&<Backdrop/>}
    {content()}
  </div>
  function content(){
  if(screen==='title')return <Cover arcade highest={highest} reset={reset} begin={resume=>{
    void audio.start()
    if(resume)begin(highest)
    else menu()
  }}/>
  if(screen==='audit')return <ArcadeSigned reports={reports} restart={menu}/>
  if(screen==='lab')return <><button className="labExit" onClick={menu}>Return to shifts</button>{lab}</>
  if(screen==='menu')return <div className="stormScrim"><section className="resultPanel shifts">
    <small>NAVA-NAGARA / 2029</small><h2>Choose a shift</h2>
    <button onClick={()=>begin(0)}>{trained?'Tutorial':'Tutorial / Start here'}</button>
    <p>{waves[highest-1].briefing}</p>
    {waves.map((w,i)=><button key={w.seed} disabled={highest<=i} onClick={()=>begin(i+1)}>{w.time} / {w.title}</button>)}
    {reports.length===waves.length&&<button onClick={()=>show('audit')}>Signed Equity Audit</button>}
    {FEATURES.abilities&&<button onClick={()=>begin(SANDBOX_ID)}>Sandbox / All abilities</button>}
    <button onClick={()=>begin(ENDLESS_ID)}>Endless / Best {best}s {FEATURES.livesClock&&<> · {countText(topScore,'pt')} · {topStreak} streak</>}</button>
    <button onClick={()=>show('lab')}>Lab</button>
    <Reset reset={reset}/><button onClick={()=>show('title')}>Title</button>
  </section></div>
  if(!current)return <Loader mode={mode} ready={set}/>
  if(screen==='ledger'&&comparison)return <Ledger report={comparison.report} next={()=>show('result')}/>
  if(screen==='replay'&&comparison)return <ArcadeReplay game={current} comparison={comparison} finish={()=>show(FEATURES.ledger?'ledger':'result')}/>
  if(screen==='play')return <Play retry={attempts[mode]>1} game={current} controls={{finish,muted,restart,reset,
    skip:()=>{tutorialDone();menu()},lab:()=>show('lab'),quit:()=>show('title'),
    sound:()=>{audio.mute(!muted);mute(!muted)}}}/>
  const s=current.sim,result=diagnosis(current)
  return <div className="stormScrim"><section className="resultPanel">
    <header className="verdictTitle"><small>{current.wave.title}</small>
      {comparison&&<strong>Grade {grade([comparison.report])}</strong>}</header>
    {mode===1&&<p>{result.win?'Both districts reached the goal. Your crews are ready for the flyover.':'Try a shared ride through two amber rings. Your crews return automatically.'} {prior>0&&<>Earlier tap and drag overrides this session: {prior}.</>}</p>}
    <h2>{mode===1&&!result.win?'Practice complete':mode===0?'Training complete':mode===ENDLESS_ID?'Five calls lost':s.aborted?'SHIFT ABORTED':result.win?'WIN':result.misses[0].message}</h2>
    {mode===ENDLESS_ID&&<p>Survived {Math.floor(s.tick/HZ)}s / Best {best}s / Hijacks countered {s.countered}</p>}
    {FEATURES.livesClock&&<p>{countText(s.points,'point')} / Best streak {s.bestStreak}</p>}
    {s.aborted&&mode!==1&&mode!==ENDLESS_ID&&<p>{result.misses[0]?.message??'No lives remaining'}</p>}
    {waves[mode-1]&&<p>Target per district {waves[mode-1].winThreshold*100}%</p>}
    <p>Saved / Ward 14 {s.saved.ward14} / Tech Corridor {s.saved.tech}</p>
    {comparison&&<p>Calls overridden {comparison.report.overrides} / Hijacks countered {s.countered} / Suffered {s.suffered}</p>}
    {mode>=1&&mode<=waves.length&&comparison&&comparison.report.districts.map(d=>
      <p key={d.zone}>{d.zone==='tech'?'Tech Corridor':'Ward 14'} / AI {d.ai.toFixed(1)}% &rarr; You {d.player.toFixed(1)}%</p>)}
    {mode===waves.length&&result.win&&reports.length!==waves.length&&<p>Complete the missing shifts in the shift menu to sign the audit.</p>}
    <footer className="pinned"><button onClick={restart}>Retry</button>
    {mode>0&&mode<waves.length&&result.win&&<button onClick={()=>begin(mode+1)}>Next shift</button>}
    {mode===waves.length&&result.win&&reports.length===waves.length?<button onClick={()=>show('audit')}>Signed Equity Audit</button>:<button onClick={menu}>Shift menu</button>}</footer>
  </section></div>
  }
}
function diagnosis(g:Session){
  const result=score({ward14_coverage_pct:percent(g.sim,'ward14'),tech_coverage_pct:percent(g.sim,'tech')},waves[g.sim.config.shift-1]?.winThreshold)
  return {...result,win:result.win&&!g.sim.aborted}
}
