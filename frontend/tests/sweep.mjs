import {sweep} from '../src/game/sweep.ts'
import {waves} from '../src/game/waves.ts'
import {writeFileSync} from 'node:fs'
const csv=['wave,seed,beacons / chips,floor,dampener,reserve,Ward 14,Tech Corridor,result']
for(const w of waves){
 const rows=await sweep(w)
 const wins=rows.filter(r=>r.win)
 console.log(w.title,w.seed,'grid wins',wins.filter(r=>r.name==='Grid').length,'presets',wins.filter(r=>r.name!=='Grid').map(r=>[r.name,r.ward,r.tech]))
 for(const r of rows)csv.push([w.number,w.seed,r.name,...Object.values(r.policy),r.ward,r.tech,r.win?'WIN':'FAIL'].join(','))
}
writeFileSync('sweep.csv',csv.join('\n'))
