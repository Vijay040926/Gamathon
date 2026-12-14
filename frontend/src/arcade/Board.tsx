import {useState} from 'react'
import {ReplayEngine} from '../engine/replay'
import CityCanvas from '../render/CityCanvas'
import type {Audit} from '../game/api'
import type {View} from './view'

export default function Board({audit,view}:{audit:Audit;view:View}){
  const data=audit.pair.baseline
  const [engine]=useState(()=>new ReplayEngine(data))
  return <div className="world"><CityCanvas city={audit.city} data={data} arcade={view} replay={engine}
    roads heat={false} loop={false} intensity={view.intensity} readout={()=>{}} pick={()=>{}}/></div>
}
