import type {Report} from './report'
import {countText} from './summaryText'
import {FEATURES} from './config'
export default function Summary({stats:g}:{stats:Report['stats']}){
  if(!g)return null
  return <div className="shiftStats">
    {FEATURES.decoys&&<span>SUTRA-9 alone · {countText(g.diversions,'VIP trip')} · {g.seconds.toFixed(2)} ambulance-seconds diverted</span>}
    {FEATURES.hospitalBeds&&<span>{countText(g.refused,'ER refusal')}</span>}
    {FEATURES.roadHazards&&<span>{countText(g.cleared,'hazard')} cleared</span>}
    {FEATURES.abilities&&<span>{countText(g.abilities,'ability','abilities')} used</span>}
    {FEATURES.livesClock&&<span>{countText(g.hearts,'heart')} left · {countText(g.score,'pt')} · Best streak {g.best}</span>}
  </div>
}
