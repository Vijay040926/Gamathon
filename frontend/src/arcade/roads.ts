import type {City,Grid} from '../types/api'
import {ROAD,FLOOD_FACTOR} from './config.ts'
export const x=(cell:number)=>cell%128
export const y=(cell:number)=>cell>>7
export const zone=(cell:number)=>x(cell)<64?'tech':'ward14'
export const value=(grid:Grid,c:number)=>grid[y(c)>>2][x(c)>>2]
export const distance=(a:number,b:number)=>Math.abs(x(a)-x(b))+Math.abs(y(a)-y(b))
export type Route={path:number[];cost:number}
export class Roads{
  cells:number[]=[]
  hospitals:number[]=[]
  closed=new Set<number>()
  wet=new Set<number>()
  cache=new Map<number,Route>()
  constructor(city:City){
    city.road_mask.forEach((row,j)=>row.forEach((v,i)=>{if(v)this.cells.push(j*128+i)}))
    // /city has no hospitals. Snap each rectangular district centroid to its nearest road.
    for(const mid of [31.5,95.5]){
      const d=(c:number)=>(x(c)-mid)**2+(y(c)-63.5)**2
      const roads=this.cells.filter(c=>zone(c)===zone(mid))
      this.hospitals.push(roads.reduce((a,b)=>d(a)<=d(b)?a:b))
    }
    for(const c of this.cells)this.mask[c]=1
  }
  mask=new Uint8Array(16384)
  update(closed:number[],wet:number[]){
    for(const c of closed)this.closed.add(c)
    for(const c of wet)this.wet.add(c)
    this.cache.clear()
  }
  // A closure is safe if its neighbours remain connected without the cell.
  canClose(cell:number){
    const near=(c:number)=>[c-1,c+1,c-128,c+128].filter(n=>this.mask[n]&&distance(n,c)===1&&!this.closed.has(n))
    const ends=near(cell)
    if(ends.length<2)return false
    const seen=new Set([cell,ends[0]]),queue=[ends[0]]
    for(const c of queue){
      for(const n of near(c))if(!seen.has(n)){queue.push(n);seen.add(n)}
      if(ends.every(n=>seen.has(n)))return true
    }
    return false
  }
  tree=-1
  wire=-1
  helper=-1
  weight(c:number){return (c===this.wire?ROAD.wireCost:1)*(c===this.helper?1:this.wet.has(c)?1/FLOOD_FACTOR:1)}
  route(start:number,end:number):Route{
    const direct=this.search(start,end,false)
    if(this.tree<0||!direct.path.includes(this.tree))return direct
    const around=this.search(start,end,true)
    return around.cost<direct.cost*ROAD.detour?around:direct
  }
  private search(start:number,end:number,avoid:boolean):Route{
    const key=start*16384+end+(avoid?16384**2:0)
    const hit=this.cache.get(key)
    if(hit)return hit
    const cost=new Map([[start,0]]),prev=new Map<number,number>()
    // Binary heap with lazy deletion. Break ties toward the destination.
    const heap:{cell:number;f:number;g:number}[]=[]
    function push(cell:number,g:number){
      const f=g+distance(cell,end)
      let i=heap.length
      while(i>0){
        const j=(i-1)>>1,p=heap[j]
        if(p.f<f||(p.f===f&&p.g>=g))break
        heap[i]=p;i=j
      }
      heap[i]={cell,f,g}
    }
    push(start,0)
    while(heap.length&&this.mask[end]&&!this.closed.has(end)){
      const {cell:c,g:score}=heap[0],last=heap.pop()!
      if(heap.length){
        let i=0
        while(2*i+1<heap.length){
          let j=2*i+1
          const r=heap[j+1],l=heap[j]
          if(r&&(r.f<l.f||r.f===l.f&&r.g>l.g))j++
          if(heap[j].f>last.f||heap[j].f===last.f&&heap[j].g<=last.g)break
          heap[i]=heap[j];i=j
        }
        heap[i]=last
      }
      if(score!==cost.get(c))continue
      if(c===end){
        const path=[c]
        while(path.at(-1)!==start)path.push(prev.get(path.at(-1)!)!)
        const result={path:path.reverse(),cost:cost.get(c)!}
        if(this.cache.size>=1000)this.cache.clear()
        this.cache.set(key,result)
        return result
      }
      for(const n of [c-1,c+1,c-128,c+128]){
        if((avoid&&n===this.tree)||!this.mask[n]||distance(n,c)!==1||this.closed.has(n))continue
        const g=cost.get(c)!+this.weight(n)
        if(g>=(cost.get(n)??Infinity))continue
        cost.set(n,g);prev.set(n,c)
        push(n,g)
      }
    }
    return {path:[],cost:Infinity}
  }
}
