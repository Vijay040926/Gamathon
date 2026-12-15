// Residual of a critically damped step, 95% settled in 120 ms.
export function residual(ms:number){
  const x=Math.max(0,ms)*.04
  return (1+x)*Math.exp(-x)
}

export class Choreo {
  private at=-Infinity
  private last=-Infinity
  private scale=-.045
  private shift=0
  private origin='50% 50%'

  constructor(start:number){this.at=start}

  cancel(style:CSSStyleDeclaration){
    this.at=-Infinity
    style.transform=''
  }

  cue(now:number,kind:string,x:number,y:number){
    if(now-this.last<6000)return
    this.last=this.at=now
    this.origin=kind==='saved'?x+'px '+y+'px':'50% 50%'
    this.shift=kind==='hijacked'?6:0
    this.scale=this.shift?0:kind==='saved'?.05:-.034
  }

  paint(style:CSSStyleDeclaration,now:number){
    const age=now-this.at
    if(age>450){
      if(style.transform)style.transform=''
      return
    }
    const f=this.last===-Infinity?residual(age):residual(age-160)-residual(age)
    style.transformOrigin=this.origin
    style.transform='translateX('+this.shift*f+'px) scale('+(1+this.scale*f)+')'
  }
}
