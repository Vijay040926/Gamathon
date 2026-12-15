import {viaducts,roadHeight} from './viaducts'
import {WebGLRenderer,Scene,AmbientLight,DirectionalLight,Color,Mesh,PlaneGeometry,MeshStandardMaterial,MeshBasicMaterial,BoxGeometry,CanvasTexture,SRGBColorSpace,RepeatWrapping,InstancedMesh,InstancedBufferAttribute,Object3D} from 'three'
import {FEATURES} from '../arcade/config'
import {hash,type bakeCity} from '../render/city'
import type {Sim} from '../arcade/sim'
import type {Camera} from '../render/projection'
import type {EffectProfile} from '../arcade/profile'
import {atmosphere} from './atmosphere'
import {fleet} from './fleet'
import {Orbit} from './camera'
import {Scale,type WorldRenderer,type FX} from './world'
type Cache=ReturnType<typeof bakeCity>
const flags=FEATURES.render3d
function surface(n:number){
  const canvas=document.createElement('canvas')
  canvas.width=canvas.height=n
  return canvas.getContext('2d')!
}
function ground(s:Readonly<Sim>){
  const g=surface(2048)
  g.scale(16,16);g.fillStyle='#101c2b';g.fillRect(0,0,128,128)
  g.fillStyle='#123853';g.beginPath();g.ellipse(58,85,6,11,0,0,7);g.fill()
  const mask=s.city.road_mask
  for(const i of s.roads.cells){
    const x=i%128,y=i>>7
    g.fillStyle=x<64?'#41526a':'#292839';g.fillRect(x,y,1,1)
    g.fillStyle=x<64?'#1f324a':'#141925'
    if(mask[y][x+1]||mask[y][x-1])g.fillRect(x,y+.08,1,.84)
    if(mask[y+1]?.[x]||mask[y-1]?.[x])g.fillRect(x+.08,y,.84,1)
    g.fillStyle='#83c5dc'
    if(x<64&&mask[y][x+1])g.fillRect(x+.2,y+.48,.42,.06)
    else if(x<64)g.fillRect(x+.48,y+.2,.06,.42)
  }
  g.fillStyle='#408bab';g.fillRect(60,0,.35,128)
  const map=new CanvasTexture(g.canvas);map.colorSpace=SRGBColorSpace
  return map
}
type Shader={vertexShader:string;fragmentShader:string;uniforms:Record<string,{value:number}>}
export function barrierCells(s:Readonly<Sim>){return s.roads.closed}
export class WorldRenderer3D implements WorldRenderer {
  orbit=new Orbit()
  scale=new Scale()
  canvas=document.createElement('canvas')
  scene=new Scene()
  moon=new DirectionalLight(0xabcfff,2.1)
  ambient=new AmbientLight(0x99bbff,1)
  renderer:InstanceType<typeof WebGLRenderer>
  private tile=new Object3D()
  private color=new Color()
  private walls:InstanceType<typeof InstancedMesh>
  private barriers:InstanceType<typeof InstancedMesh>
  private flood:InstanceType<typeof InstancedMesh>
  private wetSet?:ReadonlySet<number>
  private wet=-1
  private version=-1
  private index=0
  private now={value:0}
  private power={value:0}
  private voltage={value:1}
  private windows={value:1}
  private weather:ReturnType<typeof atmosphere>
  private vehicles:ReturnType<typeof fleet>
  private boxes:Cache['boxes']
  private tier:number
  private cam:Camera
  private ratio=0
  profile?:EffectProfile
  lost=false
  private lose=(e:Event)=>{e.preventDefault();this.lost=true}
  constructor(top:HTMLCanvasElement,s:Readonly<Sim>,cache:Cache,cam:Camera,tier:number){
    this.tier=tier;this.cam=cam;this.boxes=cache.boxes
    const options={alpha:false,antialias:tier===2,powerPreference:'high-performance' as const}
    const context=this.canvas.getContext('webgl2',options)
    if(!context)throw Error('WebGL2 unavailable')
    this.renderer=new WebGLRenderer({...options,context,canvas:this.canvas})
    this.canvas.addEventListener('webglcontextlost',this.lose)
    this.canvas.addEventListener('webglcontextrestored',this.lose)
    this.renderer.info.autoReset=false
    this.canvas.style.pointerEvents='none'
    this.scene.background=new Color(0x050e1e)
    this.moon.position.set(-80,130,100)
    this.scene.add(this.moon,this.ambient)
    const base=new Mesh(new PlaneGeometry(128,128),new MeshStandardMaterial({map:ground(s),roughness:.24,metalness:.25}))
    base.position.set(64,0,64);base.rotation.x=-Math.PI/2;base.receiveShadow=true
    this.scene.add(base)
    viaducts(this)
    const lights=surface(128)
    lights.fillStyle='white'
    for(let i=0;i<8;i++)for(let j=0;j<8;j++)if(hash(i,j)>.36)lights.fillRect(16*i+3,16*j+4,10,7)
    const wall=new MeshStandardMaterial({roughness:.42,emissiveMap:new CanvasTexture(lights.canvas)})
    wall.onBeforeCompile=(shader:Shader)=>{
      Object.assign(shader.uniforms,{clock:this.now,power:this.power,voltage:this.voltage,windows:this.windows})
      shader.vertexShader='attribute vec3 lamp; varying vec3 glow; uniform float power,clock,windows,voltage;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      float fade=smoothstep(0.,1.5,clock-lamp.y);
      float gain=mix(lamp.x,1.,fade)*(lamp.z==power?.06:voltage);
      glow=windows*step(abs(normal.y),0.1)*gain*(lamp.z<0.&&lamp.x<.78?vec3(.16,.75,1.):vec3(1.,.39,.08));`)
      shader.fragmentShader='varying vec3 glow;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>','totalEmissiveRadiance=glow*texture2D(emissiveMap,vEmissiveMapUv).rgb;')
    }
    this.walls=this.batch(wall,this.boxes.length)
    this.walls.castShadow=this.walls.receiveShadow=true
    const lamp=new InstancedBufferAttribute(new Float32Array(this.boxes.length*3),3)
    this.walls.geometry.setAttribute('lamp',lamp)
    this.boxes.forEach(({x,y,z,w,d,top},i)=>{
      const v=hash(x,y),tech=x<64
      lamp.setXYZ(i,tech?.25+v*.65:v>.89?.32:.005,1e8,tech?-1:1)
      const scale=tech?1.65:1.08
      this.place(this.walls,i,x+w/2,scale*(z+top)/2,y+d/2,w,scale*(top-z),d,tech?v>.5?0x295277:0x22416a:v>.5?0x302439:0x211e30)
    })
    const stripe=surface(64);stripe.fillStyle='#ff382c';stripe.fillRect(0,0,64,64);stripe.fillStyle='white'
    for(let i=-64;i<64;i+=32){stripe.beginPath();stripe.moveTo(i,0);stripe.lineTo(i+14,0);stripe.lineTo(i+78,64);stripe.lineTo(i+64,64);stripe.fill()}
    this.barriers=this.batch(new MeshBasicMaterial({map:new CanvasTexture(stripe.canvas)}),16384)
    const rip=surface(64)
    for(let j=0;j<64;j++){rip.fillStyle='rgb(128,'+(128+Math.round(50*Math.sin(j*Math.PI/8)))+',255)';rip.fillRect(0,j,64,1)}
    const normalMap=new CanvasTexture(rip.canvas);normalMap.wrapT=RepeatWrapping
    this.flood=this.batch(new MeshStandardMaterial({color:0x2eb6ec,normalMap,transparent:true,opacity:.62,roughness:.15,depthWrite:false}),16384)
    this.weather=atmosphere(this,s,tier,cache.lamps)
    this.vehicles=fleet(this,s,tier)
    if(!matchMedia("(prefers-reduced-motion: reduce)").matches&&s.tick===0)this.orbit.pitch=64
    this.resize()
    top.before(this.canvas)
  }
  batch(material:InstanceType<typeof MeshBasicMaterial>,max:number){
    const m=new InstancedMesh(new BoxGeometry(),material,max)
    m.frustumCulled=false;m.count=0;this.scene.add(m);return m
  }
  place(m:InstanceType<typeof InstancedMesh>,i:number,x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0){
    this.tile.position.set(x,y,z);this.tile.scale.set(w,h,d);this.tile.rotation.y=angle;this.tile.updateMatrix()
    m.setMatrixAt(i,this.tile.matrix);m.setColorAt(i,this.color.setHex(color));m.count=i+1
  }
  resize(){
    const {width,height}=this.cam
    this.orbit.resize(width,height)
    this.ratio=this.scale.value
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,1+.25*this.tier)*this.ratio)
    this.renderer.setSize(width,height,false)
  }
  gridToScreen(x:number,y:number,z=0){return this.orbit.project(x,y,z)}
  screenToGrid(x:number,y:number){return this.orbit.inverse(x,y)}
  render(s:Readonly<Sim>,_cam:Camera,fx:FX){
    this.renderer.info.reset()
    this.profile?.begin()
    if(this.ratio!==this.scale.value)this.resize()
    this.now.value+=fx.dt/1000
    this.windows.value=Number(flags.windows)
    this.power.value=flags.brownouts&&s.offline>=0?(s.offline%128<64?-1:1):0
    this.voltage.value=flags.brownouts&&s.temporary?.wet.length?(fx.reduced?.5:.47+.24*Math.sin(13*fx.time)):1
    const lamp=this.walls.geometry.attributes.lamp
    while(this.index<s.timeline.length){
      const e=s.timeline[this.index++]
      if(e.event!=='saved')continue
      const cell=s.schedule[e.id]?.cell??e.cell
      for(let i=0;i<this.boxes.length;i++){
        const b=this.boxes[i]
        if(lamp.getY(i)>1e7&&Math.hypot(b.x-cell%128,b.y-(cell>>7))<9)lamp.setY(i,this.now.value-(fx.reduced?2:0))
      }
      lamp.needsUpdate=true
    }
    const r=s.roads
    if(this.version!==r.closedSetVersion){
      this.version=r.closedSetVersion
      this.barriers.count=0
      for(const p of barrierCells(s)){
        const tree=p===r.tree,debris=s.districts?.debris.includes(p)
        this.place(this.barriers,this.barriers.count,p%128+.5,.67+roadHeight(p%128+.5,(p>>7)+.5),(p>>7)+.5,tree?2:1.05,tree?.7:1.35,debris?1:.85,tree?0x458037:debris?0xb39a88:p===r.wire?0xffff00:0xffffff,tree?.6:0)
      }
      this.barriers.instanceMatrix.needsUpdate=true
      if(this.barriers.instanceColor)this.barriers.instanceColor.needsUpdate=true
    }
    this.flood.visible=flags.water
    this.flood.material.normalMap.offset.y=fx.reduced?0:fx.time*.2
    if(this.wet!==r.wet.size||this.wetSet!==r.wet){
      this.wetSet=r.wet;this.wet=r.wet.size;this.flood.count=0
      for(const p of r.wet)this.place(this.flood,this.flood.count,p%128+.5,.1,(p>>7)+.5,1,.18,1,0xffffff)
      this.flood.instanceMatrix.needsUpdate=true
      if(this.flood.instanceColor)this.flood.instanceColor.needsUpdate=true
    }
    this.profile?.mark("city uploads")
    const flash=this.weather(s,fx)
    this.profile?.mark("atmosphere")
    this.vehicles(s,fx)
    this.profile?.mark("fleet")
    this.renderer.render(this.scene,this.orbit.lens)
    this.profile?.mark("WebGL draw")
    return flash
  }
  dispose(){
    this.canvas.removeEventListener('webglcontextlost',this.lose)
    this.canvas.removeEventListener('webglcontextrestored',this.lose)
    this.canvas.remove()
    this.scene.traverse((m:InstanceType<typeof Mesh>)=>{
      m.geometry?.dispose()
      if(m.material){
        for(const t of [m.material.map,m.material.normalMap,m.material.emissiveMap])t?.dispose()
        m.material.dispose()
      }
      if(m.isInstancedMesh)m.dispose()
    })
    this.moon.shadow.dispose()
    this.renderer.dispose();this.renderer.forceContextLoss()
  }
}
