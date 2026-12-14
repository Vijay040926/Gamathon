import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
export async function guard(load,audit,mock){
  const {FEATURES,ATMOSPHERE,SHIFT_SECONDS}=await load('arcade/config.ts')
  const {createSim,step,visible}=await load('arcade/sim.ts')
  const {driver}=await load('arcade/balance.ts')
  const visual={...FEATURES.visual}
  const original={...FEATURES}, hashes=[]
  function run(render){
    for(const key in ATMOSPHERE)FEATURES[key]=render
    for(const key in visual)FEATURES.visual[key]=render
    let closeUps=0
    const results=[]
    for(const shift of [1,2,3])for(const seed of [129,75,74,22,7]){
      const data=audit.pair.baseline
      const s=createSim(String(seed),{shift,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
      const act=driver(s,seed%2?'skilled':'sloppy')
      if(render){
        const v=new mock.View(s,1)
        v.setQuality(2)
        v.before=act
        const stop=mock.mount(v,Array.from({length:4},mock.canvas),new mock.cam(),data,{boxes:[]},[])
        const start=performance.now()
        for(let i=1;!s.done&&i<4000;i++)mock.draw(start+i*100)
        closeUps+=v.closeUps
        stop()
        assert(s.done)
      }else while(!s.done){act();step(s)}
      const state=[s.tick,s.schedule,s.saved,s.lost,s.units,s.suffered,s.countered,s.ready,s.pingUntil,s.beds,s.timeline]
      results.push(createHash('sha256').update(JSON.stringify(state)).digest('hex'))
    }
    if(render)assert(closeUps>0,'expected a clutch slowdown')
    return results
  }
  try{
    await test('quality drops only after sustained low frame rate and respects manual selection',()=>{
      const v=new mock.View({},1)
      for(let i=0;i<119;i++)v.monitor(25)
      assert.equal(v.tier,2)
      v.monitor(25);assert.equal(v.tier,1)
      for(let i=0;i<120;i++)v.monitor(25)
      assert.equal(v.tier,0)
      v.setQuality(2);v.monitor(3500);assert.equal(v.tier,2)
    })
    await test('fog conceals caller marks, flashlights and candles with helper, distant ping and searchlight active',()=>{
      const data=audit.pair.baseline
      const s=createSim('74',{shift:3,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
      const call=s.schedule[1]
      s.tick=call.spawnTick+1
      s.patches=[{cell:call.cell,start:s.tick-1,radius:10}]
      s.roads.helper=call.cell
      s.pingUntil=s.tick+1
      s.ping=call.cell
      assert(visible(s,call))
      s.ping=call.cell%128<64?127:0
      assert(!visible(s,call))
      const view=new mock.View(s,1)
      view.renderOnly=true
      const layers=Array.from({length:4},mock.canvas),paint=[]
      for(const op of ['arc','ellipse','fillText','fillRect','lineTo','drawImage']){
        layers[3][op]=(...args)=>paint.push([op,...args.filter(a=>typeof a!=='object')])
      }
      const stop=mock.mount(view,layers,new mock.cam(),data,{boxes:[]},[])
      const now=performance.now()
      mock.draw(now)
      const empty=paint.splice(0)
      s.active=[call]
      mock.draw(now)
      assert.deepEqual(paint.splice(0),empty)
      s.active=[]
      view.tape=[{event:'lost',tick:s.tick-1,cell:call.cell,id:call.id}]
      mock.draw(now)
      assert.deepEqual(paint.splice(0),empty)
      s.patches=[]
      mock.draw(now)
      assert(paint.some(([op,,,radius])=>op==='arc'&&radius===1.3))
      stop()
    })
    await test('anchored zoom and pinch preserve the world coordinate; refit restores the map',()=>{
      const data=audit.pair.baseline
      const s=createSim('74',{shift:3,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
      const v=new mock.View(s,1),cam=new mock.cam(),layers=Array.from({length:4},mock.canvas)
      const stop=mock.mount(v,layers,cam,data,{boxes:[]},[])
      const top=layers[3].canvas,anchor=cam.inverse(680,400)
      let now=performance.now()
      function settle(){
        for(let i=0;i<30;i++)mock.draw(now+=16)
        const p=cam.project(anchor.x,anchor.y)
        assert(Math.hypot(p.x-680,p.y-400)<.01)
      }
      top.onwheel({offsetX:680,offsetY:400,deltaY:-200,preventDefault(){}})
      settle()
      assert(cam.zoom>1)
      top.ondblclick({});assert.equal(cam.zoom,1)
      const finger=(id,x)=>({pointerId:id,offsetX:x,offsetY:400,clientX:x,clientY:400})
      top.onpointerdown(finger(1,580));top.onpointerdown(finger(2,730))
      top.onpointermove(finger(2,780));settle()
      assert(cam.zoom>1)
      stop()
    })
    await test('fog outside the spotlight prevents magnetic capture within snap distance',()=>{
      const data=audit.pair.baseline
      const s=createSim('74',{shift:3,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
      const p=s.schedule[1],u=s.units[1]
      s.active=[p];s.patches=[{cell:p.cell,start:0,radius:10}]
      const v=new mock.View(s,1),cam=new mock.cam(),layers=Array.from({length:4},mock.canvas)
      const stop=mock.mount(v,layers,cam,data,{boxes:[]},[])
      const top=layers[3].canvas
      const point=(cell,dx)=>{
        const {x,y}=cam.project(cell%128+.5+dx,(cell>>7)+.5)
        return {offsetX:x,offsetY:y,pointerId:1}
      }
      const near=point(p.cell,3.2)
      assert(3.2*cam.scale<30)
      top.onpointerdown(point(u.cell,0));top.onpointermove(near);top.onpointerup(near)
      assert.equal(u.target,undefined)
      top.onpointerdown(point(u.cell,0));top.onpointerup(point(p.cell,0))
      assert.equal(u.target,p)
      stop()
    })
    if(process.env.WARD_PROFILE){
      for(const tier of [-1,0,1,2]){
        for(const key in ATMOSPHERE)FEATURES[key]=tier>=0
        const data=audit.pair.baseline
        const s=createSim('74',{shift:3,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
        const v=new mock.View(s,1)
        v.setQuality(tier<0?2:tier)
        v.before=driver(s,'skilled')
        const stop=mock.mount(v,Array.from({length:4},mock.canvas),new mock.cam(),data,{boxes:[]},[])
        const start=performance.now()
        let frames=0
        while(!s.done)mock.draw(start+(++frames)*1000/60)
        console.log('Mock JS ms/frame',tier,((performance.now()-start)/frames).toFixed(3))
        stop()
      }
    }
    await test('record 15 headless hashes with atmosphere disabled',()=>hashes.push(...run(false)))
    await test('real Canvas driver with all effects matches every hash',()=>assert.deepEqual(run(true),hashes))
  }finally{Object.assign(FEATURES.visual,visual);Object.assign(FEATURES,original)}
}
