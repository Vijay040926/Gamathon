import {sweep} from '../src/game/sweep.ts'
import {waves} from '../src/game/waves.ts'
for(const w of waves){
 const rows=await sweep(w,undefined,true)
 console.log(w.number,rows.map(r=>[r.policy.unmapped_priority_floor,r.policy.highway_sla_reserve,r.ward,r.tech].join('/')).join(' '))
}
