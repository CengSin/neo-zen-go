const scale=[130.81,146.83,164.81,196,220]
const note=i=>scale[i%5]*2**Math.floor(i/5)
const rand=()=>.97+Math.random()*.06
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
// modes die first. No sub-bass, pitch fall, delay send or background loop.
export function tapSamples(rate,color) {
  const data=new Float32Array(Math.ceil(rate*.058))
  const pitch=color===1?1:1.105
  let seed=41,prev=0
  for(let i=0;i<data.length;i++) {
    const t=i/rate,phase=2*Math.PI*t*pitch
    seed=(Math.imul(1664525,seed)+1013904223)>>>0
    const noise=seed/2147483648-1
    const snap=(noise-prev)*.13*Math.exp(-t*780)
    prev=noise
    const wood=.19*Math.sin(phase*1080)*Math.exp(-t*147)+.084*Math.sin(phase*1637)*Math.exp(-t*210)
    const shell=.25*Math.sin(phase*2417)*Math.exp(-t*286)+.16*Math.sin(phase*3870)*Math.exp(-t*470)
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
    document.addEventListener('visibilitychange',()=>{
      if(!this.ctx) return
      if(document.hidden) this.ctx.suspend().catch(()=>{})
      else this.unlock()
    })
  }
  unlock() {
    if(!window.AudioContext) return
    if(!this.ctx) {
      try {this.init()} catch {
        this.ctx?.close().catch(()=>{})
        this.ctx=this.master=null
        return
      }
    }
    if(this.ctx.state!=='running'&&!document.hidden) this.ctx.resume().catch(()=>{})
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
      const data=tapSamples(c.sampleRate,color)
      const buffer=c.createBuffer(1,data.length,c.sampleRate)
      buffer.copyToChannel(data,0)
      return buffer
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
    this.apply()
  }
  apply() {
    if(!this.master) return
    const {mute,volume}=this.options
    approach(this.master.gain,mute?0:volume/100,this.ctx.currentTime,.008)
  }
  // Each transient borrows a filter and envelope. Oscillators are one-shot
  // nodes; the last sample returns all connections to the pool.
  voice(hz,amp,length,{tap,wait=0,end=hz,attack=.004,noise=false,fm=0,cut=6500,q=1}={}) {
    if(this.active>=48) return
    const c=this.ctx,t=c.currentTime+wait
    const v=this.pool.pop()||{env:c.createGain(),filter:c.createBiquadFilter()}
    const {env,filter}=v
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
    src.connect(filter).connect(env).connect(tap?this.master:this.fx.input)
    this.active++
    this.voices.add(src)
    src.onended=()=>{
      for(const n of nodes) n.disconnect()
      env.gain.cancelScheduledValues(0)
      filter.frequency.cancelScheduledValues(0)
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
  cue(name,e={}) {
    if(!this.ctx||this.options.mute||!this.options.volume) return false
    const hit=(...args)=>this.voice(...args)
    const pair=(f,delay,vol,len)=>{hit(f,vol,len,{fm:.35});hit(f*1.5,vol*.58,len,{wait:delay,fm:.28})}
    switch(name) {
      case 'land': {
        hit(0,.93*rand(),.062,{tap:this.taps[e.color],q:.7,cut:4700+Math.min(6,e.libs)*380})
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
