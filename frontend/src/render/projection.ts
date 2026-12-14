// Orthographic camera. Both positive axes recede down-screen, Z rises vertically.
export const skew = .32, slope = .21, depth = .77
export const worldWidth = 128*(1+skew)+6, worldHeight = 128*(depth+slope)+18
export const projectX = (x:number,y:number) => 3+128*skew+x-skew*y
export const projectY = (x:number,y:number,z=0) => 14+slope*x+depth*y-z

export class Camera {
  width = 1
  height = 1
  zoom = 1
  dx = 0
  dy = 0
  private insetTop=0
  private insetBottom=0
  private side=0
  get usableHeight(){return this.height-this.insetTop-this.insetBottom}
  get usableWidth(){return this.width-2*this.side}
  get scale() { return this.zoom*Math.min(this.usableWidth/worldWidth,this.usableHeight/worldHeight) }
  get left() { return (this.width-worldWidth*this.scale)/2+this.dx }
  get top() { return this.insetTop+(this.usableHeight-worldHeight*this.scale)/2+this.dy }
  resize(width:number,height:number,hudTop=0,hudBottom=0) {
    this.width=width
    this.height=height
    // Reserve HUD space in CSS pixels, including at high device pixel ratios.
    const fit=Math.min(1,height*.8/Math.max(1,hudTop+hudBottom))
    this.insetTop=hudTop*fit
    this.insetBottom=hudBottom*fit
    this.side=hudTop||hudBottom?Math.min(40,width*.06):0
    this.pan(0,0)
  }
  project(x:number,y:number,z=0) {
    return {x:this.left+projectX(x,y)*this.scale,y:this.top+projectY(x,y,z)*this.scale}
  }
  inverse(sx:number,sy:number,z=0) {
    const u=(sx-this.left)/this.scale-projectX(0,0)
    const v=(sy-this.top)/this.scale-projectY(0,0)+z
    const y=(v-slope*u)/(depth+slope*skew)
    return {x:u+skew*y,y}
  }
  pan(x:number,y:number) {
    // Manual drag can bring either edge into the central half of the safe area.
    const mx=Math.max(0,(worldWidth*this.scale-this.usableWidth)/2)+Math.min(this.usableWidth,worldWidth*this.scale)*.32
    const my=Math.max(0,(worldHeight*this.scale-this.usableHeight)/2)+Math.min(this.usableHeight,worldHeight*this.scale)*.32
    this.dx=Math.min(mx,Math.max(-mx,this.dx+x))
    this.dy=Math.min(my,Math.max(-my,this.dy+y))
  }
  reset(){
    this.zoom=1
    this.dx=this.dy=0
  }
  zoomAt(x:number,y:number,factor:number) {
    const anchor=this.inverse(x,y)
    this.zoom=Math.max(1,Math.min(5,this.zoom*factor))
    if(this.zoom===1){this.reset();return}
    const next=this.project(anchor.x,anchor.y)
    this.pan(x-next.x,y-next.y)
  }
}
