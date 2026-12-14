import { priorityView } from '../render/lens.ts'
import type { City, Grid, Policy } from '../types/api'
import { projectX,projectY,depth,slope,skew,worldWidth,worldHeight } from '../render/projection'

// Estimate relative dispatch priority from the 4x4 pooled unpatched grid.
// Reserve affects route assignment, not the priority layer. No SLA is predicted.
export function preview(city:City,grid:Grid,patch:Policy) {
  const source=priorityView(grid)
  if(!source)return
  const canvas=document.createElement('canvas')
  canvas.width=Math.ceil(worldWidth*6)
  canvas.height=Math.ceil(worldHeight*6)
  const c=canvas.getContext('2d')!
  c.scale(6,6)
  c.transform(1,slope,-skew,depth,projectX(0,0),projectY(0,0))
  const split=city.zones[1].columns[0]
  for(let y=0;y<128;y+=4) for(let x=0;x<128;x+=4){
    let gis=0
    for(let i=0;i<16;i++) gis+=city.gis_density[y+(i>>2)][x+i%4]/16
    const byte=source.at(x+2,y+2)
    if(byte===null)continue
    const score=byte/255/(1-patch.gis_weight_dampener*.8*(1-gis))
    const adjusted=Math.min(1,Math.max(score,gis<.5?patch.unmapped_priority_floor:0))
    c.fillStyle=x<split?'#00e5ff':'#ffac4d'
    c.globalAlpha=.035+adjusted*.42
    c.fillRect(x,y,3.88,3.88)
  }
  c.globalAlpha=.9
  c.strokeStyle='#ffc06d'
  c.lineWidth=.34
  c.setLineDash([1.5,1])
  c.strokeRect(split,0,128-split,128)
  return canvas
}
