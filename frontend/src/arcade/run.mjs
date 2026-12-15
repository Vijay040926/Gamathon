import {createServer} from 'vite'
import {scenarios as waves} from './scenarios.ts'
import {derivePolicy} from '../game/policy.ts'
import {bots,measure,risingDifficulty} from './balance.ts'
const server=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
try{
  const {city,fallbackSim}=await server.ssrLoadModule('/src/utils/fallbackSim.ts')
  const rows=[]
  for(const [i,w] of waves.entries()){
    if(process.env.ONLY&&!process.env.ONLY.split(',').includes(String(i+1)))continue
    const grid=fallbackSim({seed:w.seed,cards:w.cards,precision:'FP32',device:null,policy:derivePolicy(0,[])}).baseline.priority_grid
    for(const bot of bots){
      if(process.env.SKILL&&bot!=='skilled')continue
      const check={parkedWins:0,seeds:[]}
      const row=measure(city,grid,i+1,w.seed,bot,3,30,check)
      rows.push({...row,parkedWins:check.parkedWins})
      if(i&&bot==='skilled'&&(row.idle>20||check.parkedWins)){
        console.error('Idle constraint failed',w.title,row.idle,check.seeds);process.exitCode=1
      }
    }
    if(process.argv.includes('--solo'))rows.push({...measure(city,grid,i+1,w.seed,'skilled',1),bot:'solo'})
  }
  console.table(rows)
  if(!process.env.ONLY){
    const passes=risingDifficulty(rows,waves.length)
    console.log('Skilled curve, minimum five percentage points',passes?'PASS':'FAIL')
    if(!passes)process.exitCode=1
  }
}finally{await server.close()}
