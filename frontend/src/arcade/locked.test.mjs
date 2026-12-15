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

assert.equal(digest(states),'56a5290bdc92181b525009c8f2148c44e05c92c0135d02d50681cb6708c322e5')
assert.equal(digest(rows),'6018175d7d74b0d963bbbbd94b7d7235340a5128062570357109f220d31116f1')

// Full campaign seed baselines using the same snapshot fields as the Shift 1 lock.
import {tuning} from './config.ts'
import {scenarios} from './scenarios.ts'
const campaignHashes=[
 '302da69569e8c35a46d5c672c840e7bee54a56bff25cc171cdf507702b9eeac6',
 '82421dd015e6b1af1ce1a7be6c7c1925f062f7b6352958b292afda21d6f267a2',
 '664ebed3952d124724aea35ada4a5f4298d5176f55f2bed61b3cc80510c8a739',
 '1cb3b9ddcaec659969cd14499014ba177f303edea5a848b1b7fae09e284e71c5',
 'd8aa64ba207ee85874dd448c486d210e8108fa6dd125ae7b716adb46a01d77e0',
 'cfb008f5fc0ffcb7e09d166e5c0edf2f992318fbb932d09aa549e2c0148456b0',
 'dca16d72216147b26cd8f4dc9ea28c1070d842b5c2768a88630e02d268426a49'
]
for(const w of scenarios){
 const grid=fallbackSim({...w,precision:'FP32',policy:derivePolicy(0,[])}).baseline.priority_grid
 const s=createSim(String(w.seed),{shift:w.id,seconds:w.seconds},grid,city)
 const act=driver(s,'skilled')
 assert.equal(w.winThreshold,w.id===1?.75:.8)
 if(w.id===1){
   const first=s.schedule[0]
   assert(first.spawnTick<=60)
   assert(s.units.some(u=>s.roads.route(u.cell,first.cell).cost<=2*tuning(1).speed))
 }
 while(!s.done){act();step(s)}
 assert.equal(digest([s.tick,s.schedule,s.saved,s.lost,s.units,s.suffered,s.countered,s.ready,s.pingUntil,s.beds,s.timeline]),campaignHashes[w.id-1],w.title)
}
