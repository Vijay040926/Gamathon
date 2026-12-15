import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const server=await createServer({server:{middlewareMode:true},optimizeDeps:{noDiscovery:true}})
try{
 const load=p=>server.ssrLoadModule('/src/'+p+'.ts')
 const {roadHeight,viaducts,metroHeight}=await load('render3d/viaducts')
 const {STORM}=await load('arcade/config')
 await test('raised crossing matches the closure and clears the metro',()=>{
   const x=STORM.bridgeCell%128,z=(STORM.bridgeCell>>7)+.5
   const pieces=[]
   viaducts({batch:()=>({count:0}),place:(m,i,...p)=>{pieces.push(p);m.count=i+1}})
   for(const dx of [-.5,.5]){
     const top=roadHeight(x+dx,z)
     assert(top>0&&top<metroHeight)
     assert(pieces.some(([a,h,b,,height])=>a===x+dx&&b===z&&Math.abs(h+height/2-top)<.001))
   }
   assert.equal(roadHeight(x+14,z),0)
 })
 const {Orbit}=await load('render3d/camera')
 const {parcelHeight}=await load('render/city')
 const {barrierCells}=await load('render3d/WorldRenderer3D')
 const {Scale,needsClassic,preference,graphicsKey}=await load('render3d/world')
 await test('new live sessions prefer 3D, ignoring legacy Classic unless reselected',()=>{
   const values=new Map([['ghostward.graphics.v1','Classic']])
   const store={getItem:k=>values.get(k)??null}
   assert(preference(store))
   values.set(graphicsKey,'Classic');assert(!preference(store))
   values.set(graphicsKey,'3D');assert(preference(store))
   assert(preference({getItem(){throw Error('private storage')}}))
 })
 const {visible}=await load('arcade/sim')
 const {FEATURES}=await load('arcade/config')
 await test('perspective ground round trip including orbit limits and zoom anchor',()=>{
   const c=new Orbit()
   for(const w of [390,1280,1920])for(const yaw of [-60,14,60])for(const pitch of [35,52,65])for(const zoom of [1,2,5]){
     Object.assign(c,{yaw,pitch,zoom});c.resize(w,844)
     for(let x=0;x<=128;x+=8)for(let y=0;y<=128;y+=8){
       const p=c.project(x,y),g=c.inverse(p.x,p.y)
       assert(Math.hypot(g.x-x,g.y-y)<.05)
     }
   }
   c.zoom=1;c.update()
   const {x,y}=c.inverse(720,380)
   c.move(720,380,720,380,2)
   assert(Math.hypot(c.inverse(720,380).x-x,c.inverse(720,380).y-y)<.05)
 })
 await test('shared classic lot heights, all closed cells and sustained Low fallback',()=>{
   for(let v=0;v<1;v+=.01){
     assert.equal(parcelHeight(true,v),4+Math.floor(8*v*v))
     assert.equal(parcelHeight(false,v),1+Math.floor(v*3)*.45)
   }
   const closed=new Set([0,1,400,9999,16383])
   assert.deepEqual([...barrierCells({roads:{closed}})],[...closed])
   const scale=new Scale()
   assert.equal(needsClassic(true,scale,0,2,true),true)
   assert.equal(needsClassic(false,scale,5000,0,true),false)
   assert.equal(needsClassic(false,scale,0,2,false),false)
   scale.frames=0
   for(let i=0;i<59;i++)assert.equal(scale.sample(50,0),false)
   assert.equal(scale.value,.7);assert.equal(scale.sample(50,0),true)
 })
 await test('lighting cannot unmask a blackout caller',()=>{
   const call={cell:100,zone:'ward14'},s={config:{shift:7},patches:[{cell:100,radius:6}],tick:1,pingUntil:0}
   for(const on of [false,true]){
     for(const k in FEATURES.render3d)FEATURES.render3d[k]=on
     assert.equal(visible(s,call),false)
     assert.equal(visible(s,call,{x:100,y:0}),true)
   }
 })
}finally{await server.close()}
