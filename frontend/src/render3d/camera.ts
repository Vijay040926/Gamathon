import {PerspectiveCamera,Vector3,Raycaster,Vector2,Plane} from 'three'
const rad=Math.PI/180
const limit=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x))
export class Orbit {
  lens=new PerspectiveCamera(35,1,.2,1800)
  yaw=14
  pitch=52
  x=64;y=64
  width=1;height=1
  zoom=1
  private point=new Vector3()
  private screen=new Vector2()
  private ray=new Raycaster()
  private floor=new Plane(new Vector3(0,1,0),0)
  private hit={x:0,y:0}
  private projected={x:0,y:0}
  private targetYaw=14
  private targetPitch=52
  private velocity=[0,0]
  resize(w:number,h:number){
    this.width=w;this.height=h;this.lens.aspect=w/h;this.lens.updateProjectionMatrix();this.update()
  }
  rotate(dx:number,dy:number){
    this.targetYaw=limit(this.targetYaw+dx,-60,60)
    this.targetPitch=limit(this.targetPitch+dy,35,65)
  }
  tick(dt:number,reduced:boolean){
    const k=(reduced?100:40),t=dt/1000,f=Math.exp(-k*t)
    for(let i=0;i<2;i++){
      const key=i?'pitch':'yaw',end=i?this.targetPitch:this.targetYaw
      const d=this[key]-end,v=this.velocity[i]+d*k
      this[key]=end+(d+t*v)*f
      this.velocity[i]=(this.velocity[i]-k*t*v)*f
    }
    this.update()
  }
  update(){
    const a=this.yaw*rad,p=this.pitch*rad
    const r=64*(Math.abs(Math.sin(a))+Math.abs(Math.cos(a)))
    const requested=(r*Math.max(1/this.lens.aspect,Math.sin(p))/Math.tan(17.5*rad)+r*Math.cos(p)+12)/this.zoom
    // Keep the entire board in front of the eye. Use optical zoom for the last stretch.
    const distance=Math.max(requested,(r+Math.abs(this.x-64)+Math.abs(this.y-64))*Math.cos(p)+14)
    this.lens.zoom=distance/requested
    this.lens.updateProjectionMatrix()
    this.lens.position.set(this.x-distance*Math.cos(p)*Math.sin(a),distance*Math.sin(p),this.y+distance*Math.cos(p)*Math.cos(a))
    this.lens.lookAt(this.x,0,this.y);this.lens.updateMatrixWorld()
  }
  project(x:number,y:number,z=0){
    const p=this.point.set(x,z,y).project(this.lens)
    this.projected.x=(1+p.x)*this.width/2;this.projected.y=(1-p.y)*this.height/2
    return this.projected
  }
  inverse(x:number,y:number){
    this.ray.setFromCamera(this.screen.set(2*x/this.width-1,1-2*y/this.height),this.lens)
    this.ray.ray.intersectPlane(this.floor,this.point)
    this.hit.x=this.point.x;this.hit.y=this.point.z
    return this.hit
  }
  move(a:number,b:number,c:number,d:number,zoom=this.zoom){
    const {x,y}=this.inverse(a,b)
    this.zoom=zoom;this.update()
    const next=this.inverse(c,d)
    this.x=limit(this.x+x-next.x,0,128);this.y=limit(this.y+y-next.y,0,128);this.update()
  }
  reset(){
    this.x=this.y=64;this.zoom=1;this.targetYaw=14;this.targetPitch=52;this.update()
  }
}
