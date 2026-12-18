const scale=[130.81,146.83,164.81,196,220]
const note=i=>scale[i%5]*2**Math.floor(i/5)
const rand=()=>.97+Math.random()*.06
const TAP_SEEDS=[41,137,251,389,521]
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v))
function gain(ctx,to,value=1) {
  const g=ctx.createGain()
  g.gain.value=value
  g.connect(to)
  return g
}
function approach(param,value,now,time=.035) {
  param.cancelScheduledValues(now)
  param.setTargetAtTime(value,now,time)
}
// A short contact impulse excites several inharmonic modes. The upper
// modes die first. Seeded variations avoid repetitive mono stone clicks.
export function tapSamples(rate,color,initialSeed=41) {
  const data=new Float32Array(Math.ceil(rate*.058))
  let seed=initialSeed>>>0,prev=0
  const nextRand=()=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    return seed/2147483648-1
  }
  const jitter=initialSeed===41?1:1+nextRand()*.018
  const pitch=(color===1?1:1.105)*jitter
  const woodTilt=initialSeed===41?1:1+nextRand()*.022
  const shellTilt=initialSeed===41?1:1+nextRand()*.022
  for(let i=0;i<data.length;i++) {
    const t=i/rate,phase=2*Math.PI*t*pitch
    const noise=nextRand()
    const snap=(noise-prev)*.13*Math.exp(-t*780)
    prev=noise
    const wood=.19*Math.sin(phase*1080*woodTilt)*Math.exp(-t*147)+.084*Math.sin(phase*1637)*Math.exp(-t*210)
    const shell=.25*Math.sin(phase*2417*shellTilt)*Math.exp(-t*286)+.16*Math.sin(phase*3870)*Math.exp(-t*470)
    data[i]=Math.min(1,t*3200)*(snap+wood+shell)
  }
  return data
}
export class EffectsAudio {
  constructor(settings) {
    this.options=settings
    this.active=0
    this.pool=[]
    this.voices=new Set()
    this.ambientVoices=new Set()
    this.ambientPool=[]
    this.ambientTimer=null
    this.ambientActive=false
    this.tension=0
    this.phase=0
    this.ambientCutoff=280
    this.lastPan=0
    this.lastTapIndex=-1
    this.lastTapByColor=[0,-1,-1]
    document.addEventListener('visibilitychange',()=>{
      if(!this.ctx) return
      if(document.hidden) {
        this.stopAmbientTimer()
        this.ctx.suspend().catch(()=>{})
      } else this.unlock()
    })
  }
  unlock() {
    if(!window.AudioContext) return
    if(!this.ctx) {
      try {this.init()} catch {
        this.ctx?.close().catch(()=>{})
        this.ctx=this.master=this.ambientBus=this.ambientNodes=null
        return
      }
    }
    if(this.ctx.state!=='running'&&!document.hidden) {
      this.ctx.resume().then(()=>this.syncAmbient()).catch(()=>{})
    } else if(!document.hidden) {
      this.syncAmbient()
    }
  }
  bus() {
    const c=this.ctx,out=gain(c,this.master),input=gain(c,out)
    const delay=c.createDelay(1),low=c.createBiquadFilter()
    low.frequency.value=1800
    delay.delayTime.value=.31
    input.connect(delay).connect(low)
    low.connect(gain(c,delay,.26))
    low.connect(gain(c,out,.16))
    return {input,out}
  }
  initAmbient() {
    const c=this.ctx
    this.ambientBus=gain(c,this.master,0)
    // Soft filtered pink-noise wind bed with slow breathing modulation.
    const wind=c.createBufferSource()
    wind.buffer=this.pink
    wind.loop=true
    const band=c.createBiquadFilter()
    band.type='bandpass'
    band.frequency.value=this.ambientCutoff
    band.Q.value=.85+this.tension*.65
    const low=c.createBiquadFilter()
    low.type='lowpass'
    low.frequency.value=680+this.phase*180+this.tension*480
    const windGain=gain(c,this.ambientBus,.32)
    wind.connect(band).connect(low).connect(windGain)

    const sweepLfo=c.createOscillator()
    sweepLfo.type='sine'
    sweepLfo.frequency.value=.07
    const sweepDepth=gain(c,band.frequency,65)
    sweepLfo.connect(sweepDepth)

    const breathLfo=c.createOscillator()
    breathLfo.type='sine'
    breathLfo.frequency.value=.043
    const breathDepth=gain(c,windGain.gain,.05)
    breathLfo.connect(breathDepth)

    // Gentle stereo delay tail for sparse pentatonic harmonics.
    const harmonicIn=gain(c,this.ambientBus,1)
    const delay=c.createDelay(1.2)
    delay.delayTime.value=.47
    const echoLow=c.createBiquadFilter()
    echoLow.type='lowpass'
    echoLow.frequency.value=1400
    harmonicIn.connect(delay).connect(echoLow)
    echoLow.connect(gain(c,delay,.28))
    echoLow.connect(gain(c,this.ambientBus,.22))

    wind.start()
    sweepLfo.start()
    breathLfo.start()
    this.ambientNodes={wind,band,low,windGain,sweepLfo,sweepDepth,breathLfo,breathDepth,harmonicIn,delay,echoLow}
  }
  init() {
    const c=this.ctx=new AudioContext({latencyHint:'interactive'})
    const limiter=c.createDynamicsCompressor()
    limiter.threshold.value=-13
    limiter.ratio.value=5
    limiter.connect(c.destination)
    this.master=gain(c,limiter,0)
    this.fx=this.bus()
    this.taps=[null,1,2].map(color=>{
      if(!color) return null
      return TAP_SEEDS.map(seed=>{
        const data=tapSamples(c.sampleRate,color,seed)
        const buffer=c.createBuffer(1,data.length,c.sampleRate)
        buffer.copyToChannel(data,0)
        return buffer
      })
    })
    this.pink=c.createBuffer(1,c.sampleRate*3,c.sampleRate)
    const data=this.pink.getChannelData(0)
    let a=0,b=0,d=0
    for(let i=0;i<data.length;i++) {
      const n=Math.random()*2-1
      a=.99765*a+n*.099046
      b=.963*b+n*.2965164
      d=.57*d+n*1.0526913
      data[i]=.15*(a+b+d+n*.1848)
    }
    // Crossfade loop seam so continuous pink-noise playback has no click.
    const fade=Math.min(Math.floor(c.sampleRate*.05),Math.floor(data.length/4))
    for(let i=0;i<fade;i++) {
      const k=i/fade
      const end=data.length-fade+i
      data[end]=data[end]*(1-k)+data[i]*k
    }
    this.initAmbient()
    this.apply()
  }
  isAmbientEnabled() {
    const {mute,volume,ambient=true,ambientVolume=45}=this.options
    return Boolean(!mute&&volume>0&&ambient&&ambientVolume>0)
  }
  stopAmbientTimer() {
    if(this.ambientTimer!==null) {
      clearTimeout(this.ambientTimer)
      this.ambientTimer=null
    }
  }
  scheduleAmbientNote() {
    this.stopAmbientTimer()
    if(!this.ctx||!this.ambientActive||document.hidden) return
    const density=clamp(this.tension*.55+this.phase*.25,0,1)
    const minMs=4200-density*1600
    const spanMs=3200-density*1100
    const delayMs=minMs+Math.random()*spanMs
    this.ambientTimer=setTimeout(()=>{
      this.ambientTimer=null
      if(!this.ctx||!this.ambientActive||document.hidden||this.ctx.state!=='running') return
      this.playAmbientHarmonic()
      this.scheduleAmbientNote()
    },delayMs)
  }
  playAmbientHarmonic() {
    if(!this.ctx||!this.ambientNodes||this.ambientVoices.size>=4) return
    const c=this.ctx,t=c.currentTime+.02
    const v=this.ambientPool.pop()||{
      env:c.createGain(),
      filter:c.createBiquadFilter(),
      panner:c.createStereoPanner?c.createStereoPanner():null
    }
    const {env,filter,panner}=v
    const isBowl=Math.random()<.42
    // Pentatonic register shifts gently warmer/tighter as tension rises.
    const idx=isBowl
      ? 5+Math.floor(Math.random()*6)
      : 7+Math.floor(Math.random()*(this.tension>.5?6:8))
    const baseHz=note(idx)
    const length=isBowl?4.4+Math.random()*1.8:2.8+Math.random()*1.5
    const attack=isBowl?.38:.035
    const amp=(isBowl?.048:.058)*(1-.18*this.tension)
    const src=c.createOscillator()
    src.type=isBowl?'sine':'triangle'
    src.frequency.setValueAtTime(baseHz,t)
    const nodes=[src,filter,env]
    // Subtle overtone for guqin pluck or singing-bowl shimmer.
    const over=c.createOscillator()
    const overGain=gain(c,filter,isBowl?.26:.18)
    over.type='sine'
    over.frequency.setValueAtTime(baseHz*(isBowl?2.003:2),t)
    over.connect(overGain)
    nodes.push(over,overGain)

    filter.type='lowpass'
    filter.Q.value=isBowl?1.2:.9
    const cut=(isBowl?1150:1550)+this.tension*520
    filter.frequency.setValueAtTime(cut,t)
    filter.frequency.exponentialRampToValueAtTime(Math.max(360,cut*.45),t+length)

    env.gain.setValueAtTime(.00001,t)
    env.gain.linearRampToValueAtTime(amp,t+attack)
    env.gain.exponentialRampToValueAtTime(.00001,t+length)

    const out=this.ambientNodes.harmonicIn
    if(panner) {
      panner.pan.setValueAtTime((Math.random()*2-1)*.38,t)
      src.connect(filter).connect(env).connect(panner).connect(out)
      nodes.push(panner)
    } else {
      src.connect(filter).connect(env).connect(out)
    }
    this.ambientVoices.add(src)
    src.onended=()=>{
      for(const n of nodes) n.disconnect()
      env.gain.cancelScheduledValues(0)
      filter.frequency.cancelScheduledValues(0)
      panner?.pan.cancelScheduledValues(0)
      this.ambientVoices.delete(src)
      if(this.ambientPool.length<8) this.ambientPool.push(v)
    }
    src.start(t);over.start(t)
    src.stop(t+length+.04);over.stop(t+length+.04)
  }
  syncAmbient() {
    if(!this.ctx||!this.ambientBus) return
    const now=this.ctx.currentTime
    const on=this.isAmbientEnabled()
    const {ambientVolume=45}=this.options
    this.ambientActive=on
    if(on) {
      const target=(clamp(ambientVolume,0,100)/100)*.48
      approach(this.ambientBus.gain,target,now,.18)
      if(!document.hidden&&this.ambientTimer===null) this.scheduleAmbientNote()
    } else {
      this.stopAmbientTimer()
      approach(this.ambientBus.gain,0,now,.025)
      this.ambientBus.gain.setValueAtTime(0,now+.22)
      for(const src of this.ambientVoices) {
        try {src.stop(now+.23)} catch {}
      }
    }
  }
  setAtmosphere(tension=0,phase=0) {
    this.tension=clamp(Number(tension)||0,0,1)
    this.phase=clamp(Number(phase)||0,0,1)
    this.ambientCutoff=Math.round(280+this.phase*80+this.tension*210)
    if(!this.ctx||!this.ambientNodes) return
    const now=this.ctx.currentTime
    const {band,low,windGain}=this.ambientNodes
    approach(band.frequency,this.ambientCutoff,now,.45)
    approach(band.Q,.85+this.tension*.65,now,.45)
    approach(low.frequency,680+this.phase*180+this.tension*480,now,.45)
    approach(windGain.gain,.32+this.tension*.08,now,.45)
  }
  apply() {
    if(!this.master) return
    const now=this.ctx.currentTime
    const {mute,volume}=this.options
    const level=mute?0:clamp(volume,0,100)/100
    approach(this.master.gain,level,now,.008)
    if(!level) this.master.gain.setValueAtTime(0,now+.08)
    this.syncAmbient()
  }
  // Each transient borrows a filter, envelope, and stereo panner. Oscillators
  // are one-shot nodes; the last sample returns all connections to the pool.
  voice(hz,amp,length,{tap,wait=0,end=hz,attack=.004,noise=false,fm=0,cut=6500,q=1,pan=0}={}) {
    if(this.active>=48) return
    const c=this.ctx,t=c.currentTime+wait
    const v=this.pool.pop()||{
      env:c.createGain(),
      filter:c.createBiquadFilter(),
      panner:c.createStereoPanner?c.createStereoPanner():null
    }
    const {env,filter,panner}=v
    const src=noise||tap?c.createBufferSource():c.createOscillator()
    const nodes=[src,filter,env]
    if(tap) {
      src.buffer=tap
      src.playbackRate.value=rand()
      filter.type='lowpass';filter.frequency.value=cut
      env.gain.setValueAtTime(amp,t)
    } else if(noise) {
      src.buffer=this.pink
      filter.type='bandpass';filter.frequency.value=hz
      filter.frequency.setValueAtTime(hz,t)
      filter.frequency.exponentialRampToValueAtTime(end,t+length)
    } else {
      filter.type='lowpass';filter.frequency.value=cut
      src.frequency.setValueAtTime(hz,t)
      src.frequency.exponentialRampToValueAtTime(end,t+length)
      if(fm) {
        const mod=c.createOscillator(),depth=gain(c,src.frequency,fm*hz)
        mod.frequency.value=hz*2.006
        depth.gain.setValueAtTime(fm*hz,t)
        depth.gain.exponentialRampToValueAtTime(.01,t+length*.35)
        mod.connect(depth);mod.start(t);mod.stop(t+length)
        nodes.push(mod,depth)
      }
    }
    filter.Q.value=q
    if(!tap) {
      env.gain.setValueAtTime(0,t)
      env.gain.linearRampToValueAtTime(amp,t+attack)
      env.gain.exponentialRampToValueAtTime(.00001,t+length)
    }
    const dest=tap?this.master:this.fx.input
    if(panner) {
      panner.pan.setValueAtTime(clamp(pan,-.65,.65),t)
      src.connect(filter).connect(env).connect(panner).connect(dest)
      nodes.push(panner)
    } else {
      src.connect(filter).connect(env).connect(dest)
    }
    this.active++
    this.voices.add(src)
    src.onended=()=>{
      for(const n of nodes) n.disconnect()
      env.gain.cancelScheduledValues(0)
      filter.frequency.cancelScheduledValues(0)
      panner?.pan.cancelScheduledValues(0)
      this.voices.delete(src)
      this.active--
      this.pool.push(v)
    }
    src.start(t);src.stop(t+length+.01)
  }
  reset() {
    if(!this.ctx) return
    for(const src of this.voices) src.stop()
  }
  pickTap(color) {
    const pool=this.taps?.[color]
    if(!pool?.length) return null
    const prev=this.lastTapByColor[color]??-1
    let idx=Math.floor(Math.random()*pool.length)
    if(pool.length>1&&idx===prev) idx=(idx+1+Math.floor(Math.random()*(pool.length-1)))%pool.length
    this.lastTapByColor[color]=idx
    this.lastTapIndex=idx
    return pool[idx]
  }
  cue(name,e={}) {
    if(!this.ctx||this.options.mute||!this.options.volume) return false
    const hit=(...args)=>this.voice(...args)
    const pair=(f,delay,vol,len)=>{hit(f,vol,len,{fm:.35});hit(f*1.5,vol*.58,len,{wait:delay,fm:.28})}
    switch(name) {
      case 'land': {
        const pan=Number.isInteger(e.p)&&e.p>=0?((e.p%13-6)/6)*.65:0
        this.lastPan=Math.round(pan*1000)/1000
        hit(0,.93*rand(),.062,{tap:this.pickTap(e.color),q:.7,cut:4700+Math.min(6,e.libs)*380,pan})
        break
      }
      case 'dissolve': hit(2800,.32,.36,{noise:true,end:980});pair(1568,.053,.032,.39);break
      case 'bowl':
        for(let i=0;i<Math.min(4,e.removed.length);i++)
          hit(note(13+i),.068/(1+i*.35),.46,{wait:.016*i,fm:.63})
        if(e.big) hit(109,.18,.8,{end:51})
        break
      case 'eyes': pair(784,.13,.055,1.2);break
      case 'forbidden': for(const wait of [0,.091]) hit(246,.17,.117,{wait,fm:1.2,end:191,cut:870});break
      case 'thread': hit(784,.048,.57,{end:1174.6,fm:.56});break
      case 'form': for(let i=0;i<3;i++) hit(note(5+i*2),.065,.82,{wait:i*.083,fm:.7});break
      case 'tight': pair(659,.117,.064,.46);break
      case 'field': hit(170,.28,.95,{attack:.31,noise:true,end:920});break
      case 'scan': hit(750,.19,1.35,{attack:.49,noise:true,q:5,end:2600});break
      case 'resolve': pair(523.25,.07,.092,2.4);break
      case 'battle': hit(98,.19,2,{end:62,fm:.8});hit(146.83,.11,2.7,{fm:.36});break
      default: return false
    }
    return true
  }
}
