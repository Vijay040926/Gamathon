import type {City,Grid} from '../types/api'
import {ROAD,FLOOD_FACTOR} from './config.ts'
export const x=(cell:number)=>cell%128
export const y=(cell:number)=>cell>>7
export const zone=(cell:number)=>x(cell)<64?'tech':'ward14'
export const value=(grid:Grid,c:number)=>grid[y(c)>>2][x(c)>>2]
export const distance=(a:number,b:number)=>Math.abs(x(a)-x(b))+Math.abs(y(a)-y(b))
export type Route={path:number[];cost:number;clear?:number}
// Copy on topology changes to preserve already-recorded replay frames.
class Closures extends Set<number>{
  #version=0
  get version(){return this.#version}
  add(p:number){if(!this.has(p))this.#version++;return super.add(p)}
  delete(p:number){const ok=super.delete(p);if(ok)this.#version++;return ok}
  clear(){if(this.size)this.#version++;super.clear()}
  copy(){
    const next=new Closures()
    for(const p of this)next.add(p)
    next.#version=this.#version
    return next
  }
}
export class Roads{
  cells:number[]=[]
  hospitals:number[]=[]
  closed=new Closures()
  get closedSetVersion(){return this.closed.version}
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
  setTree(p:number){
    if(p===this.tree)return
    this.closed=this.closed.copy()
    this.closed.delete(this.tree)
    this.tree=p
    if(p>=0)this.closed.add(p)
    this.cache.clear()
  }
  crossing(a:number,b:number){
    if(a<0||b<0)return -1
    const dx=x(b)-x(a),dy=y(b)-y(a),steps=Math.max(Math.abs(dx),Math.abs(dy))
    for(let i=1;i<=steps;i++){
      const p=Math.round(y(a)+i*dy/steps)*128+Math.round(x(a)+i*dx/steps)
      if(this.closed.has(p))return p
    }
    return -1
  }
  wire=-1
  helper=-1
  weight(c:number){return (c===this.wire?ROAD.wireCost:1)*(c===this.helper?1:this.wet.has(c)?1/FLOOD_FACTOR:1)}
  route(start:number,end:number):Route{
    if(this.closed.has(end))return {path:[],cost:Infinity}
    const around=this.search(start,end,true)
    if(this.tree<0)return around
    // The hypothetical cleared road is only a cost estimate. Never route into the tree.
    const cleared=this.search(start,end,false),at=cleared.path.indexOf(this.tree)
    if(at<=0||around.cost<cleared.cost*ROAD.detour)return around
    return {path:cleared.path.slice(0,at),cost:cleared.cost,clear:this.tree}
  }
  private search(start:number,end:number,avoid:boolean):Route{
    const key=start*16384+end+16384**2*(2*this.closedSetVersion+Number(avoid))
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
        if(!this.mask[n]||distance(n,c)!==1||(this.closed.has(n)&&(avoid||n!==this.tree)))continue
        const g=cost.get(c)!+this.weight(n)
        if(g>=(cost.get(n)??Infinity))continue
        cost.set(n,g);prev.set(n,c)
        push(n,g)
      }
    }
    return {path:[],cost:Infinity}
  }
}
