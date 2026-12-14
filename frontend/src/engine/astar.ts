import type {Point} from '../types/api'
const size=128,area=size*size
const index = ([x,y]: Point) => y * size + x
const distance = ([x,y]: Point, [u,v]: Point) => Math.abs(x-u) + Math.abs(y-v)
export function astar(roads:Float32Array,start:Point,goal:Point,limit:number,closed:readonly [Point,Point][]=[] ) {
  const parent = new Int32Array(area).fill(-1)
  const cost = new Int32Array(area).fill(limit+1)
  // Bucket queue ordered by estimated cost, steps, then x and y.
  const queue = new Map<number,number[]>()
  const visit = (point:Point, steps:number, from:number) => {
    const key=index(point), f=steps+distance(point,goal)
    if(f>limit || steps>=cost[key] || !roads[key]) return
    if(closed.length&&from>=0){
      for(const [a,b] of closed){
        if((index(a)===from&&index(b)===key)||(index(b)===from&&index(a)===key))return
      }
    }
    parent[key]=from
    cost[key]=steps
    const bucket=queue.get(f) ?? []
    bucket.push(steps*area+point[0]*size+point[1])
    queue.set(f,bucket)
  }
  visit(start,0,-1)
  for(let f=distance(start,goal);f<=limit;f++) {
    const bucket=queue.get(f)
    while(bucket?.length) {
      const entry=Math.min(...bucket)
      bucket.splice(bucket.indexOf(entry),1)
      const x=(entry>>7)%size,y=entry%size,key=y*size+x
      if(cost[key]!==entry>>14) continue
      if(key===index(goal)) {
        const path:Point[]=[]
        for(let i=key;i!==-1;i=parent[i]) path.push([i%size,i>>7])
        return path.reverse()
      }
      const g=cost[key]+1
      if(x>0) visit([x-1,y],g,key)
      if(x<127) visit([x+1,y],g,key)
      if(y>0) visit([x,y-1],g,key)
      if(y<127) visit([x,y+1],g,key)
    }
  }
}

