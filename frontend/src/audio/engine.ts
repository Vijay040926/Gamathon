// No AudioContext or playback until BEGIN AUDIT calls start() in a user gesture.
class Soundscape {
  private ctx?: AudioContext
  private master?: GainNode
  private noise?: AudioBuffer
  private rain?: GainNode
  private units: {pan:StereoPannerNode;level:GainNode;siren:OscillatorNode}[]=[]
  private muted=false
  private lastFlat=-10
  private lastChime=-10
  private lastTick=-10
  private lastThunder=-10

  async start() {
    if(this.ctx) return true
    try {
      const c=this.ctx=new AudioContext()
      const master=this.master=c.createGain()
      master.gain.value=this.muted?0:.42
      master.connect(c.destination)
      const noise=this.noise=c.createBuffer(1,4*c.sampleRate,c.sampleRate)
      const samples=noise.getChannelData(0)
      for(let i=0;i<samples.length;i++) samples[i]=Math.random()*2-1
      const rain=this.rain=c.createGain()
      rain.gain.value=0
      const filter=c.createBiquadFilter()
      filter.type='bandpass'
      filter.frequency.value=3700
      filter.Q.value=.55
      const bed=c.createBufferSource()
      bed.buffer=noise
      bed.loop=true
      bed.connect(filter).connect(rain).connect(master)
      bed.start()
      for(let n=0;n<6;n++){
        const siren=c.createOscillator(), lfo=c.createOscillator(), sweep=c.createGain()
        const pan=c.createStereoPanner(),level=c.createGain()
        level.gain.value=0
        siren.frequency.value=715+n*38
        sweep.gain.value=190
        lfo.frequency.value=.44+n*.075
        lfo.connect(sweep).connect(siren.frequency)
        siren.connect(level).connect(pan).connect(master)
        this.units.push({pan,level,siren})
        lfo.start()
        siren.start()
      }
      await c.resume()
      if(c.state!=='running') throw Error('Audio unavailable')
      return true
    } catch {
      this.ctx?.close().catch(()=>{})
      this.ctx=undefined
      this.master=undefined
      this.units=[]
      return false
    }
  }

  private ducked=false
  freeze(on:boolean){
    this.ducked=on
    this.mute(this.muted)
    if(on){this.tone(760,.25,.2);this.tone(240,.3,.5,.09)}
  }
  mute(value:boolean) {
    this.muted=value
    if(this.ctx&&this.master) this.master.gain.setTargetAtTime(value?0:this.ducked?.15:.42,this.ctx.currentTime,.018)
  }
  private wetUntil=0
  countdown(){this.tone(820,.075,.08,0,'triangle')}
  rotor(){this.tone(54,.035,.13,0,'triangle')}
  weather(intensity:number) {
    if(this.ctx&&this.rain) this.rain.gain.setTargetAtTime((this.ctx.currentTime<this.wetUntil?.075:.17)*intensity,this.ctx.currentTime,.22)
  }
  siren(id:number,x:number,y:number,moving:boolean,pitch=1) {
    const u=this.units[id], c=this.ctx
    if(!c||!u) return
    const t=c.currentTime
    u.siren.detune.setTargetAtTime(1200*Math.log2(pitch),t,.09)
    u.pan.pan.setTargetAtTime(Math.min(1,Math.max(-1,x)),t,.07)
    u.level.gain.setTargetAtTime(moving?.064/(1+3*(x*x+y*y)):0,t,.07)
  }
  quietFleet() {
    for(let n=0;n<this.units.length;n++) this.siren(n,0,0,false)
  }
  private tone(hz:number,volume:number,duration:number,delay=0,type:OscillatorType='sine') {
    const c=this.ctx
    if(!c||!this.master||this.muted) return
    const t=c.currentTime+delay,o=c.createOscillator(),g=c.createGain()
    o.type=type
    o.frequency.value=hz
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(volume,t+.006)
    if(hz===985) g.gain.setValueAtTime(volume,t+duration*.88)
    g.gain.exponentialRampToValueAtTime(.0001,t+duration)
    o.connect(g).connect(this.master)
    o.start(t)
    o.stop(t+duration+.01)
  }
  private burst(hz:number,volume:number,seconds:number,radio=false) {
    const c=this.ctx
    if(!c||!this.master||!this.noise||this.muted) return
    const t=c.currentTime,b=c.createBufferSource(),f=c.createBiquadFilter(),g=c.createGain()
    b.buffer=this.noise
    b.loop=true
    f.type=radio?'bandpass':'lowpass'
    f.frequency.value=hz
    g.gain.setValueAtTime(0,t)
    g.gain.linearRampToValueAtTime(volume,t+.009)
    g.gain.exponentialRampToValueAtTime(.0001,t+seconds)
    b.connect(f).connect(g).connect(this.master)
    b.start(t,Math.random()*2)
    b.stop(t+seconds+.01)
  }
  thunder(distance?:number) {
    if(!this.ctx||this.ctx.currentTime-this.lastThunder<1) return
    this.lastThunder=this.ctx.currentTime
    if(distance!==undefined){
      this.wetUntil=this.ctx.currentTime+1.45
      this.burst(265-135*distance,2.4-1.25*distance,4)
      this.burst(720-370*distance,.4-.25*distance,.8)
      return
    }
    this.burst(170,2.5,4.8)
    this.burst(650,.44,.7)
  }
  blip(code:number){this.tone(580+code*2,.012,.026,0,'triangle')}
  honk(volume=.035){this.tone(345,volume,.14,0,'triangle');this.tone(435,volume,.12)}
  splash(){this.burst(1250,.085,.24)}
  unload(){this.burst(740,.25,.19);this.tone(330,.12,.22,.03,'triangle')}
  batteryLow(){this.tone(560,.12,.13);this.tone(280,.16,.21,.14)}
  alarm(){this.tone(880,.13,.18,0,'square');this.tone(490,.15,.17,.14,'square');this.tone(880,.13,.18,.32,'square')}
  sting(){this.tone(420,.15,.34);this.tone(820,.13,.29,.16);this.tone(420,.1,.26,.32)}
  combo(n:number){this.tone(520*Math.pow(2,Math.min(n,8)/8),.14,.24)}
  sonar(){this.tone(690,.08,.68)}
  pin(){this.tone(1260,.22,.43);this.tone(1260,.065,.28,.14)}
  clunk(){this.tone(82,.18,.19,0,'square');this.burst(2400,.52,.11)}
  detent(){
    if(!this.ctx||this.ctx.currentTime-this.lastTick<.04) return
    this.lastTick=this.ctx.currentTime
    this.tone(940,.09,.032,0,'triangle')
    this.burst(3500,.19,.034)
  }
  crackle(){this.burst(2200,.45,.16,true)}
  flatline(){
    // All missed calls can expire on one tick. Sound that deadline once.
    if(!this.ctx||this.ctx.currentTime-this.lastFlat<.7) return
    this.lastFlat=this.ctx.currentTime
    this.tone(985,.135,.72)
  }
  success(streak=1){
    if(!this.ctx||this.ctx.currentTime-this.lastChime<.12) return
    this.lastChime=this.ctx.currentTime
    const pitch=2**(Math.min(8,Math.max(0,streak-1))/12)
    this.tone(659*pitch,.13,.24);this.tone(988*pitch,.14,.37,.105)
  }
}
export const audio=new Soundscape()

