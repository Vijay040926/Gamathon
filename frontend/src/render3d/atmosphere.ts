import {LineSegments,BufferGeometry,Float32BufferAttribute,ShaderMaterial,AdditiveBlending,FogExp2,InstancedMesh,RingGeometry,PlaneGeometry,MeshBasicMaterial,Object3D} from 'three'
import {halo} from './fleet'
import type {WorldRenderer3D} from './WorldRenderer3D'
import {FEATURES,QUALITY} from '../arcade/config'
import {mulberry32,type Sim} from '../arcade/sim'
import type {FX} from './world'
const flags=FEATURES.render3d
export function atmosphere(w:WorldRenderer3D,s:Readonly<Sim>,tier:number,lamps:number[]){
  const rng=mulberry32(s.seed+':fx:sky'),n=QUALITY[tier].rain*3
  const positions=new Float32Array(6*n),tips=new Float32Array(n*2)
  for(let i=0;i<n;i++){
    const x=rng()*180,z=rng()*180,h=rng()*45+i%3*45
    for(let j=i*2;j<i*2+2;j++){positions[j*3]=x;positions[j*3+1]=h;positions[j*3+2]=z;tips[j]=j%2}
  }
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3))
  geometry.setAttribute('tip',new Float32BufferAttribute(tips,1))
  const time={value:0},strength={value:0},center={value:w.orbit.lens.position}
  const rain=new LineSegments(geometry,new ShaderMaterial({
    uniforms:{time,strength,center},transparent:true,blending:AdditiveBlending,depthWrite:false,
    vertexShader:`uniform float time; uniform vec3 center; attribute float tip; varying float farLayer;
    void main(){
      float layer=floor(position.y/45.);
      float wind=7.+2.*sin(time*.9);
      vec3 p=position;
      p.y=mod(p.y-time*(32.+layer*5.),45.)+tip*2.;
      p.x=mod(p.x+time*7.+sin(time*.9)*2.-tip*wind*.06,180.)-90.;
      p.z-=90.;
      float d=(layer+.5)*.22;
      p+=mix(vec3(64.,0.,64.),center,d);
      farLayer=layer;
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    }`,
    fragmentShader:`uniform float strength;varying float farLayer;
      void main(){gl_FragColor=vec4(.55,.78,1.,strength*(.38-.07*farLayer));}`
  }))
  rain.frustumCulled=false;w.scene.add(rain)
  const fog=new FogExp2(0x0b1b33,.0015)
  const count=QUALITY[tier].rings*3
  const rings=new InstancedMesh(new RingGeometry(.85,1,14),new MeshBasicMaterial({transparent:true,opacity:.42,color:0x72dfff,depthWrite:false}),count+12)
  rings.frustumCulled=false;w.scene.add(rings)
  const tile=new Object3D()
  tile.rotation.x=-Math.PI/2
  function ripple(x:number,z:number,r:number){
    tile.position.set(x,.28,z);tile.scale.setScalar(r);tile.updateMatrix()
    rings.setMatrixAt(rings.count++,tile.matrix)
  }
  const streaks=new InstancedMesh(new PlaneGeometry(1.2,6),new MeshBasicMaterial({color:0x62ccff,map:halo(),blending:AdditiveBlending,transparent:true,opacity:.48,depthWrite:false}),QUALITY[tier].lamps)
  streaks.count=Math.min(lamps.length,QUALITY[tier].lamps)
  tile.scale.setScalar(1)
  for(let i=0;i<streaks.count;i++){
    const p=lamps[Math.floor(lamps.length*i/streaks.count)]
    tile.position.set(p%128+.5,.05,(p>>7)+.5);tile.updateMatrix();streaks.setMatrixAt(i,tile.matrix)
  }
  const spray=w.batch(new MeshBasicMaterial({transparent:true,opacity:.65}),24)
  w.scene.add(streaks)
  const moon=w.moon,shadow=moon.shadow
  const size=tier===2?2048:1024
  shadow.mapSize.set(size,size)
  Object.assign(shadow.camera,{left:-105,right:105,top:105,bottom:-105,near:1,far:390})
  shadow.camera.updateProjectionMatrix()
  shadow.normalBias=.12;shadow.bias=-.0003
  moon.target.position.set(64,0,64);w.scene.add(moon.target)
  w.renderer.shadowMap.autoUpdate=false
  let next=0,start=-100,previous=0,prior=-1
  return (state:Readonly<Sim>,fx:FX)=>{
    const t=fx.time
    if(!next||t<prior){next=t+8+12*rng();start=-100}
    prior=t
    if(t>=next){start=t;next=t+8+12*rng()}
    const age=t-start
    const flash=flags.lightning&&age>=0?(fx.reduced?age<.3?.16*Math.sin(Math.PI*age/.3):0:age<.045?1:age>=.07&&age<.12?.65:0):0
    const shadows=flags.shadows&&tier>0
    const swing=shadows&&!fx.reduced?flash:0
    if(shadows!==moon.castShadow||previous!==swing){
      w.renderer.shadowMap.enabled=moon.castShadow=shadows
      w.renderer.shadowMap.needsUpdate=shadows
      previous=swing
    }
    moon.position.set(-35+210*swing,132,110-75*swing)
    moon.intensity=2.1+flash*6
    w.ambient.intensity=1+flash*2
    w.scene.background.setRGB(.002+.18*flash,.005+.25*flash,.013+.38*flash)
    w.scene.fog=flags.fog?fog:null
    fog.density=(.00055+fx.intensity*.0007)/Math.max(1,1/w.orbit.lens.aspect)
    center.value=w.orbit.lens.position
    time.value=t*(fx.reduced?.3:1);strength.value=fx.intensity*(fx.reduced?.25:.8)
    rain.visible=flags.rain
    streaks.visible=flags.streaks&&state.offline!==state.roads.hospitals[0]
    spray.count=0; rings.count=0
    if(!fx.reduced&&flags.splashes){
      for(let i=0;i<count*fx.intensity;i++){
        const cycle=t*1.55+i*.618,v=cycle%1
        const p=state.roads.cells[(Math.floor(cycle)*379+i*349)%state.roads.cells.length]
        ripple(p%128+.5,(p>>7)+.5,.16+v*.8)
      }
      for(let i=0;i<state.units.length;i++){
        const u=state.units[i]
        if(!state.roads.wet.has(u.cell)||(u.px===u.lastX&&u.py===u.lastY))continue
        const dx=Math.cos(fx.headings[i]),dz=Math.sin(fx.headings[i])
        for(let j=0;j<4;j++){
          const a=(t*2+j*.25)%1
          for(let d=-1;d<=1;d+=2)w.place(spray,spray.count,fx.positions[2*i]-a*(3*dx+2*d*dz),a*(1-a)*6,fx.positions[2*i+1]-a*(3*dz-2*d*dx),.18,.25,.18,0x8de3ff)
          ripple(fx.positions[2*i]-dx*a*4,fx.positions[2*i+1]-dz*a*4,.2+a*1.7)
        }
      }
    }
    if(spray.count){spray.instanceMatrix.needsUpdate=true;spray.instanceColor.needsUpdate=true}
    rings.instanceMatrix.needsUpdate=true
    return flash
  }
}
