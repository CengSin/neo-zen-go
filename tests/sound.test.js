import test from 'node:test'
import assert from 'node:assert/strict'
import {tapSamples} from '../public/sound.js'

function energy(signal) {
  return signal.reduce((sum,sample)=>sum+sample*sample,0)
}
function power(signal,rate,hz) {
  let x=0,y=0
  signal.forEach((v,i)=>{
    const phase=i*2*Math.PI*hz/rate
    x+=v*Math.cos(phase)
    y+=v*Math.sin(phase)
  })
  return x*x+y*y
}
for(const rate of [44100,48000]) test('dry stone taps at '+rate+' Hz have sharp attacks and no bass tail',()=>{
  const pieces=[1,2].map(c=>tapSamples(rate,c))
  assert.notDeepEqual(...pieces)
  for(const signal of pieces) {
    assert.ok(signal.length<=rate*.06)
    assert.ok(Math.max(...signal)>.22&&Math.max(...signal)<1&&Math.min(...signal)>-1)
    const total=energy(signal)
    assert.ok(energy(signal.slice(0,Math.round(rate*.012)))>.95*total)
    assert.ok(energy(signal.slice(Math.round(rate*.035)))<.0001*total)
    let low=0,high=0
    for(let hz=20;hz<6000;hz+=20) {
      if(hz<600) low+=power(signal,rate,hz)
      if(hz>=1000) high+=power(signal,rate,hz)
    }
    assert.ok(low<.01*high)
  }
})
