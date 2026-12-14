import type {Report} from './report'
import {FEATURES} from './config'
export default function Summary({stats:g}:{stats:Report['stats']}){
  if(!g)return null
  return <div className="shiftStats">
    {FEATURES.decoys&&<span>SUTRA-9 alone · {g.diversions} VIP trips · {g.seconds.toFixed(2)} ambulance-seconds diverted</span>}
    {FEATURES.hospitalBeds&&<span>{g.refused} ER refusals</span>}
    {FEATURES.roadHazards&&<span>{g.cleared} hazards cleared</span>}
    {FEATURES.abilities&&<span>{g.abilities} abilities used</span>}
    {FEATURES.livesClock&&<span>{g.hearts} hearts left · {g.score} pts · Best streak {g.best}</span>}
  </div>
}
