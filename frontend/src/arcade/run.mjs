import {createServer} from 'vite'
import {waves} from '../game/waves.ts'
import {derivePolicy} from '../game/policy.ts'
import {bots,measure} from './balance.ts'
const server=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
try{
  const {city,fallbackSim}=await server.ssrLoadModule('/src/utils/fallbackSim.ts')
  const rows=[]
  for(const [i,w] of waves.entries()){
    const grid=fallbackSim({seed:w.seed,cards:w.cards,precision:'FP32',device:null,policy:derivePolicy(0,[])}).baseline.priority_grid
    for(const bot of bots)rows.push(measure(city,grid,i+1,w.seed,bot))
    if(process.argv.includes('--solo'))rows.push({...measure(city,grid,i+1,w.seed,'skilled',1),bot:'solo'})
  }
  console.table(rows)
}finally{await server.close()}
