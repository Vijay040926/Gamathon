import { projectX, projectY, depth, slope, skew } from './projection.ts'

// Both producers send nested byte rows. Flat input has no metadata, so
// accept only square row-major buffers within the 128-cell world.
export function priorityView(raw:unknown) {
  if(!Array.isArray(raw)||!raw.length||raw.length>128*128)return null
  const nested=raw.some(Array.isArray)
  const height=nested?raw.length:Math.sqrt(raw.length)
  if(!Number.isInteger(height)||height>128)return null
  const width=nested?raw.find(Array.isArray)!.length:height
  if(!width||width>128||nested&&raw.some(row=>!Array.isArray(row)||row.length!==width))return null
  const at=(x:number,y:number)=>{
    const col=Math.floor(x*width/128),row=Math.floor(y*height/128)
    const v=nested?raw[row]?.[col]:raw[row*width+col]
    return typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=255?v:null
  }
  return {width,height,at}
}

// One texel per prediction. Bilinear sampling supplies the halo without
// running a separate shadow filter over the projected canvas for every cell.
export function lensTexture(raw:unknown){
  const grid=priorityView(raw)
  if(!grid)return null
  const layer=document.createElement('canvas')
  layer.width=grid.width
  layer.height=grid.height
  const c=layer.getContext('2d')
  if(!c)return null
  const pixels=c.createImageData(grid.width,grid.height)
  let valid=false
  for(let y=0;y<grid.height;y++)for(let x=0;x<grid.width;x++){
    const byte=grid.at((x+.5)*128/grid.width,(y+.5)*128/grid.height)
    if(byte===null)continue
    valid=true
    const v=byte/255,i=4*(y*grid.width+x)
    pixels.data[i]=2+220*Math.pow(v,5)
    pixels.data[i+1]=6+249*v*v
    pixels.data[i+2]=18+237*Math.min(1,v*1.5)
    pixels.data[i+3]=206
  }
  if(!valid)return null
  c.putImageData(pixels,0,0)
  return layer
}

export function drawLens(ctx:CanvasRenderingContext2D,texture:HTMLCanvasElement){
  ctx.save()
  try{
    ctx.transform(1,slope,-skew,depth,projectX(0,0),projectY(0,0))
    ctx.imageSmoothingEnabled=true
    ctx.drawImage(texture,0,0,128,128)
    ctx.globalAlpha=.32
    ctx.imageSmoothingEnabled=false
    ctx.globalCompositeOperation='lighter'
    ctx.drawImage(texture,0,0,128,128)
  }finally{ctx.restore()}
}

export function missingTexture(raw:unknown){
  const view=priorityView(raw)
  if(!view)return null
  const layer=document.createElement('canvas')
  layer.width=layer.height=512
  const c=layer.getContext('2d')
  if(!c)return null
  const w=512/view.width,h=512/view.height
  for(let y=0;y<view.height;y++)for(let x=0;x<view.width;x++){
    const value=view.at((x+.5)*w/4,(y+.5)*h/4)
    if(value===255)continue
    c.fillStyle='#450627aa'
    c.fillRect(x*w,y*h,w,h)
    c.strokeStyle='#ff9b56';c.lineWidth=2
    c.beginPath();c.moveTo(x*w,(y+1)*h);c.lineTo((x+1)*w,y*h);c.stroke()
  }
  return layer
}
