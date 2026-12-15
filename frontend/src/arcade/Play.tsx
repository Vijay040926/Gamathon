import {scenarios} from './scenarios'
import {countText} from './summaryText'
import {useEffect,useReducer,useRef} from 'react'
import {SKILLS,livesFor,COMBO,FINAL_SECONDS,FEATURES,XRAY_UNLOCK} from './config'
import {warningLabel,activate,unlocked,HZ,waiting} from './sim.ts'
import {Pause,ScanEye} from 'lucide-react'
import {Telemetry,Zone} from '../game/Live'
import {Reset} from '../game/Presentation'
import {percent,type Session} from './session'
import Deploy from './Deploy'
import Board from './Board'
import './arcade.css'
import './glass.css'

export type Controls={skip:()=>void;muted:boolean;sound:()=>void;quit:()=>void;reset:()=>void;lab:()=>void;restart:()=>void;finish:()=>void}
const two=(n:number)=>String(n).padStart(2,'0')
export default function Play({game:g,controls:k,retry}:{retry?:boolean;game:Session;controls:Controls}){
  const [,refresh]=useReducer(n=>n+1,0)
  const latest=useRef(k)
  useEffect(()=>{latest.current=k},[k])
  useEffect(()=>{
    const disconnect=g.connect(refresh,()=>latest.current.finish())
    function key(e:KeyboardEvent){
      if(g.deploying||g.sim.done||e.repeat||e.metaKey||e.altKey||e.ctrlKey)return
      if(e.code==='KeyX')g.hold(e.type==='keydown')
      if(e.type==='keyup')return
      if(!g.paused&&/^Digit[123]$/.test(e.code)&&activate(g.sim,Number(e.key)-1,g.chosen))refresh()
      if(e.code==='KeyP'||e.code==='Escape')g.pause()
      if(e.code==='KeyR')latest.current.restart()
      if(e.code==='KeyM')latest.current.sound()
    }
    window.addEventListener('keydown',key);window.addEventListener('keyup',key)
    return ()=>{disconnect();window.removeEventListener('keydown',key);window.removeEventListener('keyup',key)}
  },[g])
  const s=g.sim,seconds=s.config.endless?Math.floor(s.tick/HZ):Math.ceil((s.limit-s.tick)/HZ)
  const tutorial=s.config.tutorial
  const campaign=!tutorial&&!s.config.endless
  const threshold=scenarios[s.config.shift-1]?.winThreshold??.8,goal=threshold*100
  const urgent=campaign&&!s.done&&seconds<=FINAL_SECONDS
  const maximum=livesFor(s.config.shift)
  const lives=Math.max(0,maximum-s.livesLost)
  const critical=s.aborted&&s.schedule.every(c=>c.state!=='lost'||c.severity==='CRITICAL')
  const reason=tutorial?'TRAINING COMPLETE':s.config.endless?'ENDLESS SHIFT ENDED — FIVE CALLS LOST':
    s.aborted?'SHIFT ABORTED — '+maximum+' '+(critical?'CRITICAL ':'')+'CALLS LOST':'SHIFT COMPLETE — TIME EXPIRED'
  const threatened=s.units.find(u=>u.warning)
  const line=warningLabel(s)||(FEATURES.radioReactive&&g.transmission?g.transmission:threatened?'SUTRA-9 is reassigning '+threatened.id+' · Hold to lock':tutorial?(s.tick<5*HZ?'Watch dispatch rescue the first caller.':waiting(s)?
    (Math.floor(g.captionTime/2500)%2?"SUTRA-9 can't see this.":'Drag an ambulance there.'):
    FEATURES.abilities&&s.tick<10*HZ?'Press 1: green lights ahead.':s.tick<16*HZ?'Crew returning to hospital.':s.tick<25*HZ?'Hold X: see through SUTRA-9.':s.tick<32*HZ?'Fog hides calls. Hold X.':s.tick<40*HZ?'Reassignment warning? Hold the ambulance.':'Keep rescuing both districts.'):g.messages[0])
  return <main className={FEATURES.visual.glassHud?'storm arcade glass'+(g.glassReady&&g.tier===2?' frosted':''):'storm arcade'}>
    <Board audit={g.initial} view={g}/>
    {g.deploying?<Deploy game={g} retry={!!retry}/>:<>
    {urgent&&<div className="lastSeconds" role="timer">SHIFT ENDING IN {seconds}s — HOLD {goal}% IN BOTH ZONES!</div>}
    {s.done&&<section className={'shiftEnd'+(s.aborted?' aborted':'')} role="alert">
      <div><strong>{reason}</strong>
      {campaign&&<p>{s.aborted?'No lives left · '+seconds+'s remained':(percent(s,'ward14')??0)>=goal&&(percent(s,'tech')??0)>=goal?'Both zones reached '+goal+'%':goal+'% target missed in one or both zones'}</p>}</div>
    </section>}
    <div className="stormTop">
      <section className={'shiftClock'+(urgent?' urgent':'')+(urgent&&seconds<=5?' danger':'')}>
        {!s.config.endless&&<i style={{width:100*(s.limit-s.tick)/s.limit+'%'}}/>}
        <header>{s.config.endless?'ENDLESS SHIFT':tutorial?'TRAINING':g.wave.title==='Sandbox'?'SANDBOX':'SHIFT '+s.config.shift+' OF '+scenarios.length} · {g.wave.time} AM</header>
        <div><strong>{s.config.endless?'SURVIVED '+two(Math.floor(seconds/60))+':'+two(seconds%60):'TIME LEFT: '+seconds+'s'}</strong>
        </div>
      </section>
      <div className="zones"><Zone threshold={threshold} label="WARD 14" value={percent(s,'ward14')}/><Zone threshold={threshold} label="TECH CORRIDOR" value={percent(s,'tech')}/><small>{campaign?goal+'% in both zones · Zero hearts ends shift':tutorial?'Practice shift':'Five lost calls end the shift'}</small></div>
      <Telemetry baseline audit={g.audit} unavailable={g.unavailable} pulse={g.pulse} online={g.online} fps={g.fps} fallback="Telemetry unavailable (offline fallback)"/>
    </div>
    <div className="stormTools">
      {FEATURES.xrayBattery&&<div className={'charge'+(s.locked?' locked':'')} title="Hold X to scan">
        {s.locked?'LOCK '+XRAY_UNLOCK+'%':'X-RAY '+Math.floor(s.battery)+'%'}<meter min={0} max={100} value={s.battery} aria-label="X-Ray charge"/>
      </div>}
      <button onClick={()=>g.pause()}><Pause size={14}/> PAUSE</button>
      <button className="touchLens" onPointerDown={e=>{e.currentTarget.setPointerCapture(e.pointerId);g.hold(true)}}
        onLostPointerCapture={()=>g.hold(false)}><ScanEye size={14}/>Hold X</button>
    </div>
    <div className="tally">
      {!tutorial&&<b className="hearts" aria-label={countText(lives,'life','lives')+' left'}>{'♥'.repeat(lives)}<em>{'♡'.repeat(maximum-lives)}</em></b>}
      SAVED <strong>{s.saved.tech+s.saved.ward14}</strong> / <span>LOST <strong>{s.livesLost}</strong></span>
      {FEATURES.livesClock&&<div className="points">{s.points} PTS · <b className={s.streak>=COMBO.fire?'hot':''}>{s.streak} STREAK ×{Math.min(COMBO.max,Math.max(1,s.streak))}</b></div>}
    </div>
    {!s.done&&unlocked(s)>0&&<div className={'abilityDock'+(s.tick-s.cut<HZ?' boosted':'')}>
      {SKILLS.slice(0,unlocked(s)).map((name,i)=><button key={name} disabled={g.paused||s.ready[i]>s.tick}
        onClick={()=>{activate(s,i,g.chosen);refresh()}}><kbd>{i+1}</kbd> {name} <b>{s.ready[i]>s.tick?Math.ceil((s.ready[i]-s.tick)/HZ)+'s':g.chosen}</b></button>)}
    </div>}
    <section className="stormBottom">{line&&<div className="subtitles" role="status" title={line}>{line}{tutorial&&<button onClick={k.skip}>Skip</button>}</div>}</section>
    {g.paused&&<div className="stormScrim"><section className="resultPanel">
      <small>NAVA-NAGARA / 2029</small><h2>{g.wave.title}</h2>
      {!tutorial&&<p>{g.wave.intro}</p>}
      <p>Drag through two single rings to share a ride. Double rings need both slots.</p>
      <p>Hold a flashing ambulance to block a takeover. Hold X to scan through static.</p>
      <p>Hijacks countered {s.countered} / Suffered {s.suffered}</p>
      {FEATURES.render3d.enabled&&<button onClick={()=>{g.graphics(!g.three);refresh()}}>Graphics: {g.three?"3D":"Classic"}</button>}
      <label className="quality">Visual quality
        <select value={g.quality} onChange={e=>g.setQuality(Number(e.target.value))}>
          <option value={-1}>Auto</option><option value={0}>Low</option>
          <option value={1}>Medium</option><option value={2}>High</option>
        </select>
      </label>
      <button onClick={()=>g.pause()}>Resume</button><button onClick={k.sound}>Sound {k.muted?'off':'on'}</button>
      <button onClick={k.lab}>Lab</button><Reset reset={k.reset}/><button onClick={k.quit}>Quit to title</button>
    </section></div>}
    </>}
  </main>
}
