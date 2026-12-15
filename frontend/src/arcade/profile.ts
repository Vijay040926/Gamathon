// CPU submission time only. The lab snapshots these counters twice per second.
const effects=['city uploads','fleet','atmosphere','WebGL draw','wetLight','lightbarBloom','metroPulse','windowGlow','rainLayers','splashRings','ripples','skylineLightning','cameraChoreo','relight','light layer'] as const
export class EffectProfile {
  private totals=new Float64Array(effects.length)
  private start=0
  frames=0
  reset(){this.frames=0;this.totals.fill(0)}
  begin(){this.start=performance.now()}
  mark(key:typeof effects[number]){
    const end=performance.now()
    this.totals[effects.indexOf(key)]+=end-this.start
    this.start=end
  }
  snapshot(){
    return effects.map((name,i)=>({name,ms:this.totals[i]/Math.max(1,this.frames)}))
  }
}
