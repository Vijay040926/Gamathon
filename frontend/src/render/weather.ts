import type { City } from '../types/api'
import type { Trajectory } from '../engine/replay'
import { hash, type Brush } from './city'
import { projectX as X, projectY as Y, slope, depth, skew, worldWidth, worldHeight } from './projection'

export class Weather {
  private rain = new Float32Array(300*3)
  private ripples = new Float32Array(480*3)
  private count = 0
  private water: HTMLCanvasElement[]=[]
  private stage=-1
  private surface=document.createElement('canvas')

  constructor(city:City, data:Trajectory) {
    const levels=[0,1,2].map(step=>{
      const canvas=document.createElement('canvas')
      this.water.push(canvas)
      canvas.width=Math.ceil(worldWidth*4)
      canvas.height=Math.ceil(worldHeight*4)
      const c=canvas.getContext('2d')!
      c.scale(4,4)
      c.transform(1,slope,-skew,depth,X(0,0),Y(0,0)-step*.24)
      return c
    })
    this.surface.width=this.water[0].width
    this.surface.height=this.water[0].height
    for(let i=0;i<this.rain.length;i++) this.rain[i]=hash(i,data.seed)
    for(let y=0;y<128;y++) for(let x=0;x<128;x++) {
      const level=data.flood_grid[y>>2][x>>2]/255
      const wet=level*(1-city.elevation[y][x])
      if(wet<.13) continue
      const band=wet>.52?2:wet>.3?1:0
      for(let step=0;step<=band;step++){
        const tile=levels[step]
        tile.fillStyle=['#1075b6a0','#218de683','#49d4f485'][step]
        tile.fillRect(x,y,1.03,1.03)
        tile.fillStyle='#89e6ff78'
        tile.fillRect(x,y+.88,1,.12)
      }
      const c=levels[band]
      if(!city.road_mask[y][x] || hash(x+7,y+3)>.21 || this.count>=this.ripples.length) continue
      const u=X(x+.5,y+.5), v=Y(x+.5,y+.5)
      this.ripples[this.count++]=u
      this.ripples[this.count++]=v
      this.ripples[this.count++]=hash(x,y)*6.28
      c.fillStyle=x<64?'#95deff55':'#ffc78655'
      c.fillRect(x+.35,y,.22,1.4)
    }
  }

  flood(c:Brush,seconds:number,progress:number,intensity:number) {
    const rise=intensity*(.12+.88*progress)
    if(rise<=0) return
    // Recompose only on a water-level change, including backwards scrubs.
    const stage=Math.min(3,Math.ceil(rise*3))
    if(stage!==this.stage){
      this.stage=stage
      const surface=this.surface.getContext('2d')!
      surface.clearRect(0,0,this.surface.width,this.surface.height)
      for(let i=0;i<stage;i++)surface.drawImage(this.water[i],0,0)
    }
    c.globalAlpha=.25+.75*rise
    c.drawImage(this.surface,0,0,worldWidth,worldHeight)
    c.globalAlpha=rise
    c.strokeStyle='#abe7ff99'
    c.lineWidth=.105
    c.beginPath()
    for(let i=0;i<this.count;i+=3) {
      const pulse=Math.sin(seconds*3+this.ripples[i+2])
      if(pulse<.05) continue
      const x=this.ripples[i],y=this.ripples[i+1]-rise*.28+pulse*.18
      c.moveTo(x-.6*pulse,y)
      c.lineTo(x+.6*pulse,y)
    }
    c.stroke()
    c.globalAlpha=1
  }

  sky(c:Brush,w:number,h:number,seconds:number,intensity:number,reduced=false,noFlash=false) {
    if(intensity<=0) return false
    c.strokeStyle='#b4dfff'
    c.globalAlpha=.32*intensity
    c.lineWidth=.85
    c.beginPath()
    for(let i=0;i<Math.floor(300*intensity)*3;i+=3) {
      const s=this.rain[i+2]+.55
      const y=((this.rain[i]+seconds*s*.94)%1)*(h+22)-16
      const x=this.rain[i+1]*(w+24)-y*.28
      const start=x<0?x+w+24:x
      c.moveTo(start,y)
      c.lineTo(start-3.08*s,y+11*s)
    }
    c.stroke()
    const flash=noFlash?1:(seconds+3.4)%10.7
    if(!reduced && flash<.1 && intensity>.45) {
      c.globalAlpha=(reduced?.035:.28)*(1-flash*10)*intensity
      c.fillStyle='#d9edff'
      c.fillRect(0,0,w,h)
    }
    c.globalAlpha=1
    return flash<.1 && intensity>.45
  }
}
