import Live from './Live'
import {ids,missing,record,type WaveId,type RecordsByWave} from './campaign'
import {progress,unlock,restore,save,resetProgress} from './save'
import FinalOverride from './FinalOverride'
import type {Entry} from './Signed'
import Epilogue from './Epilogue'
import {score} from './scoring'
import {useEffect,useState} from 'react'
import {acts,type Act} from './acts'
import {audio} from '../audio/engine'
import {Cover} from './Presentation'
import './game.css'
import './final.css'
import './warroom.css'
import './objectives.css'

export default function Game(){
  const [mission,setMission]=useState({index:-1,version:0,editLab:false,lab:null as Act|null})
  const [records,setRecords]=useState<RecordsByWave>({})
  const [highest,setHighest]=useState(progress)
  const [notice,setNotice]=useState('')
  const gaps=missing(records)
  function commit(entry?:Entry){
    if(mission.lab||!entry?.state.audit||!score(entry.state.audit.pair.patched).win)return
    const next=entry?record(records,entry):records
    if(entry&&next===records)return
    if(Object.keys(next).length)setNotice(save(next)?'':'Storage unavailable. These results are available in this session only.')
    setHighest(unlock(acts.indexOf(entry.wave)+2))
    setRecords(next)
  }
  function recover(id:WaveId){
    const saved=restore(id)[id]
    if(saved)commit(saved)
    else setNotice('No intact backup for '+acts[ids.indexOf(id)].title+'. Resume the wave to replace it.')
  }
  const [muted,setMuted]=useState(false)
  const [available,setAvailable]=useState(true)
  function select(index:number,entry?:Entry,lab:Act|null=null,editLab=false) {
    if(entry||index>=acts.length)commit(entry)
    setMission(m=>({index,version:m.version+1,editLab,lab:index===-1?lab??m.lab:null}))
  }
  function toggle(){
    audio.mute(!muted)
    setMuted(!muted)
  }
  useEffect(()=>{
    function key(e:KeyboardEvent){
      if(e.repeat||e.altKey||e.metaKey||e.ctrlKey||e.target instanceof HTMLInputElement||document.querySelector('dialog[open]'))return
      if(mission.index>=acts.length&&e.code==='KeyR')setMission(m=>({...m,index:acts.length-1,version:m.version+1}))
      if((mission.index<0&&!mission.lab)||mission.index>=acts.length)return
      if(e.code==='KeyM'&&available){audio.mute(!muted);setMuted(!muted)}

    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  },[mission.index,mission.lab,muted,available])
  const end=mission.index>=acts.length
  function restart(){
    setRecords({});setNotice('');select(0)
  }
  if(end&&gaps.length)return <article className="signed recovery">
    <div className="eyebrow">Campaign records / Signature on hold</div>
    <h1>Missing wave results</h1>
    <p>Recover a saved result or resume each missing wave to finish the audit.</p>
    {gaps.map(id=>{
      const i=ids.indexOf(id),wave=acts[i]
      return <section key={id}><strong>Wave {wave.number} / {wave.title}</strong><div>
        <button onClick={()=>recover(id)}>Recover result</button>
        <button onClick={()=>select(i)}>Resume wave</button>
      </div></section>
    })}
    <p role="status">{notice}</p>
  </article>
  if(mission.index===acts.length+1)return <Epilogue entry={records.wave3!} done={()=>select(acts.length+2)}/>
  if(end)return <FinalOverride key={mission.version} records={records} notice={notice} restart={restart}/>
  if(mission.index<0&&!mission.lab)
    return <Cover highest={highest} reset={()=>{resetProgress();setHighest(1)}} begin={resume=>{
      void audio.start().then(setAvailable)
      if(resume){setRecords(restore());select(highest-1)}
      else restart()
    }}/>
  return <Live key={mission.version} reset={()=>{resetProgress();setHighest(1);setRecords({});setMission({index:-1,version:mission.version+1,editLab:false,lab:null})}}
    validated={commit}
    wave={mission.lab??acts[mission.index]} muted={muted} toggle={toggle}
    launch={a=>select(-1,undefined,a)} next={entry=>select(mission.lab?0:mission.index+1,entry)}
    complete={entry=>select(acts.length+1,entry)}/>
}
