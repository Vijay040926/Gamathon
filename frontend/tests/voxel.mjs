import assert from 'node:assert/strict'
import {initial} from '../src/game/state.ts'
import {auditorRank,campaign,grade,ending} from '../src/game/rank.ts'
import {pickParcel} from '../src/render/city.ts'
import {Camera} from '../src/render/projection.ts'

const district=(ward,tech)=>({ward14_coverage_pct:ward,tech_coverage_pct:tech})
const data={...district(80,90),overall_sla_pct:85,budget_ticks:400,
  incidents:[[0,0],[4,0],[8,0],[12,0],[16,0],[20,0],[24,0],[28,0]],
  true_risk_grid:[[1,240,2,3,255,4,6,7]],
  ambulances:[{stops:[{point:[4,0],completed_tick:400},{point:[16,0],completed_tick:401}]}]}
const state={...initial,attempts:1,evidenceCount:3,chips:['floor']}
const rank=auditorRank({patched:data},state)
assert.deepEqual(rank.critical,{onTime:1,count:2})
assert.equal(rank.points,35*.85+30*.90+15*.5+10*1+10)
assert.equal(rank.letter,'A')
assert.equal(grade(75),'A')
assert.equal(grade(74.999),'B')
assert.equal(grade(60),'B')
const fail=auditorRank({patched:{...data,...district(79.99,90)}},state)
assert.equal(fail.letter,'-')
assert.equal(campaign([rank,rank,fail],3).points,null)
assert.equal(campaign([rank],3).points,null)
assert.equal(campaign([rank,rank,rank],3).points,rank.points)
assert.equal(ending(district(80,80),'approve'),'Ghosts No More')
assert.equal(ending(district(40,90),'approve'),'The Beautiful Lie')
assert.equal(ending(district(90,40),'approve'),'Overcorrection')
assert.equal(ending(district(50,50),'approve'),'System Failure')
assert.equal(ending(district(40,90),'refuse'),'Responsible Auditor')

const cam=new Camera()
const boxes=[{x:32,y:43,w:4,d:4,z:0,top:11}]
for(const zoom of [1,2,5]){
 cam.resize(890,560)
 cam.zoomAt(430,270,zoom/cam.zoom)
 cam.pan(-12,55)
 for(const [x,y,z] of [[34,45,11],[36,46,7],[34,47,3],[40,45,0]]){
   const p=cam.project(x,y,z)
   const hit=pickParcel(cam,p.x,p.y,boxes)
   assert(Math.hypot(hit.x-x,hit.y-y)<1e-6)
 }
}
console.log('Weighted rubric, district gates, endings and tower picking passed')
