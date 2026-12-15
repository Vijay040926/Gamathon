import assert from 'node:assert/strict'
import {createServer} from 'vite'
import {waves} from '../game/waves.ts'
import {derivePolicy} from '../game/policy.ts'
import {createSim,step} from './sim.ts'
import {bots,driver,measure} from './balance.ts'
import {createHash} from 'node:crypto'
const server=await createServer({server:{middlewareMode:true,hmr:false},optimizeDeps:{noDiscovery:true}})
const {city,fallbackSim}=await server.ssrLoadModule('/src/utils/fallbackSim.ts')
await server.close()
const w=waves[0],grid=fallbackSim({...w,precision:'FP32',policy:derivePolicy(0,[])}).baseline.priority_grid
const states=[]
for(const seed of [129,75,74,22,7]){
 const s=createSim(String(seed),{shift:1,seconds:90},grid,city)
 const act=driver(s,seed%2?'skilled':'sloppy')
 while(!s.done){act();step(s)}
 states.push([s.tick,s.schedule,s.saved,s.lost,s.units,s.suffered,s.countered,s.ready,s.pingUntil,s.beds,s.timeline])
}
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex')
const rows=bots.map(b=>measure(city,grid,1,w.seed,b))

assert.equal(digest(states),'585717f5c7e4b31379be833045ab4803dd6b67114f936be066459208a3d701f0')
assert.equal(digest(rows),'0b9ab5504ff9ad88e1889389d4261c450a1b96820ff8c7f3d8e86a354fdadc97')
