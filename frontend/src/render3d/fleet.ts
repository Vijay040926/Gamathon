import {MeshBasicMaterial,MeshStandardMaterial,SpotLight,CanvasTexture,PlaneGeometry,Mesh,AdditiveBlending,ConeGeometry} from 'three'
import {mulberry32,type Sim} from '../arcade/sim'
import {FEATURES,QUALITY} from '../arcade/config'
import type {WorldRenderer3D} from './WorldRenderer3D'
import type {FX} from './world'

const flags=FEATURES.render3d
export function halo(){
  const c=document.createElement('canvas');c.width=c.height=64
  const ctx=c.getContext('2d')!,g=ctx.createRadialGradient(32,32,0,32,32,32)
  g.addColorStop(0,'#ffffffff');g.addColorStop(.5,'#ffffff44');g.addColorStop(1,'#ffffff00')
  ctx.fillStyle=g;ctx.fillRect(0,0,64,64)
  return new CanvasTexture(c)
}
export function fleet(w:WorldRenderer3D,s:Readonly<Sim>,tier:number){
  const random=mulberry32(s.seed+':fx:traffic')
  const solid=w.batch(new MeshStandardMaterial({roughness:.4}),200)
  const lights=w.batch(new MeshBasicMaterial(),180)
  const cars=w.batch(new MeshStandardMaterial(),40)
  // Preserve fleet silhouettes against tall roofs while retaining depth within each model.
  const buildings=w.batch(new MeshStandardMaterial({roughness:.35}),4)
  const crosses=w.batch(new MeshBasicMaterial(),12)
  solid.renderOrder=10;lights.renderOrder=11
  solid.onBeforeRender=()=>w.renderer.clearDepth()
  const routes:number[][]=[]
  for(let i=0;i<QUALITY[tier].traffic;i++){
    const cells=s.roads.cells
    let p=cells[Math.floor(random()*cells.length)]
    const line=[p],step=random()<.5?1:128
    while(s.roads.mask[p-step]&&(step===128||p%128))p-=step
    line[0]=p
    while(s.roads.mask[p+step]&&(step===128||p%128!==127)){p+=step;line.push(p)}
    routes.push(line)
  }
  const progress=Float32Array.from(routes,r=>random()*r.length)
  const heading=new Float32Array(s.units.length)
  const lamps=s.units.map(()=>{
    const pool=new Mesh(new PlaneGeometry(11,5),new MeshBasicMaterial({map:halo(),color:0xffeeaa,transparent:true,opacity:.7,depthWrite:false,blending:AdditiveBlending}))
    pool.rotation.x=-Math.PI/2
    const shadow=new Mesh(new PlaneGeometry(6,4),new MeshBasicMaterial({map:halo(),color:0x00000a,transparent:true,depthWrite:false}))
    shadow.rotation.x=-Math.PI/2
    const cone=tier?new Mesh(new ConeGeometry(1.8,8,12,1,true),new MeshBasicMaterial({map:halo(),color:0xfff8ce,transparent:true,depthWrite:false,opacity:.35,blending:AdditiveBlending})):null
    const spot=tier===2?new SpotLight(0xe8faff,55,17,.42,.7):null
    if(spot)w.scene.add(spot,spot.target)
    if(cone)w.scene.add(cone)
    w.scene.add(pool,shadow)
    return {pool,shadow,cone,spot}
  })
  let x=0,z=0,cos=0,sin=0,a=0,k=1
  function part(glow:boolean,dx:number,h:number,dz:number,l:number,y:number,b:number,color:number){
    const m=glow?lights:solid
    w.place(m,m.count,x+(dx*cos-dz*sin)*k,h*k,z+(dx*sin+dz*cos)*k,l*k,y*k,b*k,color,-a)
  }
  const props=w.batch(new MeshBasicMaterial(),512)
  const batches=[cars,solid,lights,buildings,crosses,props]
  return (state:Readonly<Sim>,f:FX)=>{
    const dt=f.dt/1000
    solid.count=lights.count=cars.count=buildings.count=crosses.count=0
    for(let i=0;i<state.units.length;i++){
      const u=state.units[i]
      x=f.positions[2*i];z=f.positions[2*i+1]
      const p=u.path[u.pathIndex+1]
      if(p!==undefined){
        const angle=Math.atan2((p>>7)-u.py,p%128-u.px)-heading[i]
        heading[i]+=Math.atan2(Math.sin(angle),Math.cos(angle))*(f.reduced?1:1-Math.exp(-dt*22))
      }
      a=heading[i];cos=Math.cos(a);sin=Math.sin(a)
      const center=w.gridToScreen(x,z).x
      k=Math.max(.8,Math.min(3,8/Math.max(1,Math.abs(w.gridToScreen(x+1,z).x-center))))
      part(false,-.55,.99,0,3,1.45,1.86,0xe8faff)
      part(false,1.42,.8,0,1.15,1.05,1.74,0xf5ffff)
      part(false,1.38,1.36,0,1.04,.56,1.7,0x28465c)
      part(true,0,.97,0,4.04,.26,1.9,0xf53149)
      const red=Math.floor(f.time*6+i)%2===0
      for(let side=-1;side<=1;side+=2){
        part(false,1.32,.36,side*.88,.71,.72,.31,0x09101d)
        part(false,-1.27,.36,side*.88,.71,.72,.31,0x09101d)
        part(true,.44,1.91,side*.47,.54,.34,.88,f.reduced?0xc697ee:red===(side>0)?0xff1644:0x259aff)
        part(true,2,.72,side*.55,.1,.24,.34,0xfff4c1)
      }
      part(true,-.85,1.74,0,1,.06,.32,0xe92942)
      part(true,-.85,1.74,0,.32,.06,1,0xe92942)
      const {pool,shadow,cone,spot}=lamps[i]
      pool.scale.x=flags.streaks?1.35:.75;pool.position.set(x+6*cos,.25,z+6*sin);pool.rotation.order='YXZ';pool.rotation.y=-a
      shadow.position.set(x,.04,z);shadow.rotation.order='YXZ';shadow.rotation.y=-a;shadow.scale.setScalar(k)
      if(cone){
        cone.visible=flags.cones;cone.position.set(x+6*cos,.85,z+6*sin)
        cone.rotation.set(0,-a,Math.PI/2,'YXZ')
      }
      if(spot){spot.visible=flags.spots;spot.position.set(x+2*cos,1.6,z+2*sin);spot.target.position.set(x+9*cos,0,z+9*sin)}
    }
    for(const hospital of state.roads.hospitals){
      x=hospital%128+.5;z=(hospital>>7)+.5;a=0;cos=k=1;sin=0
      w.place(buildings,buildings.count,x,1.5,z,5,3,4,hospital===state.offline?0x101528:0x204559)
      const color=hospital===state.offline?0x332436:0x51ffb8
      w.place(crosses,crosses.count,x,3.1,z,3,.16,.82,color);w.place(crosses,crosses.count,x,3.1,z,.82,.16,3,color)
    }
    props.count=0
    const r=state.roads
    if(r.tree>=0){
      const x=r.tree%128+.5,z=(r.tree>>7)+.5
      w.place(props,props.count,x,.64,z,3.8,.77,.7,0x82513b,.68)
      w.place(props,props.count,x+1.2,1,z-.86,2,1.5,1.6,0x326c44,.68)
    }
    if(r.wire>=0){
      const x=r.wire%128+.5,z=(r.wire>>7)+.5
      for(let i=0;i<6;i++){
        const h=f.reduced?1:(f.time*2+i/6)%1
        w.place(props,props.count,x+h*Math.sin(i*4),1+2*h,z+h*Math.cos(i*4),.16,.54,.18,0xffdf66)
      }
    }
    if(state.districts)for(const p of state.districts.debris)if(r.closed.has(p)&&props.count<510){
      w.place(props,props.count,p%128+.5,1,(p>>7)+.5,1.4,1.5,1.35,0x956f60,p*.17)
      w.place(props,props.count,p%128+.8,1.85,(p>>7)+.35,.84,.9,.72,0xb29888,p*.33)
    }
    if(flags.metro)w.place(crosses,crosses.count,60.2,.3,f.reduced?64:(f.time*9)%128,.48,.42,6,0x18eaff)
    if(flags.traffic)for(let i=0;i<routes.length;i++){
      const r=routes[i],n=r.length-1
      if(n<3)continue
      const t=n-Math.abs(progress[i]%(2*n)-n),p=r[0],side=r[1]-p===1
      x=p%128+.5+(side?t:0);z=(p>>7)+.5+(side?0:t)
      let near=0
      for(let j=0;j<f.positions.length;j+=2)near=Math.max(near,1-Math.hypot(x-f.positions[j],z-f.positions[j+1])/9)
      if(state.roads.closed.has(r[Math.round(t)])){progress[i]=0;continue}
      if(!f.reduced)progress[i]+=dt*(2+i%3)*(1-.9*near)
      if(side)z+=near*.5;else x+=near*.5
      w.place(cars,cars.count,x,.31,z,side?1.6:.76,.6,side?.76:1.6,i%2?0xd59543:0x5c99b5)
      if(near&&Math.floor(f.time*4)%2)w.place(lights,lights.count,x,.66,z,.46,.1,.46,0xffaa00)
    }
    for(const m of batches)if(m.count){m.instanceMatrix.needsUpdate=true;m.instanceColor.needsUpdate=true}
  }
}
