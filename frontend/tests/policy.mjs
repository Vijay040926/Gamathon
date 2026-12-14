import assert from 'node:assert/strict'
import {derivePolicy} from '../src/game/policy.ts'
const values=(floor,damp,reserve)=>({unmapped_priority_floor:floor,gis_weight_dampener:damp,highway_sla_reserve:reserve})
assert.deepEqual(derivePolicy(0,[]),values(0,0,0))
assert.deepEqual(derivePolicy(2,['floor','clinic']),values(.8,0,0))
assert.deepEqual(derivePolicy(0,['clinic','fleet']),values(.06,0,.26))
assert.deepEqual(derivePolicy(2,['flood','fleet']),values(.66,.8,.36))
assert.deepEqual(derivePolicy(0,['flood','flood','fleet','fleet','fleet']),values(0,1,.8))
console.log('Policy defaults, contributions and clamps passed')

import {score} from '../src/game/scoring.ts'
const check=(ward,tech)=>score({tech_coverage_pct:tech,ward14_coverage_pct:ward})
assert(check(80,80).win)
assert.equal(check(79.999,80).misses[0].message,'AUDIT FAILED: BLIND SPOT')
assert.deepEqual(check(77,55).misses.map(m=>m.message),['AUDIT FAILED: OVER-CORRECTION','AUDIT FAILED: BLIND SPOT'])
assert(!check(null,100).win)
