import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'
export async function guard(load,audit,mock){
  const {FEATURES,ATMOSPHERE,SHIFT_SECONDS}=await load('arcade/config.ts')
  const {createSim,step,visible}=await load('arcade/sim.ts')
  const {driver}=await load('arcade/balance.ts')
  const {scenarios}=await load('arcade/scenarios.ts')
  const visual={...FEATURES.visual}
  const original={...FEATURES,render3d:{...FEATURES.render3d}}, hashes=[]
  function run(render){
    FEATURES.render3d.enabled=render
    for(const key in ATMOSPHERE)FEATURES[key]=render
    for(const key in visual)FEATURES.visual[key]=render
    let closeUps=0
    const results=[]
    for(const {id:shift} of scenarios)for(const seed of [129,75,74,22,7]){
      const data=audit.pair.baseline
      const s=createSim(String(seed),{shift,seconds:SHIFT_SECONDS},data.priority_grid,audit.city)
      const act=driver(s,seed%2?'skilled':'sloppy')
      if(render){
        const v=new mock.View(s,1)
        v.three=true
        v.stub={render:()=>0,resize(){},dispose(){},gridToScreen:(x,y)=>camera.project(x,y),screenToGrid:(x,y)=>camera.inverse(x,y)}
        const camera=new mock.cam()
        v.setQuality(2)
        v.before=act
        const stop=mock.mount(v,Array.from({length:4},mock.canvas),camera,data,{boxes:[]},[])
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
      assert.equal(v.glassReady,false)
      const fast=new mock.View({},1)
      for(let i=0;i<124;i++)fast.monitor(16)
      assert.equal(fast.glassReady,false)
      fast.monitor(16);assert.equal(fast.glassReady,true)
      v.setQuality(2);v.monitor(3500);assert.equal(v.tier,2)
    })
    await test('fog conceals caller marks, flashlights and candles with helper, distant ping and searchlight active',async()=>{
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
      view.tape=[] // Isolate relight history from the bridge event consumed by feedback.
      const {mulberry32}=await load('arcade/sim.ts')
      const {QUALITY}=await load('arcade/config.ts')
      const fx=mulberry32(s.seed+':fx')
      for(let n=0;n<QUALITY[2].rain*3+15;n++)fx()
      view.weatherTime=8+fx()*12+.03
      const {monsoon}=await load('arcade/monsoon.ts')
      assert(monsoon(s,new mock.cam())(mock.canvas(),view.weatherTime,2,1,false)>.3)
      s.roads.wet.add(s.units[0].cell)
      s.units[0].lastX=s.units[0].px-1
      const layers=Array.from({length:4},mock.canvas),paint=[]
      for(const op of ['arc','ellipse','fillText','fillRect','lineTo','drawImage']){
        layers[1][op]=layers[3][op]=(...args)=>paint.push([op,...args.filter(a=>typeof a!=='object')])
      }
      // Inspect the offscreen light layer as well as the final overlay.
      const create=document.createElement
      document.createElement=()=>{
        const canvas=create('canvas'),ctx=canvas.getContext('2d')
        ctx.arc=layers[3].arc
        canvas.getContext=()=>ctx
        return canvas
      }
      const stop=mock.mount(view,layers,new mock.cam(),data,{boxes:[]},[])
      document.createElement=create
      // Queue an actual bridge pull-back, then hold sim time constant.
      s.timeline.push({event:'bridge',tick:s.tick,cell:call.cell,id:-1})
      const start=performance.now()
      mock.draw(start+100)
      view.paused=true
      const others=s.active.filter(p=>p.id!==call.id)
      s.active=others
      const now=start+200
      paint.length=0
      mock.draw(now)
      assert.match(layers[3].canvas.parentElement.style.transform,/scale\(0\./)
      assert(!visible(s,call))
      const empty=paint.splice(0)
      s.active=[...others,call]
      mock.draw(now)
      assert.deepEqual(paint.splice(0),empty)
      s.active=others
      view.tape=[{event:'lost',tick:s.tick-1,cell:call.cell,id:call.id}]
      mock.draw(now)
      assert.deepEqual(paint.splice(0),empty)
      s.patches=[]
      mock.draw(now)
      assert(paint.some(([op,,,radius])=>op==='arc'&&radius===1.3))
      stop()
    })
    await test('camera cues settle, respect cooldown and cancel immediately',async()=>{
      const {Choreo}=await load('arcade/choreo.ts')
      const c=new Choreo(0),style={}
      c.paint(style,0);assert.match(style.transform,/scale\(0\./)
      c.cue(500,'saved',65,70);c.paint(style,620)
      assert.equal(style.transformOrigin,'65px 70px')
      c.cancel(style);assert.equal(style.transform,'')
      c.cue(2000,'bridge');c.paint(style,2100);assert.equal(style.transform,'')
      c.cue(6500,'surge');c.paint(style,6620);assert.match(style.transform,/scale\(0\./)
      c.paint(style,7000);assert.equal(style.transform,'')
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
      top.ondblclick({});settle();assert.equal(cam.zoom,1)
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
    await test('record campaign headless hashes with atmosphere disabled',()=>hashes.push(...run(false)))
    await test('real Canvas driver with all effects matches every hash',()=>assert.deepEqual(run(true),hashes))
  }finally{Object.assign(FEATURES.visual,visual);Object.assign(FEATURES,original)}
}
